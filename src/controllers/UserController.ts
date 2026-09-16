import { Request, Response } from 'express';
import { UserService } from '../services/UserService';
import { registerSchema } from '../validators/userValidator';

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
}