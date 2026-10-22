import { Router } from 'express';
import { EventController } from '../controllers/event.controller';
import { InscricaoController } from '../controllers/inscricao.controller';
import { authMiddleware, optionalAuthMiddleware } from '../middlewares/authMiddleware';
import { ownershipMiddleware } from '../middlewares/ownershipMiddleware';
import { organizerMiddleware } from '../middlewares/organizerMiddleware';

const eventRouter = Router();
const eventController = new EventController();
const inscricaoController = new InscricaoController();

eventRouter.post('/events', authMiddleware, organizerMiddleware, eventController.create);
eventRouter.get('/events', eventController.index);
eventRouter.get('/events/mine', authMiddleware, eventController.mine);
eventRouter.get('/events/:id', optionalAuthMiddleware, eventController.show);
eventRouter.put('/events/:id', authMiddleware, ownershipMiddleware, eventController.update);
eventRouter.delete('/events/:id', authMiddleware, ownershipMiddleware, eventController.delete);

// Inscrições. Aqui não vale o organizerMiddleware: quem se inscreve é participante.
eventRouter.post('/events/:id/register', authMiddleware, inscricaoController.register);
eventRouter.delete('/events/:id/register', authMiddleware, inscricaoController.cancel);
eventRouter.get(
  '/events/:id/participants',
  authMiddleware,
  ownershipMiddleware,
  inscricaoController.participants,
);

export default eventRouter;
