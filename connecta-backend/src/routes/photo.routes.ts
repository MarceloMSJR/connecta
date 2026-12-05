import { Router } from 'express';
import { ProfileController } from '../controllers/profile.controller';
import { authMiddleware } from '../middlewares/auth.middleware';

const router = Router();
router.use(authMiddleware);

router.post('/', ProfileController.addPhoto);
router.delete('/:id', ProfileController.deletePhoto);

export default router;
