import { Router } from 'express';
import { UserController } from '../controllers/UserController';

const userRoutes = Router();
const userController = new UserController();

userRoutes.post('/auth/register', async (req, res, next) => {
  try {
    await userController.register(req, res);
  } catch (err) {
    next(err);
  }
});

export { userRoutes };