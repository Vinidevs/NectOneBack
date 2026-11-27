import { Router } from 'express';
import { UserController } from '../controllers/UserController';
import { InscricaoController } from '../controllers/inscricao.controller';
import { authMiddleware } from '../middlewares/authMiddleware';
import { limiteContaSensivel, limiteLogin } from '../middlewares/rateLimit';

const userRoutes = Router();
const userController = new UserController();
const inscricaoController = new InscricaoController();

userRoutes.post('/auth/register', limiteContaSensivel, async (req, res, next) => {
  try {
    await userController.register(req, res);
  } catch (err) {
    next(err);
  }
});

userRoutes.post('/auth/login', limiteLogin, async (req, res, next) => {
  try {
    await userController.login(req, res);
  } catch (err) {
    next(err);
  }
});

userRoutes.get('/auth/me', authMiddleware, async (req, res, next) => {
  try {
    await userController.me(req, res);
  } catch (err) {
    next(err);
  }
});

userRoutes.post('/auth/forgot-password', limiteContaSensivel, async (req, res, next) => {
  try {
    await userController.forgotPassword(req, res);
  } catch (err) {
    next(err);
  }
});

userRoutes.post('/auth/reset-password', limiteContaSensivel, async (req, res, next) => {
  try {
    await userController.resetPassword(req, res);
  } catch (err) {
    next(err);
  }
});

userRoutes.get('/users/me/registrations', authMiddleware, inscricaoController.mine);

export { userRoutes };