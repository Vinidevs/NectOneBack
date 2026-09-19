import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';

const testUser = {
  name: 'Usuário de Teste',
  email: 'teste@email.com',
  password: 'senha12345',
  role: 'organizador',
};

describe('Auth — POST /auth/register', () => {
  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: testUser.email } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: testUser.email } });
  });

  it('deve cadastrar um usuário com sucesso (201)', async () => {
    const res = await request(app).post('/auth/register').send(testUser);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.name).toBe(testUser.name);
    expect(res.body.email).toBe(testUser.email);
    expect(res.body.role).toBe(testUser.role);
    expect(res.body).not.toHaveProperty('password');
  });

  it('deve retornar 409 para e-mail duplicado', async () => {
    const res = await request(app).post('/auth/register').send(testUser);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('E-mail já cadastrado');
  });

  it('deve retornar 422 para dados inválidos (senha curta)', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({
        ...testUser,
        email: 'outro@email.com',
        password: '123',
      });

    expect(res.status).toBe(422);
    expect(res.body.message).toBe('Dados inválidos');
    expect(res.body.issues).toBeDefined();
  });
});

describe('Auth — POST /auth/login', () => {
  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: testUser.email } });
    await request(app).post('/auth/register').send(testUser);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: testUser.email } });
  });

  it('deve fazer login com sucesso (200 + token)', async () => {
    const res = await request(app).post('/auth/login').send({
      email: testUser.email,
      password: testUser.password,
    });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).not.toHaveProperty('password');
  });

  it('deve retornar 401 para senha errada', async () => {
    const res = await request(app).post('/auth/login').send({
      email: testUser.email,
      password: 'senha_errada',
    });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('E-mail ou senha inválidos');
  });

  it('deve retornar 401 para e-mail inexistente (mesma mensagem)', async () => {
    const res = await request(app).post('/auth/login').send({
      email: 'naoexiste@email.com',
      password: 'qualquer_coisa',
    });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('E-mail ou senha inválidos');
  });
});

describe('Auth — GET /auth/me', () => {
  let token: string;

  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: testUser.email } });
    await request(app).post('/auth/register').send(testUser);

    const loginRes = await request(app).post('/auth/login').send({
      email: testUser.email,
      password: testUser.password,
    });

    token = loginRes.body.token;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: testUser.email } });
  });

  it('deve retornar 401 sem token', async () => {
    const res = await request(app).get('/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Token de autenticação ausente');
  });

  it('deve retornar os dados do usuário com token válido (200)', async () => {
    const res = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id');
    expect(res.body.email).toBe(testUser.email);
    expect(res.body).not.toHaveProperty('password');
  });
});