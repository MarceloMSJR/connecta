# CONNECTA — Módulos de Backend e Autenticação (Node.js + Express + MySQL)

Este documento contém todos os arquivos de configuração, pool de conexão MySQL com `mysql2/promise` e os módulos de autenticação completos com TypeScript, Zod, bcrypt e JWT para a plataforma **CONNECTA**.

---

## 1. Passo a Passo de Instalação e Execução

### 1.1. Inicializar o projeto
Na pasta `backend/`:
```bash
npm install
```

### 1.2. Configurar variáveis de ambiente
Copie o arquivo `.env.example` para `.env`:
```bash
cp .env.example .env
```
Edite o `.env` com a senha do seu MySQL local:
```env
PORT=3333
NODE_ENV=development

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=sua_senha_do_mysql
DB_NAME=connecta_db

JWT_SECRET=connecta_jwt_super_secret_key_2026_dev_env
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://localhost:5173
```

### 1.3. Iniciar o servidor em modo desenvolvimento
```bash
npm run dev
```
O console exibirá:
```text
✅ [MySQL] Conexão com o banco connecta_db estabelecida com sucesso!
🚀 [CONNECTA API] Servidor rodando em http://localhost:3333
📡 Rotas de autenticação prontas em http://localhost:3333/api/auth
```

---

## 2. Código Fonte dos Arquivos

### 2.1. `package.json`
```json
{
  "name": "connecta-backend",
  "version": "1.0.0",
  "description": "API REST e WebSocket para a plataforma CONNECTA",
  "main": "dist/server.js",
  "scripts": {
    "dev": "ts-node-dev --respawn --transpile-only src/server.ts",
    "build": "rimraf dist && tsc",
    "start": "node dist/server.js"
  },
  "dependencies": {
    "bcryptjs": "^2.4.3",
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "jsonwebtoken": "^9.0.2",
    "mysql2": "^3.9.7",
    "socket.io": "^4.7.5",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@types/bcryptjs": "^2.4.6",
    "@types/cors": "^2.8.17",
    "@types/express": "^4.17.21",
    "@types/jsonwebtoken": "^9.0.6",
    "@types/node": "^20.12.12",
    "rimraf": "^5.0.7",
    "ts-node-dev": "^2.0.0",
    "typescript": "^5.4.5"
  }
}
```

### 2.2. `tsconfig.json`
```json
{
  "compilerOptions": {
    "target": "es2022",
    "module": "commonjs",
    "lib": ["es2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "moduleResolution": "node"
  },
  "include": ["src/**/*"]
}
```

### 2.3. `.env.example`
```env
PORT=3333
NODE_ENV=development

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=sua_senha_aqui
DB_NAME=connecta_db

JWT_SECRET=connecta_jwt_super_secret_key_2026_dev_env
JWT_EXPIRES_IN=7d

CORS_ORIGIN=http://localhost:5173
```

### 2.4. `src/types/index.ts`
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
```

### 2.5. `src/config/database.ts`
```typescript
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

export const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'connecta_db',
  waitForConnections: true,
  connectionLimit: 10,
  maxIdle: 10,
  idleTimeout: 60000,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  charset: 'utf8mb4'
});

export async function testDatabaseConnection(): Promise<void> {
  try {
    const connection = await pool.getConnection();
    console.log('✅ [MySQL] Conexão com o banco connecta_db estabelecida com sucesso!');
    connection.release();
  } catch (error) {
    console.error('❌ [MySQL] Falha ao conectar ao banco de dados:', error);
    process.exit(1);
  }
}
```

### 2.6. `src/validators/auth.validator.ts`
```typescript
import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().min(2, 'O nome deve ter no mínimo 2 caracteres').max(100),
  email: z.string().email('E-mail inválido').max(150),
  password: z.string().min(6, 'A senha deve ter no mínimo 6 caracteres'),
  confirmPassword: z.string().min(6),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de data inválido (AAAA-MM-DD)').refine((val) => {
    const birth = new Date(val);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age >= 18;
  }, {
    message: 'É necessário ter no mínimo 18 anos completos para se cadastrar na plataforma'
  }),
  gender: z.enum(['Masculino', 'Feminino', 'Outro'], {
    errorMap: () => ({ message: 'Gênero inválido' })
  }),
  interested_in: z.enum(['Masculino', 'Feminino', 'Todos'], {
    errorMap: () => ({ message: 'Interesse de preferência inválido' })
  }),
  accept_terms: z.boolean().refine(val => val === true, {
    message: 'Você deve aceitar os termos de uso para continuar'
  })
}).refine((data) => data.password === data.confirmPassword, {
  message: 'A confirmação de senha não confere com a senha informada',
  path: ['confirmPassword']
});

export const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  password: z.string().min(1, 'A senha é obrigatória')
});
```

### 2.7. `src/middlewares/auth.middleware.ts`
```typescript
import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AuthenticatedRequest, UserAuthPayload } from '../types';

export function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Acesso não autorizado. Token JWT não fornecido ou em formato inválido.'
    });
  }

  const token = authHeader.split(' ')[1];
  const secret = process.env.JWT_SECRET || 'connecta_jwt_super_secret_key_2026_dev_env';

  try {
    const decoded = jwt.verify(token, secret) as UserAuthPayload;
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({
      error: 'Token inválido ou expirado. Faça login novamente.'
    });
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Acesso restrito. Permissão de administrador exigida.'
    });
  }
  next();
}
```

### 2.8. `src/controllers/auth.controller.ts`
```typescript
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
```

### 2.9. `src/routes/auth.routes.ts`
```typescript
import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();

router.post('/register', AuthController.register);
router.post('/login', AuthController.login);
router.get('/me', authMiddleware, AuthController.getMe);

export default router;
```

### 2.10. `src/server.ts`
```typescript
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.routes';
import { testDatabaseConnection } from './config/database';

dotenv.config();

const app = express();
const port = process.env.PORT || 3333;

app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'CONNECTA API', timestamp: new Date() });
});

app.use('/api/auth', authRoutes);

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled Error:', err);
  res.status(500).json({
    error: 'Ocorreu um erro interno no servidor.',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

async function bootstrap() {
  await testDatabaseConnection();
  app.listen(port, () => {
    console.log(`🚀 [CONNECTA API] Servidor rodando em http://localhost:${port}`);
    console.log(`📡 Rotas de autenticação prontas em http://localhost:${port}/api/auth`);
  });
}

bootstrap();
```

---

## 3. Exemplos de Teste (cURL)

### 3.1. Testar Login com usuário da seed:
```bash
curl -X POST http://localhost:3333/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "lucas@exemplo.com",
    "password": "connecta123"
  }'
```

### 3.2. Testar consulta da sessão atual (GET /me):
```bash
curl -X GET http://localhost:3333/api/auth/me \
  -H "Authorization: Bearer SEU_TOKEN_JWT_AQUI"
```

