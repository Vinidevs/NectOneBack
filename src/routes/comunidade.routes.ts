import { Router } from 'express';
import { ComunidadeController } from '../controllers/comunidade.controller';
import { authMiddleware, optionalAuthMiddleware } from '../middlewares/authMiddleware';
import { organizerMiddleware } from '../middlewares/organizerMiddleware';

const router = Router();
const controller = new ComunidadeController();

router.post('/communities', authMiddleware, organizerMiddleware, controller.create);
router.get('/communities', optionalAuthMiddleware, controller.list);
router.get('/communities/mine', authMiddleware, controller.mine);
router.get('/communities/:id', optionalAuthMiddleware, controller.show);
router.put('/communities/:id', authMiddleware, controller.update);
router.delete('/communities/:id', authMiddleware, controller.delete);

router.post('/communities/:id/follow', authMiddleware, controller.follow);
router.delete('/communities/:id/follow', authMiddleware, controller.unfollow);
router.get('/communities/:id/followers', authMiddleware, controller.followers);

router.get('/users/me/following', authMiddleware, controller.following);

export default router;
