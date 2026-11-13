import { Router } from 'express';
import { EventController } from '../controllers/event.controller';
import { InscricaoController } from '../controllers/inscricao.controller';
import { AvaliacaoController } from '../controllers/avaliacao.controller';
import { authMiddleware, optionalAuthMiddleware } from '../middlewares/authMiddleware';
import { ownershipMiddleware } from '../middlewares/ownershipMiddleware';
import { organizerMiddleware } from '../middlewares/organizerMiddleware';

const eventRouter = Router();
const eventController = new EventController();
const inscricaoController = new InscricaoController();
const avaliacaoController = new AvaliacaoController();

eventRouter.post('/events', authMiddleware, organizerMiddleware, eventController.create);
eventRouter.get('/events', eventController.index);
// Rotas fixas antes de /events/:id, senão "mine"/"locations" virariam um :id.
eventRouter.get('/events/locations', eventController.locais);
eventRouter.get('/events/recommended', optionalAuthMiddleware, eventController.recomendados);
eventRouter.get('/events/mine', authMiddleware, eventController.mine);
eventRouter.get('/events/:id', optionalAuthMiddleware, eventController.show);
eventRouter.put('/events/:id', authMiddleware, ownershipMiddleware, eventController.update);
eventRouter.delete('/events/:id', authMiddleware, ownershipMiddleware, eventController.delete);

// Inscrições. Aqui não vale o organizerMiddleware: quem se inscreve é participante.
eventRouter.post('/events/:id/register', authMiddleware, inscricaoController.register);
eventRouter.delete('/events/:id/register', authMiddleware, inscricaoController.cancel);
eventRouter.post('/events/:id/waitlist', authMiddleware, inscricaoController.joinWaitlist);
eventRouter.delete('/events/:id/waitlist', authMiddleware, inscricaoController.leaveWaitlist);
eventRouter.get(
  '/events/:id/participants',
  authMiddleware,
  ownershipMiddleware,
  inscricaoController.participants,
);

// Check-in na portaria: só o organizador dono do evento.
eventRouter.post('/events/:id/checkin', authMiddleware, ownershipMiddleware, inscricaoController.checkin);
eventRouter.delete(
  '/events/:id/checkin/:inscricaoId',
  authMiddleware,
  ownershipMiddleware,
  inscricaoController.undoCheckin,
);

// Avaliações: leitura pública; avaliar exige ter participado (regra no service).
eventRouter.get('/events/:id/reviews', avaliacaoController.list);
eventRouter.post('/events/:id/reviews', authMiddleware, avaliacaoController.upsert);
eventRouter.delete('/events/:id/reviews/me', authMiddleware, avaliacaoController.deleteMine);

export default eventRouter;
