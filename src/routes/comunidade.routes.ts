import { Router } from 'express';
import { ComunidadeController } from '../controllers/comunidade.controller';
import { authMiddleware } from '../middlewares/authMiddleware';
import { organizerMiddleware } from '../middlewares/organizerMiddleware'; // O teu middleware de verificação de role
import { comunidadeOwnershipMiddleware } from '../middlewares/comunidadeOwnershipMiddleware';
// Exemplo caso o middleware esteja no mesmo ficheiro do authMiddleware padrão
import { optionalAuthMiddleware } from '../middlewares/authMiddleware';

const comunidadeRouter = Router();
const comunidadeController = new ComunidadeController();

// POST: Autenticado + Deve ser Organizador
comunidadeRouter.post('/communities', authMiddleware, organizerMiddleware, comunidadeController.create);

// PUT: Autenticado + Dono da Comunidade
comunidadeRouter.put('/communities/:id', authMiddleware, comunidadeOwnershipMiddleware, comunidadeController.update);

// DELETE: Autenticado + Dono da Comunidade
comunidadeRouter.delete('/communities/:id', authMiddleware, comunidadeOwnershipMiddleware, comunidadeController.delete);

// GET: Listagem pública com paginação, busca e token opcional
comunidadeRouter.get('/communities', optionalAuthMiddleware, comunidadeController.list);

export default comunidadeRouter;