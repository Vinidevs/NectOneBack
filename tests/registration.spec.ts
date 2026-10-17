import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { sign } from 'jsonwebtoken';
import * as mailerConfig from '../src/config/mailer';
import { jest, describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';

jest.spyOn(mailerConfig, 'sendMail').mockResolvedValue({
  accepted: ['mocked@email.com'],
  rejected: [],
  response: '250 OK',
} as any);

describe('Sistema de Inscrições', () => {
  let organizadorId: string, participanteId: string, participanteToken: string;
  let outroParticipanteId: string, outroParticipanteToken: string;
  let eventoPublicadoId: string, eventoRascunhoId: string, eventoCapacidadeId: string;

  beforeAll(async () => {
    const secret = process.env.JWT_SECRET || 'default_secret';

    const org = await prisma.user.create({ data: { name: 'Organizador', email: `org-${Date.now()}@email.com`, password: 'x', role: 'organizador' } });
    organizadorId = org.id;

    const part = await prisma.user.create({ data: { name: 'Participante', email: `part-${Date.now()}@email.com`, password: 'x', role: 'participante' } });
    participanteId = part.id;
    participanteToken = sign({ id: part.id, role: part.role }, secret, { expiresIn: '1d' });

    const outro = await prisma.user.create({ data: { name: 'Outro', email: `outro-${Date.now()}@email.com`, password: 'x', role: 'participante' } });
    outroParticipanteId = outro.id;
    outroParticipanteToken = sign({ id: outro.id, role: outro.role }, secret, { expiresIn: '1d' });

    const evPub = await prisma.evento.create({ data: { titulo: 'Pub', descricao: 'Desc', categoria: 'T', dataHora: new Date(), local: 'L', status: 'published', organizadorId } });
    eventoPublicadoId = evPub.id;

    const evRas = await prisma.evento.create({ data: { titulo: 'Ras', descricao: 'Desc', categoria: 'T', dataHora: new Date(), local: 'L', status: 'draft', organizadorId } });
    eventoRascunhoId = evRas.id;

    const evCap = await prisma.evento.create({ data: { titulo: 'Cap', descricao: 'Desc', categoria: 'T', dataHora: new Date(), local: 'L', status: 'published', capacidade: 1, organizadorId } });
    eventoCapacidadeId = evCap.id;
  });

  afterAll(async () => {
    await prisma.inscricao.deleteMany({ where: { usuarioId: { in: [participanteId, outroParticipanteId] } } });
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({ where: { id: { in: [organizadorId, participanteId, outroParticipanteId] } } });
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    await prisma.inscricao.deleteMany({ where: { usuarioId: { in: [participanteId, outroParticipanteId] } } });
  });

  describe('POST /events/:id/register', () => {
    it('deve inscrever com sucesso (201)', async () => {
      const res = await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      expect(res.status).toBe(201);
      expect(res.body.inscricao).toHaveProperty('id');
      expect(res.body.inscricao.status).toBe('confirmada');
      // O envio de e-mail é background, não validamos aqui para evitar race condition
    });

    it('deve barrar duplicidade (409)', async () => {
      await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      const res = await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      expect(res.status).toBe(409);
    });

    it('deve barrar evento lotado (409)', async () => {
      await request(app).post(`/events/${eventoCapacidadeId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      const res = await request(app).post(`/events/${eventoCapacidadeId}/register`).set('Authorization', `Bearer ${outroParticipanteToken}`);
      expect(res.status).toBe(409);
    });

    it('deve barrar inscrição em rascunho', async () => {
      const res = await request(app).post(`/events/${eventoRascunhoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      expect(res.status).toBe(400);
    });

    it('deve barrar organizador de se inscrever no próprio evento (403)', async () => {
      const orgToken = sign({ id: organizadorId, role: 'organizador' }, process.env.JWT_SECRET || 'default_secret', { expiresIn: '1d' });
      const res = await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${orgToken}`);
      expect(res.status).toBe(403);
    });

    it('deve permitir reativar após cancelar', async () => {
      const first = await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      await prisma.inscricao.update({ where: { id: first.body.inscricao.id }, data: { status: 'cancelada' } });
      const second = await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      expect(second.status).toBe(201);
    });
  });

  describe('DELETE /events/:id/register', () => {
    it('deve cancelar inscrição (204)', async () => {
      await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      const res = await request(app).delete(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      expect(res.status).toBe(204);
    });

    it('deve retornar 404 ao cancelar inscrição inexistente', async () => {
      const res = await request(app).delete(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${outroParticipanteToken}`);
      expect(res.status).toBe(404);
    });
  });

  describe('GET /events/:id/participants', () => {
    it('deve listar participantes para o organizador (200)', async () => {
      const orgToken = sign({ id: organizadorId, role: 'organizador' }, process.env.JWT_SECRET || 'default_secret', { expiresIn: '1d' });
      await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      const res = await request(app).get(`/events/${eventoPublicadoId}/participants`).set('Authorization', `Bearer ${orgToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].usuario.email).toBeDefined();
      expect(res.body.data[0].usuario.password).toBeUndefined();
    });

    it('deve barrar não-dono (403)', async () => {
      const res = await request(app).get(`/events/${eventoPublicadoId}/participants`).set('Authorization', `Bearer ${participanteToken}`);
      expect(res.status).toBe(403);
    });
  });

  describe('GET /users/me/registrations', () => {
    it('deve listar minhas inscrições (200)', async () => {
      await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      const res = await request(app).get('/users/me/registrations').set('Authorization', `Bearer ${participanteToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].evento).toBeDefined();
    });

    it('deve filtrar por status cancelada', async () => {
      const first = await request(app).post(`/events/${eventoPublicadoId}/register`).set('Authorization', `Bearer ${participanteToken}`);
      await prisma.inscricao.update({ where: { id: first.body.inscricao.id }, data: { status: 'cancelada' } });
      
      const res = await request(app).get('/users/me/registrations?status=cancelada').set('Authorization', `Bearer ${participanteToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].status).toBe('cancelada');
    });
  });
});