# CONNECTA — Módulos de Perfis, Descoberta, Likes e Matches

Este documento contém o código-fonte completo dos módulos essenciais da plataforma **CONNECTA**:
- **Perfis e Fotos:** Edição completa com sincronização de interesses e gerenciamento de foto principal.
- **Algoritmo de Descoberta (`GET /api/discover`):** Baralho de perfis com filtros recíprocos de interesse, exclusão de perfis já avaliados ou bloqueados e cálculo dinâmico de idade.
- **Likes e Criação Transacional de Matches (`POST /api/likes`):** Transação ACID no MySQL com detecção de interesse mútuo instantâneo, ordenação canônica dos IDs e geração de notificações automáticas.

---

## 1. Código Fonte dos Novos Módulos

### 1.1. `src/validators/profile.validator.ts`
```typescript
import { z } from 'zod';

export const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  bio: z.string().max(500, 'A biografia pode ter no máximo 500 caracteres').optional(),
  profession: z.string().max(100).optional(),
  city: z.string().min(2, 'Cidade obrigatória').max(100),
  state: z.string().length(2, 'Informe a UF do estado com 2 letras (ex: SP, RJ)').toUpperCase(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  relationship_goal: z.enum([
    'Relacionamento sério',
    'Amizade e novas conexões',
    'Algo casual',
    'Ainda descobrindo',
    'Suporte'
  ], {
    errorMap: () => ({ message: 'Objetivo de relacionamento inválido' })
  }).optional(),
  interest_ids: z.array(z.number().int().positive()).optional()
});

export const addPhotoSchema = z.object({
  photo_url: z.string().url('URL da foto inválida').max(255),
  is_primary: z.boolean().optional().default(false)
});

export const likeSchema = z.object({
  receiver_id: z.number().int().positive('ID de usuário destinatário inválido'),
  action: z.enum(['LIKE', 'PASS'], {
    errorMap: () => ({ message: 'Ação deve ser LIKE ou PASS' })
  })
});

export const discoverQuerySchema = z.object({
  min_age: z.coerce.number().int().min(18).max(100).optional(),
  max_age: z.coerce.number().int().min(18).max(100).optional(),
  city: z.string().optional(),
  interest_id: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20)
});
```

### 1.2. `src/controllers/profile.controller.ts`
```typescript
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
```

### 1.3. `src/controllers/interaction.controller.ts`
```typescript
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
```

### 1.4. `src/routes/profile.routes.ts`
```typescript
import { Router } from 'express';
import { ProfileController } from '../controllers/profile.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();
router.use(authMiddleware);

router.get('/me', ProfileController.getMyProfile);
router.put('/me', ProfileController.updateMyProfile);

export default router;
```

### 1.5. `src/routes/photo.routes.ts`
```typescript
import { Router } from 'express';
import { ProfileController } from '../controllers/profile.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();
router.use(authMiddleware);

router.post('/', ProfileController.addPhoto);
router.delete('/:id', ProfileController.deletePhoto);

export default router;
```

### 1.6. `src/routes/interaction.routes.ts`
```typescript
import { Router } from 'express';
import { InteractionController } from '../controllers/interaction.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();
router.use(authMiddleware);

router.get('/discover', InteractionController.discover);
router.post('/likes', InteractionController.handleLike);
router.get('/matches', InteractionController.getMyMatches);
router.post('/matches/:id/unmatch', InteractionController.unmatch);

export default router;
```

---

## 2. Exemplos de Teste das Novas Rotas (cURL)

### 2.1. Buscar Deck de Perfis para Descoberta (Swipe)
```bash
curl -X GET "http://localhost:3333/api/discover?min_age=20&max_age=35" \
  -H "Authorization: Bearer SEU_TOKEN_JWT"
```

### 2.2. Enviar um LIKE para o usuário de ID 3
```bash
curl -X POST http://localhost:3333/api/likes \
  -H "Authorization: Bearer SEU_TOKEN_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "receiver_id": 3,
    "action": "LIKE"
  }'
```
*Se houver reciprocidade, o JSON de retorno já traz `is_match: true` e os dados do parceiro.*

### 2.3. Consultar Meus Matches Ativos
```bash
curl -X GET http://localhost:3333/api/matches \
  -H "Authorization: Bearer SEU_TOKEN_JWT"
```

### 2.4. Atualizar Perfil e Interesses
```bash
curl -X PUT http://localhost:3333/api/profiles/me \
  -H "Authorization: Bearer SEU_TOKEN_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "bio": "Engenheiro de Software apaixonado por tecnologia e viagens.",
    "profession": "Tech Lead",
    "city": "São Paulo",
    "state": "SP",
    "relationship_goal": "Relacionamento sério",
    "interest_ids": [1, 2, 3, 6]
  }'
```

