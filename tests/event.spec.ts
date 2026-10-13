import request from 'supertest';
import { app } from '../src/app';
import { PrismaClient } from '@prisma/client';
import { sign } from 'jsonwebtoken';

const prisma = new PrismaClient();

describe('Event Creation and Listing E2E', () => {
  let authToken: string;
  let userId: string;
  let participanteToken: string;
  let participanteId: string;

  beforeAll(async () => {
    const secret = process.env.JWT_SECRET || 'default_secret';

    const user = await prisma.user.create({
      data: {
        name: 'Organizador Teste',
        email: `test-${Date.now()}@email.com`,
        password: 'hashed_password_dummy',
        role: 'organizador',
      },
    });
    userId = user.id;

    authToken = sign({ id: user.id, role: user.role }, secret, {
      subject: user.id,
      expiresIn: '1d',
    });

    const participante = await prisma.user.create({
      data: {
        name: 'Participante Teste',
        email: `participante-${Date.now()}@email.com`,
        password: 'hashed_password_dummy',
        role: 'participante',
      },
    });
    participanteId = participante.id;

    participanteToken = sign({ id: participante.id, role: participante.role }, secret, {
      subject: participante.id,
      expiresIn: '1d',
    });
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId: { in: [userId, participanteId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userId, participanteId] } } });
    await prisma.$disconnect();
  });

  it('deve criar um evento com sucesso quando os dados são válidos e o utilizador está autenticado', async () => {
    const response = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        titulo: 'Workshop de Node.js',
        descricao: 'Aprende a criar APIs robustas com Node.js e TypeScript.',
        categoria: 'Tecnologia',
        dataHora: '2026-10-15T18:00:00.000Z',
        local: 'Online',
        capacidade: 50,
      });

    expect(response.status).toBe(201);
    expect(response.body).toHaveProperty('id');
    expect(response.body.titulo).toBe('Workshop de Node.js');
  });

  it('deve retornar erro 403 se o utilizador autenticado não for organizador', async () => {
    const response = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${participanteToken}`)
      .send({
        titulo: 'Workshop de um participante',
        descricao: 'Participante não pode criar evento.',
        categoria: 'Geral',
        dataHora: '2026-10-15T18:00:00.000Z',
        local: 'Sobral',
      });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('Somente organizadores podem realizar esta ação');
  });

  it('deve retornar erro 401 se o utilizador não estiver autenticado', async () => {
    const response = await request(app)
      .post('/events')
      .send({
        titulo: 'Workshop sem Auth',
        descricao: 'Não deve passar.',
        categoria: 'Geral',
        dataHora: '2026-10-15T18:00:00.000Z',
        local: 'Sobral',
      });

    expect(response.status).toBe(401);
  });

  it('deve retornar erro 400 se os dados do Zod forem inválidos', async () => {
    const response = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        titulo: 'AB', // Inválido (< 3 caracteres)
        descricao: 'Curta',
      });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('message');
    expect(response.body.message).toBe('Erro de validação');
  });

  it('deve listar eventos com paginação e filtros com sucesso', async () => {
    // Criar um evento extra especificamente para testar a busca textual
    await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        titulo: 'Festival de Tecnologia',
        descricao: 'Evento incrível sobre inovação e código.',
        categoria: 'Tecnologia',
        dataHora: '2026-11-20T14:00:00.000Z',
        local: 'Sobral',
        capacidade: 100,
      });

    // Testar listagem geral com paginação
    const response = await request(app).get('/events?page=1&pageSize=10');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('data');
    expect(response.body).toHaveProperty('total');
    expect(response.body.page).toBe(1);
    expect(response.body.pageSize).toBe(10);
    expect(response.body.data.length).toBeGreaterThan(0);

    // Testar filtro por título
    const filteredResponse = await request(app).get('/events?titulo=Festival');
    expect(filteredResponse.status).toBe(200);
    expect(filteredResponse.body.data[0].titulo).toContain('Festival');
  });
});