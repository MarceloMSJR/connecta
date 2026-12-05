import { Request, Response } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../config/database';
import { updateProfileSchema, addPhotoSchema } from '../validators/profile.validator';
import { AuthenticatedRequest } from '../types';

export class ProfileController {
  // GET /api/profiles/me
  static async getMyProfile(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;

      const [profiles] = await pool.query<RowDataPacket[]>(
        `SELECT u.id as user_id, u.name, u.email, u.birth_date,
                TIMESTAMPDIFF(YEAR, u.birth_date, CURDATE()) as age,
                u.gender, u.interested_in,
                p.bio, p.profession, p.city, p.state, p.latitude, p.longitude, p.relationship_goal
         FROM users u
         JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ?`,
        [userId]
      );

      if (profiles.length === 0) {
        return res.status(404).json({ error: 'Perfil não encontrado.' });
      }

      const [photos] = await pool.query<RowDataPacket[]>(
        'SELECT id, photo_url, is_primary FROM photos WHERE user_id = ? ORDER BY is_primary DESC, id ASC',
        [userId]
      );

      const [interests] = await pool.query<RowDataPacket[]>(
        `SELECT i.id, i.name 
         FROM interests i
         JOIN user_interests ui ON ui.interest_id = i.id
         WHERE ui.user_id = ?`,
        [userId]
      );

      return res.json({
        profile: {
          ...profiles[0],
          photos,
          interests
        }
      });
    } catch (error) {
      console.error('[getMyProfile] Erro:', error);
      return res.status(500).json({ error: 'Erro interno ao buscar perfil.' });
    }
  }

  // PUT /api/profiles/me
  static async updateMyProfile(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const data = updateProfileSchema.parse(req.body);

      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();

        if (data.name) {
          await connection.query('UPDATE users SET name = ? WHERE id = ?', [data.name, userId]);
        }

        await connection.query(
          `UPDATE profiles 
           SET bio = COALESCE(?, bio),
               profession = COALESCE(?, profession),
               city = ?,
               state = ?,
               latitude = ?,
               longitude = ?,
               relationship_goal = COALESCE(?, relationship_goal)
           WHERE user_id = ?`,
          [
            data.bio !== undefined ? data.bio : null,
            data.profession !== undefined ? data.profession : null,
            data.city,
            data.state,
            data.latitude !== undefined ? data.latitude : null,
            data.longitude !== undefined ? data.longitude : null,
            data.relationship_goal !== undefined ? data.relationship_goal : null,
            userId
          ]
        );

        if (data.interest_ids) {
          await connection.query('DELETE FROM user_interests WHERE user_id = ?', [userId]);

          if (data.interest_ids.length > 0) {
            const values = data.interest_ids.map(id => [userId, id]);
            await connection.query(
              'INSERT INTO user_interests (user_id, interest_id) VALUES ?',
              [values]
            );
          }
        }

        await connection.commit();
        return res.json({ message: 'Perfil atualizado com sucesso!' });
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
      console.error('[updateMyProfile] Erro:', error);
      return res.status(500).json({ error: 'Erro interno ao atualizar perfil.' });
    }
  }

  // POST /api/photos
  static async addPhoto(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const data = addPhotoSchema.parse(req.body);

      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();

        const [existingPhotos] = await connection.query<RowDataPacket[]>(
          'SELECT COUNT(*) as count FROM photos WHERE user_id = ?',
          [userId]
        );
        const photoCount = (existingPhotos[0] as any).count;

        let isPrimary = data.is_primary || photoCount === 0;

        if (isPrimary) {
          await connection.query('UPDATE photos SET is_primary = FALSE WHERE user_id = ?', [userId]);
        }

        const [result] = await connection.query<ResultSetHeader>(
          'INSERT INTO photos (user_id, photo_url, is_primary) VALUES (?, ?, ?)',
          [userId, data.photo_url, isPrimary]
        );

        await connection.commit();

        return res.status(201).json({
          message: 'Foto adicionada com sucesso!',
          photo: {
            id: result.insertId,
            user_id: userId,
            photo_url: data.photo_url,
            is_primary: isPrimary
          }
        });
      } catch (err) {
        await connection.rollback();
        throw err;
      } finally {
        connection.release();
      }
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: 'URL ou parâmetros de foto inválidos.', details: error.errors });
      }
      console.error('[addPhoto] Erro:', error);
      return res.status(500).json({ error: 'Erro interno ao adicionar foto.' });
    }
  }

  // DELETE /api/photos/:id
  static async deletePhoto(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const photoId = Number(req.params.id);

      if (!photoId || isNaN(photoId)) {
        return res.status(400).json({ error: 'ID de foto inválido.' });
      }

      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();

        const [photos] = await connection.query<RowDataPacket[]>(
          'SELECT is_primary FROM photos WHERE id = ? AND user_id = ?',
          [photoId, userId]
        );

        if (photos.length === 0) {
          connection.release();
          return res.status(404).json({ error: 'Foto não encontrada.' });
        }

        const wasPrimary = photos[0].is_primary;

        await connection.query('DELETE FROM photos WHERE id = ?', [photoId]);

        if (wasPrimary) {
          const [remaining] = await connection.query<RowDataPacket[]>(
            'SELECT id FROM photos WHERE user_id = ? ORDER BY id ASC LIMIT 1',
            [userId]
          );

          if (remaining.length > 0) {
            await connection.query('UPDATE photos SET is_primary = TRUE WHERE id = ?', [remaining[0].id]);
          }
        }

        await connection.commit();
        return res.json({ message: 'Foto removida com sucesso.' });
      } catch (err) {
        await connection.rollback();
        throw err;
      } finally {
        connection.release();
      }
    } catch (error) {
      console.error('[deletePhoto] Erro:', error);
      return res.status(500).json({ error: 'Erro interno ao remover foto.' });
    }
  }

  // GET /api/interests
  static async getInterests(req: Request, res: Response) {
    try {
      const [interests] = await pool.query<RowDataPacket[]>(
        'SELECT id, name FROM interests ORDER BY name ASC'
      );
      return res.json({ interests });
    } catch (error) {
      console.error('[getInterests] Erro:', error);
      return res.status(500).json({ error: 'Erro ao carregar lista de interesses.' });
    }
  }
}
