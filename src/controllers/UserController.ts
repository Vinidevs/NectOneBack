import { Request, Response } from 'express';
import { UserService } from '../services/UserService';
import { 
  registerSchema, 
  loginSchema, 
  forgotPasswordSchema,
  resetPasswordSchema
} from '../validators/userValidator';
import { AppError } from '../errors/AppError';

export class UserController {
  private userService: UserService;

  constructor() {
    this.userService = new UserService();
  }

  async register(req: Request, res: Response) {
    const data = registerSchema.parse(req.body);
    const user = await this.userService.register(data);

    return res.status(201).json(user);
  }

  async login(req: Request, res: Response) {
    const data = loginSchema.parse(req.body);
    const result = await this.userService.login(data);

    return res.status(200).json(result);
  }

  async me(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError('Token de autenticação ausente', 401);
    }

    const user = await this.userService.getById(req.user.id);
    return res.status(200).json(user);
  }

  async forgotPassword(req: Request, res: Response) {
    const { email } = forgotPasswordSchema.parse(req.body);
    const result = await this.userService.forgotPassword(email);

    return res.status(200).json(result);
  }

  async resetPassword(req: Request, res: Response) {
  const data = resetPasswordSchema.parse(req.body);
  const result = await this.userService.resetPassword(data);

  return res.status(200).json(result);
}

}