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
