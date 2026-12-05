import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../config/database';
import { registerSchema, loginSchema } from '../validators/auth.validator';
import { AuthenticatedRequest, UserAuthPayload } from '../types';

export class AuthController {
  // POST /api/auth/register
  static async register(req: Request, res: Response) {
    try {
      const validatedData = registerSchema.parse(req.body);

      // Verificar se e-mail já existe
      const [existingUsers] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [validatedData.email]
      );

      if (existingUsers.length > 0) {
        return res.status(409).json({
          error: 'Este e-mail já está em uso por outro usuário.'
        });
      }

      // Hash seguro da senha com bcrypt (10 rounds)
      const passwordHash = await bcrypt.hash(validatedData.password, 10);

      // Conexão com transação para criar usuário + registro inicial de perfil
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();

        const [userResult] = await connection.query<ResultSetHeader>(
          `INSERT INTO users (name, email, password_hash, birth_date, gender, interested_in, role, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 'USER', TRUE)`,
          [
            validatedData.name,
            validatedData.email,
            passwordHash,
            validatedData.birth_date,
            validatedData.gender,
            validatedData.interested_in
          ]
        );

        const newUserId = userResult.insertId;

        // Criar registro inicial de perfil associado
        await connection.query(
          `INSERT INTO profiles (user_id, city, state, bio, relationship_goal)
           VALUES (?, 'Não informada', 'UF', 'Olá! Acabei de entrar no CONNECTA.', 'Ainda descobrindo')`,
          [newUserId]
        );

        await connection.commit();

        // Gerar token JWT
        const tokenPayload: UserAuthPayload = {
          id: newUserId,
          email: validatedData.email,
          role: 'USER'
        };

        const secret = process.env.JWT_SECRET || 'connecta_jwt_super_secret_key_2026_dev_env';
        const token = jwt.sign(tokenPayload, secret, {
          expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as any
        });

        return res.status(201).json({
          message: 'Cadastro realizado com sucesso!',
          token,
          user: {
            id: newUserId,
            name: validatedData.name,
            email: validatedData.email,
            birth_date: validatedData.birth_date,
            gender: validatedData.gender,
            interested_in: validatedData.interested_in,
            role: 'USER'
          }
        });
      } catch (transactionError) {
        await connection.rollback();
        throw transactionError;
      } finally {
        connection.release();
      }
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({
          error: 'Dados inválidos.',
          details: error.errors.map((e: any) => ({
            field: e.path.join('.'),
            message: e.message
          }))
        });
      }
      console.error('[AuthController.register] Erro:', error);
      return res.status(500).json({ error: 'Erro interno ao processar cadastro.' });
    }
  }

  // POST /api/auth/login
  static async login(req: Request, res: Response) {
    try {
      const validatedData = loginSchema.parse(req.body);

      const [users] = await pool.query<RowDataPacket[]>(
        `SELECT u.id, u.name, u.email, u.password_hash, u.birth_date, u.gender, u.interested_in, u.role, u.is_active,
                p.city, p.state, p.profession,
                (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as primary_photo
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.email = ? LIMIT 1`,
        [validatedData.email]
      );

      if (users.length === 0) {
        return res.status(401).json({ error: 'Credenciais inválidas.' });
      }

      const user = users[0];

      if (!user.is_active) {
        return res.status(403).json({
          error: 'Esta conta foi suspensa ou desativada. Entre em contato com o suporte.'
        });
      }

      const isPasswordValid = await bcrypt.compare(validatedData.password, user.password_hash);
      if (!isPasswordValid) {
        return res.status(401).json({ error: 'Credenciais inválidas.' });
      }

      const tokenPayload: UserAuthPayload = {
        id: user.id,
        email: user.email,
        role: user.role
      };

      const secret = process.env.JWT_SECRET || 'connecta_jwt_super_secret_key_2026_dev_env';
      const token = jwt.sign(tokenPayload, secret, {
        expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as any
      });

      return res.json({
        message: 'Login realizado com sucesso!',
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          birth_date: user.birth_date,
          gender: user.gender,
          interested_in: user.interested_in,
          role: user.role,
          city: user.city,
          state: user.state,
          profession: user.profession,
          primary_photo: user.primary_photo || null
        }
      });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({
          error: 'Campos inválidos.',
          details: error.errors.map((e: any) => ({
            field: e.path.join('.'),
            message: e.message
          }))
        });
      }
      console.error('[AuthController.login] Erro:', error);
      return res.status(500).json({ error: 'Erro interno ao realizar login.' });
    }
  }

  // GET /api/auth/me
  static async getMe(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;

      const [users] = await pool.query<RowDataPacket[]>(
        `SELECT u.id, u.name, u.email, u.birth_date, u.gender, u.interested_in, u.role, u.created_at,
                p.bio, p.profession, p.city, p.state, p.relationship_goal,
                (SELECT photo_url FROM photos WHERE user_id = u.id AND is_primary = TRUE LIMIT 1) as primary_photo
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ? AND u.is_active = TRUE LIMIT 1`,
        [userId]
      );

      if (users.length === 0) {
        return res.status(404).json({ error: 'Usuário não encontrado ou inativo.' });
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

      const user = users[0];

      return res.json({
        user: {
          ...user,
          photos,
          interests
        }
      });
    } catch (error) {
      console.error('[AuthController.getMe] Erro:', error);
      return res.status(500).json({ error: 'Erro interno ao obter dados do usuário.' });
    }
  }
}
