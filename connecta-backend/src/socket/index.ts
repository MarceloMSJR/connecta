import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../config/database';
import { SocketUserData } from '../types';
import { sendMessageSchema } from '../validators/chat.validator';

let io: Server | null = null;

export function initSocketServer(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: (process.env.CORS_ORIGIN || 'http://localhost:3000').split(',').map((o) => o.trim()),
      methods: ['GET', 'POST'],
      credentials: true
    }
  });

  // Middleware de Autenticação JWT para WebSocket
  io.use((socket: Socket, next) => {
    try {
      const authHeader = socket.handshake.headers.authorization;
      const token = socket.handshake.auth?.token || (authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null);

      if (!token) {
        return next(new Error('Autenticação necessária: token não fornecido'));
      }

      const secret = process.env.JWT_SECRET || 'connecta_jwt_super_secret_key_2026_dev_env';
      const decoded = jwt.verify(token, secret) as SocketUserData;
      socket.data.user = decoded;
      next();
    } catch (err) {
      return next(new Error('Token inválido ou expirado'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user: SocketUserData = socket.data.user;

    // Entrar na sala pessoal para notificações diretas
    socket.join(`user:${user.id}`);

    // Evento: Entrar na sala de uma conversa (match)
    socket.on('join_match', async (matchId: number, callback?: (res: any) => void) => {
      try {
        const [rows] = await pool.query<RowDataPacket[]>(
          `SELECT m.id, m.user_one_id, m.user_two_id, m.is_active,
                  (SELECT COUNT(*) FROM blocks b 
                   WHERE (b.blocker_id = m.user_one_id AND b.blocked_id = m.user_two_id)
                      OR (b.blocker_id = m.user_two_id AND b.blocked_id = m.user_one_id)
                  ) as is_blocked
           FROM matches m
           WHERE m.id = ? AND (m.user_one_id = ? OR m.user_two_id = ?) AND m.is_active = TRUE`,
          [matchId, user.id, user.id]
        );

        if (rows.length === 0 || rows[0].is_blocked > 0) {
          if (callback) callback({ success: false, error: 'Match inativo ou inexistente.' });
          return;
        }

        socket.join(`match:${matchId}`);
        if (callback) callback({ success: true, matchId });
      } catch (err) {
        console.error('[Socket:join_match] Erro:', err);
        if (callback) callback({ success: false, error: 'Erro interno ao entrar no chat.' });
      }
    });

    // Evento: Sair da sala do match
    socket.on('leave_match', (matchId: number) => {
      socket.leave(`match:${matchId}`);
    });

    // Evento: Enviar mensagem
    socket.on('send_message', async (data: { matchId: number; message: string }, callback?: (res: any) => void) => {
      try {
        const { matchId } = data;
        const validation = sendMessageSchema.safeParse({ message: data.message });

        if (!validation.success) {
          if (callback) callback({ success: false, error: validation.error.errors[0].message });
          return;
        }

        const messageText = validation.data.message;

        // Verificar match e participante
        const [matchRows] = await pool.query<RowDataPacket[]>(
          `SELECT m.id, m.user_one_id, m.user_two_id, m.is_active,
                  (SELECT COUNT(*) FROM blocks b 
                   WHERE (b.blocker_id = m.user_one_id AND b.blocked_id = m.user_two_id)
                      OR (b.blocker_id = m.user_two_id AND b.blocked_id = m.user_one_id)
                  ) as is_blocked
           FROM matches m
           WHERE m.id = ? AND (m.user_one_id = ? OR m.user_two_id = ?) AND m.is_active = TRUE`,
          [matchId, user.id, user.id]
        );

        if (matchRows.length === 0 || matchRows[0].is_blocked > 0) {
          if (callback) callback({ success: false, error: 'Conversa indisponível ou bloqueada.' });
          return;
        }

        const match = matchRows[0];
        const recipientId = match.user_one_id === user.id ? match.user_two_id : match.user_one_id;

        // Inserir mensagem no banco de dados
        const [insertResult] = await pool.query<ResultSetHeader>(
          'INSERT INTO messages (match_id, sender_id, message, is_read) VALUES (?, ?, ?, FALSE)',
          [matchId, user.id, messageText]
        );

        // Obter dados do remetente
        const [senderRows] = await pool.query<RowDataPacket[]>(
          `SELECT u.id, u.name,
                  (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as photo_url
           FROM users u WHERE u.id = ?`,
          [user.id]
        );

        const sender = senderRows[0] || { id: user.id, name: user.email, photo_url: null };

        const messagePayload = {
          id: insertResult.insertId,
          match_id: matchId,
          sender_id: user.id,
          sender_name: sender.name,
          sender_photo: sender.photo_url,
          message: messageText,
          is_read: false,
          created_at: new Date()
        };

        // Emitir mensagem para os participantes da sala do match
        io?.to(`match:${matchId}`).emit('new_message', messagePayload);

        // Criar notificação no banco para o destinatário
        const notifContent = `Nova mensagem de ${sender.name}`;
        const [notifResult] = await pool.query<ResultSetHeader>(
          `INSERT INTO notifications (user_id, type, content, reference_id, is_read)
           VALUES (?, 'MESSAGE', ?, ?, FALSE)`,
          [recipientId, notifContent, matchId]
        );

        // Emitir notificação em tempo real para a sala pessoal do destinatário
        io?.to(`user:${recipientId}`).emit('new_notification', {
          id: notifResult.insertId,
          user_id: recipientId,
          type: 'MESSAGE',
          content: notifContent,
          reference_id: matchId,
          is_read: false,
          created_at: new Date()
        });

        if (callback) callback({ success: true, message: messagePayload });
      } catch (err) {
        console.error('[Socket:send_message] Erro:', err);
        if (callback) callback({ success: false, error: 'Erro ao enviar mensagem.' });
      }
    });

    // Evento: Marcar mensagens como lidas
    socket.on('mark_as_read', async (data: { matchId: number }) => {
      try {
        const { matchId } = data;
        const [updateResult] = await pool.query<ResultSetHeader>(
          'UPDATE messages SET is_read = TRUE WHERE match_id = ? AND sender_id <> ? AND is_read = FALSE',
          [matchId, user.id]
        );

        if (updateResult.affectedRows > 0) {
          io?.to(`match:${matchId}`).emit('messages_read', {
            match_id: matchId,
            reader_id: user.id
          });
        }
      } catch (err) {
        console.error('[Socket:mark_as_read] Erro:', err);
      }
    });

    // Evento: Indicador de digitação
    socket.on('typing', (data: { matchId: number }) => {
      socket.to(`match:${data.matchId}`).emit('user_typing', {
        match_id: data.matchId,
        user_id: user.id,
        is_typing: true
      });
    });

    socket.on('stop_typing', (data: { matchId: number }) => {
      socket.to(`match:${data.matchId}`).emit('user_typing', {
        match_id: data.matchId,
        user_id: user.id,
        is_typing: false
      });
    });

    socket.on('disconnect', () => {
      // Finalização automática gerenciada pelo Socket.IO
    });
  });

  return io;
}

export function getIO(): Server {
  if (!io) {
    throw new Error('Socket.IO ainda não foi inicializado');
  }
  return io;
}

export function emitToUser(userId: number, event: string, data: any) {
  if (io) {
    io.to(`user:${userId}`).emit(event, data);
  }
}

export function emitToMatch(matchId: number, event: string, data: any) {
  if (io) {
    io.to(`match:${matchId}`).emit(event, data);
  }
}
