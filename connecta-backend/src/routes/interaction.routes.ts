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
