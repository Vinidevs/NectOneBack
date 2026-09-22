import bcrypt from 'bcryptjs';
import { UserRepository } from '../repositories/UserRepository';
import { AppError } from '../errors/AppError';
import { RegisterInput, LoginInput } from '../validators/userValidator';
import { generateToken } from '../utils/jwt';

export class UserService {
  private userRepository: UserRepository;

  constructor() {
    this.userRepository = new UserRepository();
  }

  async register(data: RegisterInput) {
    const { name, email, password, role } = data;

    const userExists = await this.userRepository.findByEmail(email);
    if (userExists) {
      throw new AppError('E-mail já cadastrado', 409);
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await this.userRepository.create({
      name,
      email,
      password: hashedPassword,
      role,
    });

    const { password: _, ...userWithoutPassword } = user;

    return userWithoutPassword;
  }

  async login(data: LoginInput) {
    const { email, password } = data;

    const user = await this.userRepository.findByEmail(email);

    if (!user) {
      throw new AppError('E-mail ou senha inválidos', 401);
    }

    const passwordMatch = await bcrypt.compare(password, user.password);

    if (!passwordMatch) {
      throw new AppError('E-mail ou senha inválidos', 401);
    }

    const token = generateToken({ id: user.id, role: user.role });

    const { password: _, ...userWithoutPassword } = user;

    return {
      token,
      user: userWithoutPassword,
    };
  }

  async getById(id: string) {
    const user = await this.userRepository.findById(id);

    if (!user) {
      throw new AppError('Usuário não encontrado', 404);
    }

    const { password: _, ...userWithoutPassword } = user;

    return userWithoutPassword;
  }
}