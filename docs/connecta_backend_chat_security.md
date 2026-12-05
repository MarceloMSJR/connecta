# CONNECTA — Chat em Tempo Real, Notificações, Bloqueios e Denúncias

Este documento consolida a finalização da camada de backend do **CONNECTA**, integrando comunicação bidirecional em tempo real via **Socket.IO** e os módulos de integridade e segurança do usuário.

---

## 1. Arquitetura em Tempo Real (Socket.IO)

### 1.1. Autenticação e Salas (Rooms)
1. **Handshake JWT**: Na conexão, o socket extrai o token JWT de `socket.handshake.auth.token` ou do cabeçalho `Authorization: Bearer <token>`. O usuário é validado e vinculado a `socket.data.user`.
2. **Sala Pessoal (`user:{userId}`)**: Todo usuário autenticado entra automaticamente em sua sala privada, permitindo que o servidor entregue notificações em tempo real (novo match, nova mensagem, avisos do sistema) de forma direcionada.
3. **Sala de Conversa (`match:{matchId}`)**: Ao abrir um chat, o cliente emite `join_match`. O servidor verifica se o match está ativo, se o usuário é participante (`user_one_id` ou `user_two_id`) e se não há bloqueios ativos entre as partes. Se aprovado, o socket entra na sala.

### 1.2. Mapeamento de Eventos WebSocket

| Evento de Entrada | Payload | Descrição / Ação do Servidor |
| :--- | :--- | :--- |
| `join_match` | `matchId: number` | Valida acesso e conecta socket à sala `match:{matchId}` |
| `leave_match` | `matchId: number` | Desconecta da sala do match |
| `send_message` | `{ matchId: number, message: string }` | Persiste no MySQL (`messages`), dispara `new_message` para a sala do match, cria notificação no banco e emite `new_notification` para `user:{destinatário}` |
| `mark_as_read` | `{ matchId: number }` | Atualiza `is_read = TRUE` e emite `messages_read` para o remetente |
| `typing` | `{ matchId: number }` | Emite `user_typing { isTyping: true }` para o outro usuário |
| `stop_typing` | `{ matchId: number }` | Emite `user_typing { isTyping: false }` para o outro usuário |

| Evento Emitido | Destino | Payload |
| :--- | :--- | :--- |
| `new_message` | Sala `match:{matchId}` | `{ id, match_id, sender_id, sender_name, sender_photo, message, is_read, created_at }` |
| `messages_read` | Sala `match:{matchId}` | `{ match_id, reader_id }` |
| `user_typing` | Sala `match:{matchId}` (broadcast) | `{ match_id, user_id, is_typing }` |
| `new_notification` | Sala pessoal `user:{userId}` | `{ id, user_id, type, content, reference_id, is_read, created_at }` |
| `new_match` | Sala pessoal `user:{userId}` | `{ match_id, partner: { id, name } }` |

---

## 2. Código-Fonte dos Novos Módulos

### 2.1. `src/types/index.ts`
```typescript
import { Request } from 'express';

export type UserRole = 'ADMIN' | 'USER';

export interface UserAuthPayload {
  id: number;
  email: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: UserAuthPayload;
}

export type ReportStatus = 'PENDING' | 'REVIEWED' | 'DISMISSED' | 'RESOLVED';
export type NotificationType = 'MATCH' | 'MESSAGE' | 'SYSTEM';

export interface SocketUserData {
  id: number;
  email: string;
  role: UserRole;
}
```

### 2.2. `src/validators/chat.validator.ts`
```typescript
import { z } from 'zod';

export const sendMessageSchema = z.object({
  message: z.string({ message: 'A mensagem é obrigatória' })
    .trim()
    .min(1, 'A mensagem não pode ser vazia')
    .max(2000, 'A mensagem pode ter no máximo 2000 caracteres')
});

export const messageHistorySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});
```

### 2.3. `src/validators/security.validator.ts`
```typescript
import { z } from 'zod';

export const createBlockSchema = z.object({
  blocked_id: z.number({ message: 'O ID do usuário a ser bloqueado é obrigatório' })
    .int('ID de usuário inválido')
    .positive('ID de usuário inválido')
});

export const createReportSchema = z.object({
  reported_user_id: z.number({ message: 'O ID do usuário denunciado é obrigatório' })
    .int('ID de usuário inválido')
    .positive('ID de usuário inválido'),
  reason: z.string({ message: 'O motivo da denúncia é obrigatório' })
    .trim()
    .min(3, 'O motivo deve conter ao menos 3 caracteres')
    .max(100, 'O motivo deve ter no máximo 100 caracteres'),
  description: z.string().trim().max(1000, 'A descrição pode ter no máximo 1000 caracteres').optional(),
  block_user: z.boolean().optional().default(false)
});

export const updateReportStatusSchema = z.object({
  status: z.enum(['PENDING', 'REVIEWED', 'DISMISSED', 'RESOLVED'], {
    message: 'Status inválido. Escolha: PENDING, REVIEWED, DISMISSED ou RESOLVED'
  }),
  ban_user: z.boolean().optional().default(false)
});

export const reportQuerySchema = z.object({
  status: z.enum(['PENDING', 'REVIEWED', 'DISMISSED', 'RESOLVED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});
```

### 2.4. `src/socket/index.ts`
```typescript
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
      origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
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
```

### 2.5. `src/controllers/message.controller.ts`
```typescript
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
```

### 2.6. `src/controllers/notification.controller.ts`
```typescript
import { Response } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../config/database';
import { AuthenticatedRequest } from '../types';

export class NotificationController {
  // GET /api/notifications - Listar notificações do usuário
  static async listNotifications(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const limit = Math.min(Number(req.query.limit) || 30, 100);

      const [notifications] = await pool.query<RowDataPacket[]>(
        `SELECT id, type, content, reference_id, is_read, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT ?`,
        [userId, limit]
      );

      const [countRows] = await pool.query<RowDataPacket[]>(
        'SELECT COUNT(*) as unread_count FROM notifications WHERE user_id = ? AND is_read = FALSE',
        [userId]
      );

      return res.json({
        unread_count: countRows[0].unread_count,
        notifications
      });
    } catch (error) {
      console.error('[listNotifications] Erro:', error);
      return res.status(500).json({ error: 'Erro ao buscar notificações.' });
    }
  }

  // PATCH /api/notifications/:id/read - Marcar notificação individual como lida
  static async markAsRead(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const notifId = Number(req.params.id);

      if (!notifId || isNaN(notifId)) {
        return res.status(400).json({ error: 'ID de notificação inválido.' });
      }

      const [result] = await pool.query<ResultSetHeader>(
        'UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?',
        [notifId, userId]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({ error: 'Notificação não encontrada.' });
      }

      return res.json({ message: 'Notificação marcada como lida.' });
    } catch (error) {
      console.error('[markAsRead] Erro:', error);
      return res.status(500).json({ error: 'Erro ao atualizar notificação.' });
    }
  }

  // PATCH /api/notifications/read-all - Marcar todas como lidas
  static async markAllAsRead(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;

      await pool.query(
        'UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE',
        [userId]
      );

      return res.json({ message: 'Todas as notificações foram marcadas como lidas.' });
    } catch (error) {
      console.error('[markAllAsRead] Erro:', error);
      return res.status(500).json({ error: 'Erro ao atualizar notificações.' });
    }
  }

  // DELETE /api/notifications/:id - Excluir notificação
  static async deleteNotification(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const notifId = Number(req.params.id);

      if (!notifId || isNaN(notifId)) {
        return res.status(400).json({ error: 'ID de notificação inválido.' });
      }

      const [result] = await pool.query<ResultSetHeader>(
        'DELETE FROM notifications WHERE id = ? AND user_id = ?',
        [notifId, userId]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({ error: 'Notificação não encontrada.' });
      }

      return res.json({ message: 'Notificação excluída com sucesso.' });
    } catch (error) {
      console.error('[deleteNotification] Erro:', error);
      return res.status(500).json({ error: 'Erro ao excluir notificação.' });
    }
  }
}
```

### 2.7. `src/controllers/block.controller.ts`
```typescript
import { Response } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../config/database';
import { AuthenticatedRequest } from '../types';
import { createBlockSchema } from '../validators/security.validator';

export class BlockController {
  // POST /api/blocks - Bloquear usuário
  static async blockUser(req: AuthenticatedRequest, res: Response) {
    const userId = req.user!.id;

    try {
      const data = createBlockSchema.parse(req.body);

      if (data.blocked_id === userId) {
        return res.status(400).json({ error: 'Você não pode bloquear a si próprio.' });
      }

      const [targetUsers] = await pool.query<RowDataPacket[]>(
        'SELECT id, name FROM users WHERE id = ?',
        [data.blocked_id]
      );

      if (targetUsers.length === 0) {
        return res.status(404).json({ error: 'Usuário a ser bloqueado não foi encontrado.' });
      }

      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        // 1. Inserir bloqueio
        await connection.query(
          `INSERT INTO blocks (blocker_id, blocked_id)
           VALUES (?, ?)
           ON DUPLICATE KEY UPDATE created_at = CURRENT_TIMESTAMP`,
          [userId, data.blocked_id]
        );

        // 2. Desativar match entre os usuários (se existir)
        const userOne = Math.min(userId, data.blocked_id);
        const userTwo = Math.max(userId, data.blocked_id);

        await connection.query(
          'UPDATE matches SET is_active = FALSE WHERE user_one_id = ? AND user_two_id = ?',
          [userOne, userTwo]
        );

        await connection.commit();

        return res.status(201).json({
          message: `Usuário ${targetUsers[0].name} bloqueado com sucesso. Qualquer conexão mútua foi desfeita.`
        });
      } catch (err) {
        await connection.rollback();
        throw err;
      } finally {
        connection.release();
      }
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: 'Dados inválidos.', details: error.errors });
      }
      console.error('[blockUser] Erro:', error);
      return res.status(500).json({ error: 'Erro ao bloquear usuário.' });
    }
  }

  // GET /api/blocks - Listar usuários bloqueados pelo usuário atual
  static async listBlocks(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;

      const [blocks] = await pool.query<RowDataPacket[]>(
        `SELECT b.id as block_id, b.blocked_id, u.name,
                (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as photo_url,
                b.created_at as blocked_at
         FROM blocks b
         JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = ?
         ORDER BY b.created_at DESC`,
        [userId]
      );

      return res.json({ blocks });
    } catch (error) {
      console.error('[listBlocks] Erro:', error);
      return res.status(500).json({ error: 'Erro ao listar bloqueios.' });
    }
  }

  // DELETE /api/blocks/:blockedId - Desbloquear usuário
  static async unblockUser(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const blockedId = Number(req.params.blockedId);

      if (!blockedId || isNaN(blockedId)) {
        return res.status(400).json({ error: 'ID de usuário bloqueado inválido.' });
      }

      const [result] = await pool.query<ResultSetHeader>(
        'DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?',
        [userId, blockedId]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({ error: 'Bloqueio não encontrado.' });
      }

      return res.json({ message: 'Usuário desbloqueado com sucesso.' });
    } catch (error) {
      console.error('[unblockUser] Erro:', error);
      return res.status(500).json({ error: 'Erro ao desbloquear usuário.' });
    }
  }
}
```

### 2.8. `src/controllers/report.controller.ts`
```typescript
import { Response } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../config/database';
import { AuthenticatedRequest } from '../types';
import { createReportSchema, updateReportStatusSchema, reportQuerySchema } from '../validators/security.validator';

export class ReportController {
  // POST /api/reports - Denunciar um usuário
  static async createReport(req: AuthenticatedRequest, res: Response) {
    const userId = req.user!.id;

    try {
      const data = createReportSchema.parse(req.body);

      if (data.reported_user_id === userId) {
        return res.status(400).json({ error: 'Você não pode denunciar o seu próprio perfil.' });
      }

      const [targetUsers] = await pool.query<RowDataPacket[]>(
        'SELECT id, name FROM users WHERE id = ?',
        [data.reported_user_id]
      );

      if (targetUsers.length === 0) {
        return res.status(404).json({ error: 'Usuário denunciado não encontrado.' });
      }

      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        // 1. Gravar denúncia
        const [reportResult] = await connection.query<ResultSetHeader>(
          `INSERT INTO reports (reporter_id, reported_user_id, reason, description, status)
           VALUES (?, ?, ?, ?, 'PENDING')`,
          [userId, data.reported_user_id, data.reason, data.description || null]
        );

        // 2. Se o usuário optou por bloquear simultaneamente
        if (data.block_user) {
          await connection.query(
            `INSERT INTO blocks (blocker_id, blocked_id)
             VALUES (?, ?)
             ON DUPLICATE KEY UPDATE created_at = CURRENT_TIMESTAMP`,
            [userId, data.reported_user_id]
          );

          const userOne = Math.min(userId, data.reported_user_id);
          const userTwo = Math.max(userId, data.reported_user_id);

          await connection.query(
            'UPDATE matches SET is_active = FALSE WHERE user_one_id = ? AND user_two_id = ?',
            [userOne, userTwo]
          );
        }

        await connection.commit();

        return res.status(201).json({
          message: 'Denúncia registrada com sucesso. A equipe do CONNECTA analisará o caso.',
          report_id: reportResult.insertId,
          blocked: !!data.block_user
        });
      } catch (err) {
        await connection.rollback();
        throw err;
      } finally {
        connection.release();
      }
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: 'Dados da denúncia inválidos.', details: error.errors });
      }
      console.error('[createReport] Erro:', error);
      return res.status(500).json({ error: 'Erro ao registrar denúncia.' });
    }
  }

  // GET /api/admin/reports - Listagem de denúncias para moderação (Painel Admin)
  static async listAdminReports(req: AuthenticatedRequest, res: Response) {
    try {
      const query = reportQuerySchema.parse(req.query);
      const offset = (query.page - 1) * query.limit;

      let whereClause = '';
      const params: any[] = [];

      if (query.status) {
        whereClause = 'WHERE r.status = ?';
        params.push(query.status);
      }

      const sql = `
        SELECT r.id, r.reason, r.description, r.status, r.created_at,
               u_rep.id as reporter_id, u_rep.name as reporter_name, u_rep.email as reporter_email,
               u_targ.id as reported_id, u_targ.name as reported_name, u_targ.email as reported_email, u_targ.is_active as reported_is_active,
               (SELECT photo_url FROM photos WHERE user_id = u_targ.id AND is_primary = TRUE LIMIT 1) as reported_photo
        FROM reports r
        JOIN users u_rep ON u_rep.id = r.reporter_id
        JOIN users u_targ ON u_targ.id = r.reported_user_id
        ${whereClause}
        ORDER BY r.created_at DESC
        LIMIT ? OFFSET ?
      `;

      params.push(query.limit, offset);
      const [reports] = await pool.query<RowDataPacket[]>(sql, params);

      const [metrics] = await pool.query<RowDataPacket[]>(
        `SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending_count,
          SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) as resolved_count,
          SUM(CASE WHEN status = 'DISMISSED' THEN 1 ELSE 0 END) as dismissed_count
         FROM reports`
      );

      return res.json({
        metrics: metrics[0],
        pagination: {
          page: query.page,
          limit: query.limit,
          count: reports.length
        },
        reports
      });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: 'Filtros inválidos.', details: error.errors });
      }
      console.error('[listAdminReports] Erro:', error);
      return res.status(500).json({ error: 'Erro ao listar denúncias administrativas.' });
    }
  }

  // PATCH /api/admin/reports/:id/status - Atualizar denúncia e punir infrator se necessário
  static async updateReportStatus(req: AuthenticatedRequest, res: Response) {
    try {
      const reportId = Number(req.params.id);

      if (!reportId || isNaN(reportId)) {
        return res.status(400).json({ error: 'ID de denúncia inválido.' });
      }

      const data = updateReportStatusSchema.parse(req.body);

      const [reportRows] = await pool.query<RowDataPacket[]>(
        'SELECT id, reported_user_id, status FROM reports WHERE id = ?',
        [reportId]
      );

      if (reportRows.length === 0) {
        return res.status(404).json({ error: 'Denúncia não encontrada.' });
      }

      const report = reportRows[0];
      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        // 1. Atualizar status da denúncia
        await connection.query(
          'UPDATE reports SET status = ? WHERE id = ?',
          [data.status, reportId]
        );

        let userBanned = false;

        // 2. Se for para banir o usuário infrator
        if (data.ban_user) {
          await connection.query(
            'UPDATE users SET is_active = FALSE WHERE id = ?',
            [report.reported_user_id]
          );

          await connection.query(
            'UPDATE matches SET is_active = FALSE WHERE user_one_id = ? OR user_two_id = ?',
            [report.reported_user_id, report.reported_user_id]
          );

          userBanned = true;
        }

        await connection.commit();

        return res.json({
          message: `Denúncia atualizada para status '${data.status}'.`,
          user_banned: userBanned
        });
      } catch (err) {
        await connection.rollback();
        throw err;
      } finally {
        connection.release();
      }
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: 'Dados inválidos.', details: error.errors });
      }
      console.error('[updateReportStatus] Erro:', error);
      return res.status(500).json({ error: 'Erro ao atualizar status da denúncia.' });
    }
  }
}
```

### 2.9. `src/routes/message.routes.ts`
```typescript
import { Router } from 'express';
import { MessageController } from '../controllers/message.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();

router.use(authMiddleware);

// Histórico de mensagens e envio REST
router.get('/matches/:id/messages', MessageController.getMessages);
router.post('/matches/:id/messages', MessageController.sendMessage);

export default router;
```

### 2.10. `src/routes/notification.routes.ts`
```typescript
import { Router } from 'express';
import { NotificationController } from '../controllers/notification.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();

router.use(authMiddleware);

router.get('/', NotificationController.listNotifications);
router.patch('/read-all', NotificationController.markAllAsRead);
router.patch('/:id/read', NotificationController.markAsRead);
router.delete('/:id', NotificationController.deleteNotification);

export default router;
```

### 2.11. `src/routes/block.routes.ts`
```typescript
import { Router } from 'express';
import { BlockController } from '../controllers/block.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();

router.use(authMiddleware);

router.post('/', BlockController.blockUser);
router.get('/', BlockController.listBlocks);
router.delete('/:blockedId', BlockController.unblockUser);

export default router;
```

### 2.12. `src/routes/report.routes.ts`
```typescript
import { Router } from 'express';
import { ReportController } from '../controllers/report.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();

router.use(authMiddleware);

router.post('/', ReportController.createReport);

export default router;
```

### 2.13. `src/routes/admin.routes.ts`
```typescript
import { Router } from 'express';
import { ReportController } from '../controllers/report.controller';
import { authMiddleware, requireAdmin } from '../middlewares/auth.middleware';

const router = Router();

// Todas as rotas administrativas requerem autenticação e perfil ADMIN
router.use(authMiddleware, requireAdmin);

router.get('/reports', ReportController.listAdminReports);
router.patch('/reports/:id/status', ReportController.updateReportStatus);

export default router;
```

### 2.14. `src/server.ts` (Servidor Integrado Express + Socket.IO)
```typescript
import http from 'http';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.routes';
import profileRoutes from './routes/profile.routes';
import photoRoutes from './routes/photo.routes';
import interactionRoutes from './routes/interaction.routes';
import messageRoutes from './routes/message.routes';
import notificationRoutes from './routes/notification.routes';
import blockRoutes from './routes/block.routes';
import reportRoutes from './routes/report.routes';
import adminRoutes from './routes/admin.routes';
import { ProfileController } from './controllers/profile.controller';
import { testDatabaseConnection } from './config/database';
import { initSocketServer } from './socket';

dotenv.config();

const app = express();
const port = process.env.PORT || 3333;

app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// Health Check
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'CONNECTA API & WebSocket',
    version: '1.0.0',
    timestamp: new Date()
  });
});

// Lista pública de interesses cadastrados
app.get('/api/interests', ProfileController.getInterests);

// Módulos REST da aplicação
app.use('/api/auth', authRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/photos', photoRoutes);
app.use('/api', interactionRoutes);
app.use('/api', messageRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/blocks', blockRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);

// Middleware global de tratamento de erros
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled Error:', err);
  res.status(500).json({
    error: 'Ocorreu um erro interno no servidor.',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

async function bootstrap() {
  await testDatabaseConnection();

  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(port, () => {
    console.log(`🚀 [CONNECTA API & WebSocket] Servidor rodando em http://localhost:${port}`);
    console.log(`📡 Endpoints REST disponíveis:`);
    console.log(`   - Auth:          /api/auth (register, login, me)`);
    console.log(`   - Perfis/Fotos:  /api/profiles/me, /api/photos`);
    console.log(`   - Descoberta:    /api/discover`);
    console.log(`   - Curtidas:      /api/likes, /api/matches`);
    console.log(`   - Mensagens:     /api/matches/:id/messages`);
    console.log(`   - Notificações:  /api/notifications`);
    console.log(`   - Segurança:     /api/blocks, /api/reports`);
    console.log(`   - Moderação:     /api/admin/reports`);
    console.log(`⚡ WebSocket Socket.IO ativo no mesmo host/porta com autenticação JWT`);
  });
}

bootstrap();
```

---

## 3. Exemplo de Integração no Front-end (React + Socket.IO)

No front-end Vite/React, a conexão é inicializada com o token JWT armazenado no `localStorage`:

```typescript
import { io, Socket } from 'socket.io-client';

export function createSocketConnection(token: string): Socket {
  const socket = io('http://localhost:3333', {
    auth: { token },
    autoConnect: true,
    reconnection: true
  });

  socket.on('connect', () => {
    console.log('Conectado ao WebSocket do CONNECTA');
  });

  socket.on('new_notification', (notification) => {
    console.log('Notificação recebida em tempo real:', notification);
    // Disparar toast ou incrementar badge de notificações
  });

  socket.on('new_match', (matchData) => {
    console.log('Novo MATCH formado!', matchData);
    // Abrir modal de Match
  });

  return socket;
}
```

Dentro da tela de chat (`ChatWindow`):

```typescript
// Entrar no chat do match
socket.emit('join_match', matchId, (res) => {
  if (res.success) {
    console.log('Entrou no chat');
  }
});

// Ouvir novas mensagens
socket.on('new_message', (message) => {
  setMessages((prev) => [...prev, message]);
});

// Enviar mensagem
function handleSend(text: string) {
  socket.emit('send_message', { matchId, message: text });
}

// Ao desmontar a tela
socket.emit('leave_match', matchId);
```

---

## 4. Testes REST com cURL

### 4.1. Carregar Histórico do Chat
```bash
curl -X GET "http://localhost:3333/api/matches/1/messages?page=1&limit=50" \
  -H "Authorization: Bearer SEU_TOKEN_JWT"
```

### 4.2. Enviar Mensagem via REST (Fallback)
```bash
curl -X POST "http://localhost:3333/api/matches/1/messages" \
  -H "Authorization: Bearer SEU_TOKEN_JWT" \
  -H "Content-Type: application/json" \
  -d '{"message": "Oi! Que legal nosso match aqui no CONNECTA!"}'
```

### 4.3. Listar e Ler Notificações
```bash
# Listar notificações
curl -X GET "http://localhost:3333/api/notifications" \
  -H "Authorization: Bearer SEU_TOKEN_JWT"

# Marcar todas como lidas
curl -X PATCH "http://localhost:3333/api/notifications/read-all" \
  -H "Authorization: Bearer SEU_TOKEN_JWT"
```

### 4.4. Bloquear Usuário
```bash
curl -X POST "http://localhost:3333/api/blocks" \
  -H "Authorization: Bearer SEU_TOKEN_JWT" \
  -H "Content-Type: application/json" \
  -d '{"blocked_id": 5}'
```

### 4.5. Denunciar Usuário com Bloqueio Simultâneo
```bash
curl -X POST "http://localhost:3333/api/reports" \
  -H "Authorization: Bearer SEU_TOKEN_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "reported_user_id": 4,
    "reason": "Comportamento abusivo e ofensivo no chat",
    "description": "Usuário enviou mensagens desrespeitosas após o match.",
    "block_user": true
  }'
```

### 4.6. Moderação Administrativa (Requer role ADMIN)
```bash
# Listar denúncias pendentes
curl -X GET "http://localhost:3333/api/admin/reports?status=PENDING" \
  -H "Authorization: Bearer TOKEN_DO_ADMIN"

# Resolver denúncia banindo o infrator
curl -X PATCH "http://localhost:3333/api/admin/reports/1/status" \
  -H "Authorization: Bearer TOKEN_DO_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "RESOLVED",
    "ban_user": true
  }'
```
