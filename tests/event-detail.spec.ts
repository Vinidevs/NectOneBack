import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';

describe('GET /events/:id — Detalhe do evento', () => {
  let userId: string;
  let eventId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        name: 'Organizador Detalhe',
        email: `detail-${Date.now()}@email.com`,
        password: 'hashed_password_dummy',
        role: 'organizador',
      },
    });
    userId = user.id;

    const event = await prisma.evento.create({
      data: {
        titulo: 'Evento Detalhe',
        descricao: 'Descrição do evento detalhado com mais de 10 caracteres.',
        categoria: 'Tecnologia',
        dataHora: new Date('2026-12-01T18:00:00.000Z'),
        local: 'Online',
        capacidade: 100,
        organizadorId: userId,
      },
    });
    eventId = event.id;
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId: userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it('deve retornar o detalhe completo do evento (200)', async () => {
    const res = await request(app).get(`/events/${eventId}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(eventId);
    expect(res.body.titulo).toBe('Evento Detalhe');
    expect(res.body).toHaveProperty('organizador');
    expect(res.body.organizador).toHaveProperty('id', userId);
    expect(res.body.organizador).not.toHaveProperty('password');
  });

  it('deve incrementar o contador de visualizações a cada acesso', async () => {
    const before = await prisma.evento.findUnique({ where: { id: eventId } });
    const viewsBefore = before?.contadorVisualizacoes ?? 0;

    await request(app).get(`/events/${eventId}`);

    const after = await prisma.evento.findUnique({ where: { id: eventId } });
    const viewsAfter = after?.contadorVisualizacoes ?? 0;

    expect(viewsAfter).toBe(viewsBefore + 1);
  });

  it('deve incrementar novamente em um segundo acesso', async () => {
    const before = await prisma.evento.findUnique({ where: { id: eventId } });
    const viewsBefore = before?.contadorVisualizacoes ?? 0;

    await request(app).get(`/events/${eventId}`);
    await request(app).get(`/events/${eventId}`);

    const after = await prisma.evento.findUnique({ where: { id: eventId } });
    expect(after?.contadorVisualizacoes).toBe(viewsBefore + 2);
  });

  it('não conta visualização quando quem abre é o próprio organizador', async () => {
    const token = generateToken({ id: userId, role: 'organizador' });
    const before = await prisma.evento.findUnique({ where: { id: eventId } });

    const res = await request(app).get(`/events/${eventId}`).set('Authorization', `Bearer ${token}`);

    const after = await prisma.evento.findUnique({ where: { id: eventId } });
    expect(res.status).toBe(200);
    expect(after?.contadorVisualizacoes).toBe(before?.contadorVisualizacoes);
  });

  it('deve retornar 404 quando o evento não existir', async () => {
    const res = await request(app).get('/events/00000000-0000-0000-0000-000000000000');

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Evento não encontrado');
  });
});