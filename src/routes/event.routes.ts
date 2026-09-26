import { Router } from 'express';
import { EventController } from '../controllers/event.controller';
import { authMiddleware } from '../middlewares/authMiddleware';

const eventRouter = Router();
const eventController = new EventController();

eventRouter.post('/events', authMiddleware, eventController.create);
eventRouter.get('/events', eventController.index);
eventRouter.get('/events/mine', authMiddleware, eventController.mine);  // ← NOVO (antes do /:id)
eventRouter.get('/events/:id', eventController.show);
export default eventRouter;