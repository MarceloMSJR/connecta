import { Router } from 'express';
import { MessageController } from '../controllers/message.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();

router.use(authMiddleware);

// Histórico de mensagens e envio REST
router.get('/matches/:id/messages', MessageController.getMessages);
router.post('/matches/:id/messages', MessageController.sendMessage);

export default router;
