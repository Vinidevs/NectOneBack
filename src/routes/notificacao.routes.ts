import { Router } from 'express';
import { NotificacaoController } from '../controllers/notificacao.controller';
import { authMiddleware } from '../middlewares/authMiddleware';

const router = Router();
const controller = new NotificacaoController();

router.get('/users/me/notifications', authMiddleware, controller.list);
router.get('/users/me/notifications/unread-count', authMiddleware, controller.unreadCount);
router.patch('/users/me/notifications/read-all', authMiddleware, controller.readAll);
router.patch('/users/me/notifications/:id/read', authMiddleware, controller.read);
router.delete('/users/me/notifications/:id', authMiddleware, controller.delete);

export default router;
