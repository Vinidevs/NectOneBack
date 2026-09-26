import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { sign } from 'jsonwebtoken';

describe('PUT /events/:id — Edição de evento', () => {
  let donoId: string;
  let naoDonoId: string;
  let donoToken: string;
  let naoDonoToken: string;
  let eventId: string;

  beforeAll(async () => {
    const dono = await prisma.user.create({
      data: {
        name: 'Dono do Evento',
        email: `dono-${Date.now()}@email.com`,
        password: 'hashed',
        role: 'organizador',
      },
    });
    donoId = dono.id;

    const naoDono = await prisma.user.create({
      data: {
        name: 'Não Dono',
        email: `naodono-${Date.now()}@email.com`,
        password: 'hashed',
        role: 'organizador',
      },
    });
    naoDonoId = naoDono.id;

    const secret = process.env.JWT_SECRET || 'default_secret';
    donoToken = sign({ id: dono.id, role: dono.role }, secret, { expiresIn: '1d' });
    naoDonoToken = sign({ id: naoDono.id, role: naoDono.role }, secret, { expiresIn: '1d' });

    const event = await prisma.evento.create({
      data: {
        titulo: 'Evento Original',
        descricao: 'Descrição original do evento com mais de 10 caracteres.',
        categoria: 'Tecnologia',
        dataHora: new Date('2026-12-01T18:00:00.000Z'),
        local: 'Online',
        organizadorId: donoId,
      },
    });
    eventId = event.id;
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId: donoId } });
    await prisma.user.deleteMany({ where: { id: { in: [donoId, naoDonoId] } } });
  });

  it('deve atualizar o evento quando o usuário é o dono (200)', async () => {
    const res = await request(app)
      .put(`/events/${eventId}`)
      .set('Authorization', `Bearer ${donoToken}`)
      .send({ titulo: 'Evento Atualizado' });

    expect(res.status).toBe(200);
    expect(res.body.titulo).toBe('Evento Atualizado');
  });

  it('deve retornar 403 quando o usuário NÃO é o dono', async () => {
    const res = await request(app)
      .put(`/events/${eventId}`)
      .set('Authorization', `Bearer ${naoDonoToken}`)
      .send({ titulo: 'Tentativa de Hack' });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Sem permissão para modificar este evento');
  });

  it('deve retornar 404 quando o evento não existir', async () => {
    const res = await request(app)
      .put('/events/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${donoToken}`)
      .send({ titulo: 'Evento Inexistente' });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Evento não encontrado');
  });

  it('deve retornar 401 quando não estiver autenticado', async () => {
    const res = await request(app)
      .put(`/events/${eventId}`)
      .send({ titulo: 'Sem Token' });

    expect(res.status).toBe(401);
  });

  it('deve retornar 400 quando os dados forem inválidos', async () => {
    const res = await request(app)
      .put(`/events/${eventId}`)
      .set('Authorization', `Bearer ${donoToken}`)
      .send({ titulo: 'AB' }); // < 3 caracteres

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Erro de validação');
  });
});