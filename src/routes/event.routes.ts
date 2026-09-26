import { Router } from 'express';
import { EventController } from '../controllers/event.controller';
import { authMiddleware } from '../middlewares/authMiddleware';
import { ownershipMiddleware } from '../middlewares/ownershipMiddleware';

const eventRouter = Router();
const eventController = new EventController();

eventRouter.post('/events', authMiddleware, eventController.create);
eventRouter.get('/events', eventController.index);
eventRouter.get('/events/mine', authMiddleware, eventController.mine);
eventRouter.get('/events/:id', eventController.show);
eventRouter.put(
  '/events/:id',
  authMiddleware,
  ownershipMiddleware,
  eventController.update,
);
eventRouter.delete(
  '/events/:id',
  authMiddleware,
  ownershipMiddleware,
  eventController.delete,
);

export default eventRouter;