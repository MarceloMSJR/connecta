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
const port = process.env.PORT || 3001;

app.use(cors({
  origin: ['https://connecta-app.netlify.app', 'http://localhost:5173', 'http://localhost:3000'],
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
