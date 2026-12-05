import { Response } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../config/database';
import { likeSchema, discoverQuerySchema } from '../validators/profile.validator';
import { AuthenticatedRequest } from '../types';

export class InteractionController {
  // GET /api/discover - Deck de perfis não avaliados
  static async discover(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const query = discoverQuerySchema.parse(req.query);

      const [currentUserRows] = await pool.query<RowDataPacket[]>(
        'SELECT gender, interested_in FROM users WHERE id = ?',
        [userId]
      );

      if (currentUserRows.length === 0) {
        return res.status(404).json({ error: 'Usuário não encontrado.' });
      }

      const currentUser = currentUserRows[0];
      const targetGender = currentUser.interested_in;

      const params: any[] = [userId, userId, userId, userId];
      let whereClauses = [
        'u.id <> ?',
        'u.is_active = TRUE',
        'NOT EXISTS (SELECT 1 FROM likes l WHERE l.sender_id = ? AND l.receiver_id = u.id)',
        'NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))'
      ];

      if (targetGender !== 'Todos') {
        whereClauses.push('u.gender = ?');
        params.push(targetGender);
      }

      whereClauses.push('(u.interested_in = "Todos" OR u.interested_in = ?)');
      params.push(currentUser.gender);

      if (query.city) {
        whereClauses.push('LOWER(p.city) LIKE LOWER(?)');
        params.push(`%${query.city.trim()}%`);
      }

      if (query.min_age) {
        whereClauses.push('TIMESTAMPDIFF(YEAR, u.birth_date, CURDATE()) >= ?');
        params.push(query.min_age);
      }

      if (query.max_age) {
        whereClauses.push('TIMESTAMPDIFF(YEAR, u.birth_date, CURDATE()) <= ?');
        params.push(query.max_age);
      }

      if (query.interest_id) {
        whereClauses.push('EXISTS (SELECT 1 FROM user_interests ui WHERE ui.user_id = u.id AND ui.interest_id = ?)');
        params.push(query.interest_id);
      }

      params.push(query.limit);

      const sql = `
        SELECT u.id, u.name, u.gender,
               TIMESTAMPDIFF(YEAR, u.birth_date, CURDATE()) as age,
               p.city, p.state, p.profession, p.bio, p.relationship_goal,
               (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as primary_photo
        FROM users u
        JOIN profiles p ON p.user_id = u.id
        WHERE ${whereClauses.join(' AND ')}
        ORDER BY RAND()
        LIMIT ?
      `;

      const [candidates] = await pool.query<RowDataPacket[]>(sql, params);

      const enrichedCandidates = await Promise.all(
        candidates.map(async (candidate) => {
          const [photos] = await pool.query<RowDataPacket[]>(
            'SELECT id, photo_url, is_primary FROM photos WHERE user_id = ? ORDER BY is_primary DESC',
            [candidate.id]
          );

          const [interests] = await pool.query<RowDataPacket[]>(
            `SELECT i.id, i.name 
             FROM interests i
             JOIN user_interests ui ON ui.interest_id = i.id
             WHERE ui.user_id = ?`,
            [candidate.id]
          );

          return {
            ...candidate,
            photos,
            interests
          };
        })
      );

      return res.json({
        total: enrichedCandidates.length,
        profiles: enrichedCandidates
      });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: 'Filtros inválidos.', details: error.errors });
      }
      console.error('[discover] Erro:', error);
      return res.status(500).json({ error: 'Erro ao carregar pessoas para descoberta.' });
    }
  }

  // POST /api/likes - Processamento transacional de LIKE/PASS e criação de MATCH
  static async handleLike(req: AuthenticatedRequest, res: Response) {
    const userId = req.user!.id;

    try {
      const data = likeSchema.parse(req.body);

      if (data.receiver_id === userId) {
        return res.status(400).json({ error: 'Não é possível curtir ou dispensar o próprio perfil.' });
      }

      const [targetUsers] = await pool.query<RowDataPacket[]>(
        'SELECT id, name, is_active FROM users WHERE id = ?',
        [data.receiver_id]
      );

      if (targetUsers.length === 0 || !targetUsers[0].is_active) {
        return res.status(404).json({ error: 'Usuário avaliado não existe ou está inativo.' });
      }

      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        await connection.query(
          `INSERT INTO likes (sender_id, receiver_id, action)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE action = VALUES(action), created_at = CURRENT_TIMESTAMP`,
          [userId, data.receiver_id, data.action]
        );

        let isMatch = false;
        let matchDetails = null;

        if (data.action === 'LIKE') {
          const [reciprocalLikes] = await connection.query<RowDataPacket[]>(
            'SELECT id FROM likes WHERE sender_id = ? AND receiver_id = ? AND action = "LIKE"',
            [data.receiver_id, userId]
          );

          if (reciprocalLikes.length > 0) {
            isMatch = true;

            const userOneId = Math.min(userId, data.receiver_id);
            const userTwoId = Math.max(userId, data.receiver_id);

            const [matchResult] = await connection.query<ResultSetHeader>(
              `INSERT INTO matches (user_one_id, user_two_id, is_active)
               VALUES (?, ?, TRUE)
               ON DUPLICATE KEY UPDATE is_active = TRUE`,
              [userOneId, userTwoId]
            );

            let matchId = matchResult.insertId;
            if (!matchId) {
              const [existingMatch] = await connection.query<RowDataPacket[]>(
                'SELECT id FROM matches WHERE user_one_id = ? AND user_two_id = ?',
                [userOneId, userTwoId]
              );
              matchId = existingMatch[0].id;
            }

            const targetUserName = targetUsers[0].name;

            await connection.query(
              `INSERT INTO notifications (user_id, type, content, reference_id)
               VALUES (?, 'MATCH', ?, ?)`,
              [userId, `Você e ${targetUserName} formaram um MATCH!`, matchId]
            );

            await connection.query(
              `INSERT INTO notifications (user_id, type, content, reference_id)
               VALUES (?, 'MATCH', 'Você formou um novo MATCH no CONNECTA!', ?)`,
              [data.receiver_id, matchId]
            );

            const [partnerData] = await connection.query<RowDataPacket[]>(
              `SELECT u.id, u.name,
                      (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as photo_url,
                      p.city, p.profession
               FROM users u
               LEFT JOIN profiles p ON p.user_id = u.id
               WHERE u.id = ?`,
              [data.receiver_id]
            );

            matchDetails = {
              match_id: matchId,
              partner: partnerData[0]
            };
          }
        }

        await connection.commit();

        return res.status(200).json({
          message: data.action === 'LIKE' ? 'Perfil curtido com sucesso!' : 'Perfil dispensado.',
          is_match: isMatch,
          match: matchDetails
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
      console.error('[handleLike] Erro:', error);
      return res.status(500).json({ error: 'Erro ao processar curtida.' });
    }
  }

  // GET /api/matches - Listar todos os MATCHES ativos do usuário
  static async getMyMatches(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;

      const [matches] = await pool.query<RowDataPacket[]>(
        `SELECT m.id as match_id, m.created_at as matched_at,
                u.id as partner_id, u.name as partner_name,
                TIMESTAMPDIFF(YEAR, u.birth_date, CURDATE()) as age,
                p.city, p.profession,
                (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as photo_url,
                (SELECT message FROM messages WHERE match_id = m.id ORDER BY created_at DESC LIMIT 1) as last_message,
                (SELECT created_at FROM messages WHERE match_id = m.id ORDER BY created_at DESC LIMIT 1) as last_message_at,
                (SELECT COUNT(*) FROM messages WHERE match_id = m.id AND sender_id = u.id AND is_read = FALSE) as unread_count
         FROM matches m
         JOIN users u ON u.id = (CASE WHEN m.user_one_id = ? THEN m.user_two_id ELSE m.user_one_id END)
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE (m.user_one_id = ? OR m.user_two_id = ?) AND m.is_active = TRUE
         ORDER BY COALESCE(last_message_at, m.created_at) DESC`,
        [userId, userId, userId]
      );

      return res.json({ matches });
    } catch (error) {
      console.error('[getMyMatches] Erro:', error);
      return res.status(500).json({ error: 'Erro ao listar conexões (matches).' });
    }
  }

  // POST /api/matches/:id/unmatch - Desfazer MATCH
  static async unmatch(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const matchId = Number(req.params.id);

      if (!matchId || isNaN(matchId)) {
        return res.status(400).json({ error: 'ID de match inválido.' });
      }

      const [result] = await pool.query<ResultSetHeader>(
        'UPDATE matches SET is_active = FALSE WHERE id = ? AND (user_one_id = ? OR user_two_id = ?)',
        [matchId, userId, userId]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({ error: 'Match não encontrado ou você não faz parte dessa conexão.' });
      }

      return res.json({ message: 'Conexão desfeita com sucesso.' });
    } catch (error) {
      console.error('[unmatch] Erro:', error);
      return res.status(500).json({ error: 'Erro ao desfazer match.' });
    }
  }
}
