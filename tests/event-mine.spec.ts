import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { sign } from 'jsonwebtoken';

describe('GET /events/mine — Meus eventos', () => {
  let organizadorId: string;
  let outroUserId: string;
  let authToken: string;

  beforeAll(async () => {
    // Cria dois usuários organizadores
    const organizador = await prisma.user.create({
      data: {
        name: 'Organizador Mine',
        email: `mine-${Date.now()}@email.com`,
        password: 'hashed_password_dummy',
        role: 'organizador',
      },
    });
    organizadorId = organizador.id;

    const outro = await prisma.user.create({
      data: {
        name: 'Outro Organizador',
        email: `outro-${Date.now()}@email.com`,
        password: 'hashed_password_dummy',
        role: 'organizador',
      },
    });
    outroUserId = outro.id;

    // Gera tokens JWT
    const secret = process.env.JWT_SECRET || 'default_secret';
    authToken = sign({ id: organizador.id, role: organizador.role }, secret, {
      expiresIn: '1d',
    });
    

    // Cria 3 eventos do organizador principal
    await prisma.evento.createMany({
      data: [
        {
          titulo: 'Evento Mine 1',
          descricao: 'Descrição do evento 1 com mais de 10 caracteres.',
          categoria: 'Tecnologia',
          dataHora: new Date('2026-12-01T18:00:00.000Z'),
          local: 'Online',
          organizadorId,
        },
        {
          titulo: 'Evento Mine 2',
          descricao: 'Descrição do evento 2 com mais de 10 caracteres.',
          categoria: 'Educação',
          dataHora: new Date('2026-12-02T18:00:00.000Z'),
          local: 'Presencial',
          organizadorId,
        },
        {
          titulo: 'Evento Mine 3',
          descricao: 'Descrição do evento 3 com mais de 10 caracteres.',
          categoria: 'Tecnologia',
          dataHora: new Date('2026-12-03T18:00:00.000Z'),
          local: 'Online',
          organizadorId,
        },
      ],
    });

    // Cria 1 evento do OUTRO organizador
    await prisma.evento.create({
      data: {
        titulo: 'Evento do Outro',
        descricao: 'Evento que não deve aparecer para o organizador principal.',
        categoria: 'Tecnologia',
        dataHora: new Date('2026-12-04T18:00:00.000Z'),
        local: 'Online',
        organizadorId: outroUserId,
      },
    });
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({
      where: { organizadorId: { in: [organizadorId, outroUserId] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [organizadorId, outroUserId] } },
    });
  });

  it('deve retornar apenas os eventos do organizador logado', async () => {
    const res = await request(app)
      .get('/events/mine')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBe(3);
    expect(res.body.data.every((e: any) => e.organizador.id === organizadorId)).toBe(true);
  });

  it('não deve retornar eventos de outros organizadores', async () => {
    const res = await request(app)
      .get('/events/mine')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);

    const titulos = res.body.data.map((e: any) => e.titulo);
    expect(titulos).not.toContain('Evento do Outro');
  });

  it('deve retornar lista vazia se o organizador não tem eventos', async () => {
    // Cria um terceiro usuário sem eventos
    const novato = await prisma.user.create({
      data: {
        name: 'Novato',
        email: `novato-${Date.now()}@email.com`,
        password: 'hashed_password_dummy',
        role: 'organizador',
      },
    });

    const secret = process.env.JWT_SECRET || 'default_secret';
    const novatoToken = sign({ id: novato.id, role: novato.role }, secret, {
      expiresIn: '1d',
    });

    const res = await request(app)
      .get('/events/mine')
      .set('Authorization', `Bearer ${novatoToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.total).toBe(0);

    await prisma.user.deleteMany({ where: { id: novato.id } });
  });

  it('deve retornar 401 se não estiver autenticado', async () => {
    const res = await request(app).get('/events/mine');

    expect(res.status).toBe(401);
  });
});