import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { sign } from 'jsonwebtoken';

describe('DELETE /events/:id — Exclusão de evento', () => {
  let donoId: string;
  let naoDonoId: string;
  let donoToken: string;
  let naoDonoToken: string;

  beforeAll(async () => {
    const dono = await prisma.user.create({
      data: {
        name: 'Dono Delete',
        email: `dono-del-${Date.now()}@email.com`,
        password: 'hashed',
        role: 'organizador',
      },
    });
    donoId = dono.id;

    const naoDono = await prisma.user.create({
      data: {
        name: 'Não Dono Delete',
        email: `naodono-del-${Date.now()}@email.com`,
        password: 'hashed',
        role: 'organizador',
      },
    });
    naoDonoId = naoDono.id;

    const secret = process.env.JWT_SECRET || 'default_secret';
    donoToken = sign({ id: dono.id, role: dono.role }, secret, { expiresIn: '1d' });
    naoDonoToken = sign({ id: naoDono.id, role: naoDono.role }, secret, { expiresIn: '1d' });
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId: donoId } });
    await prisma.user.deleteMany({ where: { id: { in: [donoId, naoDonoId] } } });
  });

  it('deve deletar o evento quando o usuário é o dono (204)', async () => {
    const event = await prisma.evento.create({
      data: {
        titulo: 'Evento para Deletar',
        descricao: 'Este evento será deletado com sucesso.',
        categoria: 'Tecnologia',
        dataHora: new Date('2026-12-01T18:00:00.000Z'),
        local: 'Online',
        organizadorId: donoId,
      },
    });

    const res = await request(app)
      .delete(`/events/${event.id}`)
      .set('Authorization', `Bearer ${donoToken}`);

    expect(res.status).toBe(204);

    // Confirma que foi deletado
    const deleted = await prisma.evento.findUnique({ where: { id: event.id } });
    expect(deleted).toBeNull();
  });

  it('deve retornar 403 quando o usuário NÃO é o dono', async () => {
    const event = await prisma.evento.create({
      data: {
        titulo: 'Evento Protegido',
        descricao: 'Este evento não deve ser deletado por outro.',
        categoria: 'Tecnologia',
        dataHora: new Date('2026-12-01T18:00:00.000Z'),
        local: 'Online',
        organizadorId: donoId,
      },
    });

    const res = await request(app)
      .delete(`/events/${event.id}`)
      .set('Authorization', `Bearer ${naoDonoToken}`);

    expect(res.status).toBe(403);

    // Confirma que NÃO foi deletado
    const stillExists = await prisma.evento.findUnique({ where: { id: event.id } });
    expect(stillExists).not.toBeNull();
  });

  it('deve retornar 404 quando o evento não existir', async () => {
    const res = await request(app)
      .delete('/events/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${donoToken}`);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Evento não encontrado');
  });

  it('deve retornar 401 quando não estiver autenticado', async () => {
    const res = await request(app).delete(
      '/events/00000000-0000-0000-0000-000000000000',
    );

    expect(res.status).toBe(401);
  });
});