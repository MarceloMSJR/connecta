import { Response } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../config/database';
import { AuthenticatedRequest } from '../types';
import { sendMessageSchema, messageHistorySchema } from '../validators/chat.validator';
import { emitToMatch, emitToUser } from '../socket';

export class MessageController {
  // GET /api/matches/:id/messages - Histórico de mensagens
  static async getMessages(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const matchId = Number(req.params.id);

      if (!matchId || isNaN(matchId)) {
        return res.status(400).json({ error: 'ID do match inválido.' });
      }

      const query = messageHistorySchema.parse(req.query);
      const offset = (query.page - 1) * query.limit;

      // 1. Verificar pertencimento ao match e status de bloqueio
      const [matchRows] = await pool.query<RowDataPacket[]>(
        `SELECT m.id, m.user_one_id, m.user_two_id, m.is_active,
                (SELECT COUNT(*) FROM blocks b 
                 WHERE (b.blocker_id = m.user_one_id AND b.blocked_id = m.user_two_id)
                    OR (b.blocker_id = m.user_two_id AND b.blocked_id = m.user_one_id)
                ) as is_blocked
         FROM matches m
         WHERE m.id = ? AND (m.user_one_id = ? OR m.user_two_id = ?)`,
        [matchId, userId, userId]
      );

      if (matchRows.length === 0) {
        return res.status(404).json({ error: 'Match não encontrado ou acesso não permitido.' });
      }

      const match = matchRows[0];
      if (!match.is_active) {
        return res.status(403).json({ error: 'Essa conexão (match) foi desfeita.' });
      }

      if (match.is_blocked > 0) {
        return res.status(403).json({ error: 'A conversa está bloqueada.' });
      }

      const partnerId = match.user_one_id === userId ? match.user_two_id : match.user_one_id;

      // 2. Marcar mensagens pendentes como lidas
      const [updateResult] = await pool.query<ResultSetHeader>(
        'UPDATE messages SET is_read = TRUE WHERE match_id = ? AND sender_id = ? AND is_read = FALSE',
        [matchId, partnerId]
      );

      if (updateResult.affectedRows > 0) {
        emitToMatch(matchId, 'messages_read', {
          match_id: matchId,
          reader_id: userId
        });
      }

      // 3. Obter dados do parceiro da conversa
      const [partnerRows] = await pool.query<RowDataPacket[]>(
        `SELECT u.id, u.name,
                (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as photo_url,
                p.city, p.profession
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ?`,
        [partnerId]
      );

      // 4. Buscar mensagens ordenadas cronologicamente
      const [messages] = await pool.query<RowDataPacket[]>(
        `SELECT id, match_id, sender_id, message, is_read, created_at
         FROM messages
         WHERE match_id = ?
         ORDER BY created_at ASC
         LIMIT ? OFFSET ?`,
        [matchId, query.limit, offset]
      );

      // 5. Contar total de mensagens para paginação
      const [countRows] = await pool.query<RowDataPacket[]>(
        'SELECT COUNT(*) as total FROM messages WHERE match_id = ?',
        [matchId]
      );

      return res.json({
        match_id: matchId,
        partner: partnerRows[0],
        pagination: {
          page: query.page,
          limit: query.limit,
          total: countRows[0].total
        },
        messages
      });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: 'Parâmetros de paginação inválidos.', details: error.errors });
      }
      console.error('[getMessages] Erro:', error);
      return res.status(500).json({ error: 'Erro ao carregar mensagens.' });
    }
  }

  // POST /api/matches/:id/messages - Envio de mensagem via REST
  static async sendMessage(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const matchId = Number(req.params.id);

      if (!matchId || isNaN(matchId)) {
        return res.status(400).json({ error: 'ID do match inválido.' });
      }

      const { message } = sendMessageSchema.parse(req.body);

      // Verificar match, atividade e bloqueios
      const [matchRows] = await pool.query<RowDataPacket[]>(
        `SELECT m.id, m.user_one_id, m.user_two_id, m.is_active,
                (SELECT COUNT(*) FROM blocks b 
                 WHERE (b.blocker_id = m.user_one_id AND b.blocked_id = m.user_two_id)
                    OR (b.blocker_id = m.user_two_id AND b.blocked_id = m.user_one_id)
                ) as is_blocked
         FROM matches m
         WHERE m.id = ? AND (m.user_one_id = ? OR m.user_two_id = ?) AND m.is_active = TRUE`,
        [matchId, userId, userId]
      );

      if (matchRows.length === 0) {
        return res.status(404).json({ error: 'Match não encontrado ou inativo.' });
      }

      if (matchRows[0].is_blocked > 0) {
        return res.status(403).json({ error: 'Conversa bloqueada.' });
      }

      const match = matchRows[0];
      const recipientId = match.user_one_id === userId ? match.user_two_id : match.user_one_id;

      // Inserir mensagem
      const [insertResult] = await pool.query<ResultSetHeader>(
        'INSERT INTO messages (match_id, sender_id, message, is_read) VALUES (?, ?, ?, FALSE)',
        [matchId, userId, message]
      );

      // Obter dados do remetente
      const [senderRows] = await pool.query<RowDataPacket[]>(
        `SELECT u.id, u.name,
                (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as photo_url
         FROM users u WHERE u.id = ?`,
        [userId]
      );
      const sender = senderRows[0];

      const messagePayload = {
        id: insertResult.insertId,
        match_id: matchId,
        sender_id: userId,
        sender_name: sender.name,
        sender_photo: sender.photo_url,
        message,
        is_read: false,
        created_at: new Date()
      };

      // Disparar socket em tempo real
      emitToMatch(matchId, 'new_message', messagePayload);

      // Criar notificação no banco de dados
      const notifContent = `Nova mensagem de ${sender.name}`;
      const [notifResult] = await pool.query<ResultSetHeader>(
        `INSERT INTO notifications (user_id, type, content, reference_id, is_read)
         VALUES (?, 'MESSAGE', ?, ?, FALSE)`,
        [recipientId, notifContent, matchId]
      );

      // Emitir notificação socket para destinatário
      emitToUser(recipientId, 'new_notification', {
        id: notifResult.insertId,
        user_id: recipientId,
        type: 'MESSAGE',
        content: notifContent,
        reference_id: matchId,
        is_read: false,
        created_at: new Date()
      });

      return res.status(201).json({
        message: 'Mensagem enviada com sucesso.',
        data: messagePayload
      });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: 'Dados da mensagem inválidos.', details: error.errors });
      }
      console.error('[sendMessage] Erro:', error);
      return res.status(500).json({ error: 'Erro ao enviar mensagem.' });
    }
  }
}
