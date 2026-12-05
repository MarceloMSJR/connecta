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
