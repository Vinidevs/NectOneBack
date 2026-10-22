import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { UserRepository } from '../repositories/UserRepository';
import { AppError } from '../errors/AppError';
import { RegisterInput, LoginInput, ResetPasswordInput } from '../validators/userValidator';
import { generateToken } from '../utils/jwt';
import { sendMail } from '../config/mailer';
import { emailLayout, escapeHtml } from '../utils/emailLayout';

export class UserService {
  private userRepository: UserRepository;

  constructor() {
    this.userRepository = new UserRepository();
  }

  private toPublicUser(user: {
    id: string;
    name: string;
    email: string;
    role: string;
    createdAt: Date;
    updatedAt: Date;
    [key: string]: unknown;
  }) {
    const { id, name, email, role, createdAt, updatedAt } = user;
    return { id, name, email, role, createdAt, updatedAt };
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

    return this.toPublicUser(user);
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

    return { token, user: this.toPublicUser(user) };
  }

  async getById(id: string) {
    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new AppError('Usuário não encontrado', 404);
    }

    return this.toPublicUser(user);
  }

  async forgotPassword(email: string) {
    const user = await this.userRepository.findByEmail(email);
    const genericMsg = { message: 'Se o e-mail estiver registado, receberá um link de redefinição em breve.' };

    if (!user) {
      return genericMsg;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetPasswordTokenHash = crypto
      .createHash('sha256')
      .update(resetToken)
      .digest('hex');
    const resetPasswordExpiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hora

    await this.userRepository.update(user.id, {
      resetPasswordTokenHash,
      resetPasswordExpiresAt,
    });

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const resetLink = `${frontendUrl}/pages/autenticacao/redefinir-senha?token=${resetToken}`;

    await sendMail({
      to: user.email,
      subject: 'Recuperação de senha - NectOne',
      html: emailLayout({
        titulo: 'Redefinir sua senha',
        conteudo: `<p style="margin:0">Olá, ${escapeHtml(user.name)}! Recebemos um pedido para redefinir a senha da sua conta. Clique no botão abaixo para criar uma nova.</p>`,
        botao: { texto: 'Redefinir senha', href: resetLink },
        rodape: 'Este link expira em 1 hora. Se você não pediu a redefinição, ignore este e-mail: sua senha continua a mesma.',
      }),
    });

    return genericMsg;
  }

  async resetPassword(data: ResetPasswordInput) {
    const { token, password } = data;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    const user = await this.userRepository.findByResetTokenHash(tokenHash);
    if (!user) {
      throw new AppError('Token inválido ou expirado', 400);
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await this.userRepository.update(user.id, {
      password: hashedPassword,
      resetPasswordTokenHash: null,
      resetPasswordExpiresAt: null,
    });

    return { message: 'Palavra-passe redefinida com sucesso.' };
  }
}