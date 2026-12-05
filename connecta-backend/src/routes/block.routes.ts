import { Router } from 'express';
import { BlockController } from '../controllers/block.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();

router.use(authMiddleware);

router.post('/', BlockController.blockUser);
router.get('/', BlockController.listBlocks);
router.delete('/:blockedId', BlockController.unblockUser);

export default router;
