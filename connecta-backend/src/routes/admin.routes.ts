import { Router } from 'express';
import { ReportController } from '../controllers/report.controller';
import { authMiddleware, requireAdmin } from '../middlewares/auth.middleware';

const router = Router();

// Todas as rotas administrativas requerem autenticação e perfil ADMIN
router.use(authMiddleware, requireAdmin);

router.get('/reports', ReportController.listAdminReports);
router.patch('/reports/:id/status', ReportController.updateReportStatus);

export default router;
