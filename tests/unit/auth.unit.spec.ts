/**
 * Testes UNITÁRIOS do módulo de Autenticação (User/Login).
 *
 * Diferente de `tests/auth.test.ts` (integração, bate no Postgres via HTTP),
 * aqui cada peça é testada isolada:
 *   - UserService        → com o UserRepository mockado (sem banco)
 *   - registerSchema     → validação Zod pura
 *   - generateToken/verifyToken (utils/jwt)
 *   - authMiddleware     → com req/res/next falsos
 *
 * Por isso rodam sem banco de dados, sem SMTP e sem .env.
 */
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';

// ---------------------------------------------------------------------------
// Mocks (o jest "iça" os jest.mock para antes dos imports)
// ---------------------------------------------------------------------------

const SEGREDO_TESTE = 'segredo-dos-testes-unitarios';

// Variáveis de ambiente fixas: não depende de .env.
jest.mock('../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    JWT_SECRET: 'segredo-dos-testes-unitarios',
    JWT_EXPIRES_IN: '1h',
  },
}));

// E-mail: o UserService importa o mailer, mas nenhum teste aqui envia e-mail.
jest.mock('../../src/config/mailer', () => ({ sendMail: jest.fn() }));

// Repositório falso: o "banco" passa a ser estas funções.
const mockFindByEmail = jest.fn();
const mockFindById = jest.fn();
const mockCreate = jest.fn();

jest.mock('../../src/repositories/UserRepository', () => ({
  UserRepository: jest.fn().mockImplementation(() => ({
    findByEmail: mockFindByEmail,
    findById: mockFindById,
    create: mockCreate,
  })),
}));

import { UserService } from '../../src/services/UserService';
import { registerSchema } from '../../src/validators/userValidator';
import { generateToken, verifyToken } from '../../src/utils/jwt';
import { authMiddleware } from '../../src/middlewares/authMiddleware';
import { AppError } from '../../src/errors/AppError';

// ---------------------------------------------------------------------------
// Dados de apoio
// ---------------------------------------------------------------------------

const dadosValidos = {
  name: 'Maria Teste',
  email: 'maria@nectone.com',
  password: 'senhaForte123',
  role: 'participante' as const,
};

/** Simula o registro que o Prisma devolveria do banco. */
async function usuarioSalvo(senhaEmTextoPuro = dadosValidos.password) {
  return {
    id: 'b6f1c2d4-0000-4000-8000-000000000001',
    name: dadosValidos.name,
    email: dadosValidos.email,
    password: await bcrypt.hash(senhaEmTextoPuro, 4), // custo baixo: teste rápido
    role: dadosValidos.role,
    createdAt: new Date('2026-11-01T10:00:00Z'),
    updatedAt: new Date('2026-11-01T10:00:00Z'),
    resetPasswordTokenHash: null,
    resetPasswordExpiresAt: null,
  };
}

/** Executa o middleware e devolve o erro lançado (ou undefined) e o next. */
function rodarMiddleware(authorization?: string) {
  const req = { headers: authorization ? { authorization } : {} } as Request;
  const res = {} as Response;
  const next = jest.fn() as unknown as NextFunction;

  let erro: unknown;
  try {
    authMiddleware(req, res, next);
  } catch (e) {
    erro = e;
  }
  return { req, next: next as unknown as jest.Mock, erro };
}

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------

describe('Auth (unitário) — cadastro de usuário', () => {
  let service: UserService;

  beforeEach(() => {
    service = new UserService();
  });

  it('1. deve criar usuário com dados válidos', async () => {
    mockFindByEmail.mockResolvedValue(null);
    mockCreate.mockImplementation(async (data) => ({
      ...(await usuarioSalvo()),
      password: data.password,
    }));

    const usuario = await service.register(dadosValidos);

    // Devolve os dados públicos, sem a senha.
    expect(usuario).toMatchObject({
      id: expect.any(String),
      name: dadosValidos.name,
      email: dadosValidos.email,
      role: dadosValidos.role,
    });
    expect(usuario).not.toHaveProperty('password');

    // Salva a senha com hash bcrypt, nunca em texto puro.
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const senhaGravada: string = mockCreate.mock.calls[0][0].password;
    expect(senhaGravada).not.toBe(dadosValidos.password);
    expect(await bcrypt.compare(dadosValidos.password, senhaGravada)).toBe(true);
  });

  it('2. deve rejeitar criação com e-mail duplicado', async () => {
    mockFindByEmail.mockResolvedValue(await usuarioSalvo());

    const promessa = service.register(dadosValidos);

    await expect(promessa).rejects.toBeInstanceOf(AppError);
    await expect(promessa).rejects.toMatchObject({
      message: 'E-mail já cadastrado',
      statusCode: 409,
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe('Auth (unitário) — validação do cadastro (registerSchema)', () => {
  it('3. deve rejeitar e-mail em formato inválido', () => {
    const invalidos = ['maria', 'maria@', '@nectone.com', 'maria nectone.com', 'maria@@nectone.com'];

    for (const email of invalidos) {
      const resultado = registerSchema.safeParse({ ...dadosValidos, email });

      expect(resultado.success).toBe(false);
      if (!resultado.success) {
        const erroEmail = resultado.error.issues.find((i) => i.path[0] === 'email');
        expect(erroEmail?.message).toBe('E-mail inválido');
      }
    }
  });

  it('4. deve rejeitar senha abaixo do mínimo (8 caracteres)', () => {
    const curta = registerSchema.safeParse({ ...dadosValidos, password: '1234567' }); // 7
    const noLimite = registerSchema.safeParse({ ...dadosValidos, password: '12345678' }); // 8

    expect(curta.success).toBe(false);
    if (!curta.success) {
      const erroSenha = curta.error.issues.find((i) => i.path[0] === 'password');
      expect(erroSenha?.message).toBe('A senha deve ter no mínimo 8 caracteres');
    }
    // Fronteira: exatamente 8 caracteres é aceito.
    expect(noLimite.success).toBe(true);
  });
});

describe('Auth (unitário) — login', () => {
  let service: UserService;

  beforeEach(() => {
    service = new UserService();
  });

  it('5. deve fazer login com credenciais corretas', async () => {
    mockFindByEmail.mockResolvedValue(await usuarioSalvo());

    const resultado = await service.login({
      email: dadosValidos.email,
      password: dadosValidos.password,
    });

    expect(mockFindByEmail).toHaveBeenCalledWith(dadosValidos.email);
    expect(resultado).toHaveProperty('token');
    expect(resultado.user).toMatchObject({
      email: dadosValidos.email,
      name: dadosValidos.name,
      role: dadosValidos.role,
    });
    expect(resultado.user).not.toHaveProperty('password');
  });

  it('6. deve rejeitar login com senha incorreta', async () => {
    mockFindByEmail.mockResolvedValue(await usuarioSalvo());

    await expect(
      service.login({ email: dadosValidos.email, password: 'senhaErrada999' }),
    ).rejects.toMatchObject({ message: 'E-mail ou senha inválidos', statusCode: 401 });
  });

  it('7. deve rejeitar login de usuário inexistente (mesma mensagem genérica)', async () => {
    mockFindByEmail.mockResolvedValue(null);
    const compareSpy = jest.spyOn(bcrypt, 'compare');

    await expect(
      service.login({ email: 'ninguem@nectone.com', password: 'qualquerCoisa1' }),
    ).rejects.toMatchObject({ message: 'E-mail ou senha inválidos', statusCode: 401 });

    // Não chega a comparar senha, e a mensagem não revela se o e-mail existe.
    expect(compareSpy).not.toHaveBeenCalled();
    compareSpy.mockRestore();
  });

  it('8. deve retornar token JWT válido no login', async () => {
    const salvo = await usuarioSalvo();
    mockFindByEmail.mockResolvedValue(salvo);

    const { token } = await service.login({
      email: dadosValidos.email,
      password: dadosValidos.password,
    });

    // Formato JWT: header.payload.assinatura
    expect(token.split('.')).toHaveLength(3);

    // Assinado com HS256 e com expiração.
    const decodificado = jwt.decode(token, { complete: true });
    expect(decodificado?.header.alg).toBe('HS256');

    // Verifica com o segredo da aplicação e carrega id + role do usuário.
    const payload = verifyToken(token) as unknown as { id: string; role: string; exp: number; iat: number };
    expect(payload.id).toBe(salvo.id);
    expect(payload.role).toBe(salvo.role);
    expect(payload.exp - payload.iat).toBe(60 * 60); // JWT_EXPIRES_IN = 1h

    // E o mesmo token também é aceito pelo jsonwebtoken com o segredo de teste.
    expect(() => jwt.verify(token, SEGREDO_TESTE)).not.toThrow();
  });
});

describe('Auth (unitário) — rota protegida (authMiddleware)', () => {
  it('9. deve rejeitar rota protegida sem token', () => {
    // Sem cabeçalho Authorization
    const semHeader = rodarMiddleware();
    expect(semHeader.erro).toBeInstanceOf(AppError);
    expect(semHeader.erro).toMatchObject({ message: 'Token de autenticação ausente', statusCode: 401 });
    expect(semHeader.next).not.toHaveBeenCalled();

    // Cabeçalho presente mas sem o esquema "Bearer"
    const semBearer = rodarMiddleware('Basic dXNlcjpzZW5oYQ==');
    expect(semBearer.erro).toMatchObject({ message: 'Token de autenticação ausente', statusCode: 401 });
    expect(semBearer.next).not.toHaveBeenCalled();

    // Controle: com token válido o middleware libera e preenche req.user
    const ok = rodarMiddleware(`Bearer ${generateToken({ id: 'u-1', role: 'organizador' })}`);
    expect(ok.erro).toBeUndefined();
    expect(ok.next).toHaveBeenCalledTimes(1);
    expect(ok.req.user).toMatchObject({ id: 'u-1', role: 'organizador' });
  });

  it('10. deve rejeitar rota protegida com token inválido', () => {
    const payload = { id: 'u-1', role: 'participante' };

    const tokensInvalidos = {
      malformado: 'isso.nao.e-um-jwt',
      assinadoComOutroSegredo: jwt.sign(payload, 'segredo-de-um-atacante', { algorithm: 'HS256' }),
      expirado: jwt.sign({ ...payload, exp: Math.floor(Date.now() / 1000) - 60 }, SEGREDO_TESTE),
      algoritmoNone: jwt.sign(payload, '', { algorithm: 'none' }),
    };

    for (const [caso, token] of Object.entries(tokensInvalidos)) {
      const { erro, next, req } = rodarMiddleware(`Bearer ${token}`);

      expect({ caso, erro }).toMatchObject({
        caso,
        erro: { message: 'Token de autenticação inválido', statusCode: 401 },
      });
      expect(next).not.toHaveBeenCalled();
      expect(req.user).toBeUndefined();
    }
  });
});
