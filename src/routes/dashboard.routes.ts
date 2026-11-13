import { Router } from 'express';
import { DashboardController } from '../controllers/dashboard.controller';
import { authMiddleware } from '../middlewares/authMiddleware';
import { organizerMiddleware } from '../middlewares/organizerMiddleware';

const router = Router();
const controller = new DashboardController();

router.get('/organizers/me/dashboard', authMiddleware, organizerMiddleware, controller.show);

export default router;
