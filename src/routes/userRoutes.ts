import { Router } from 'express';
import { UserController } from '../controllers/UserController';
import { authMiddleware } from '../middlewares/authMiddleware';

const userRoutes = Router();
const userController = new UserController();

userRoutes.post('/auth/register', async (req, res, next) => {
  try {
    await userController.register(req, res);
  } catch (err) {
    next(err);
  }
});

userRoutes.post('/auth/login', async (req, res, next) => {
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

userRoutes.post('/auth/forgot-password', async (req, res, next) => {
  try {
    await userController.forgotPassword(req, res);
  } catch (err) {
    next(err);
  }
});

userRoutes.post('/auth/reset-password', async (req, res, next) => {
  try {
    await userController.resetPassword(req, res);
  } catch (err) {
    next(err);
  }
});

export { userRoutes };