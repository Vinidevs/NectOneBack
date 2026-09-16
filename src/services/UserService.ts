import bcrypt from 'bcryptjs';
import { UserRepository } from '../repositories/UserRepository';
import { AppError } from '../errors/AppError';
import { RegisterInput } from '../validators/userValidator';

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
}