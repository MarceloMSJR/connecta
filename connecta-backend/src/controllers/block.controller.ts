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
