import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';

describe('Comunidades', () => {
  const sufixo = Date.now();
  let orgId: string, outroOrgId: string, partId: string;
  let orgToken: string, outroOrgToken: string, partToken: string;
  let comunidadeId: string;

  beforeAll(async () => {
    const criar = (nome: string, role: string) => prisma.user.create({
      data: { name: nome, email: `${nome.toLowerCase().replace(/\s/g, '')}-${sufixo}@email.com`, password: 'hashed', role }
    });

    const [org, outro, part] = await Promise.all([
      criar('Org Com', 'organizador'),
      criar('Outro Com', 'organizador'),
      criar('Part Com', 'participante')
    ]);

    orgId = org.id; outroOrgId = outro.id; partId = part.id;
    orgToken = generateToken({ id: org.id, role: org.role });
    outroOrgToken = generateToken({ id: outro.id, role: outro.role });
    partToken = generateToken({ id: part.id, role: part.role });
  });

  afterAll(async () => {
    await prisma.comunidade.deleteMany({ where: { organizadorId: { in: [orgId, outroOrgId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [orgId, outroOrgId, partId] } } });
  });

  describe('CRUD e Permissões', () => {
    it('deve criar uma comunidade', async () => {
      const res = await request(app).post('/communities').set('Authorization', `Bearer ${orgToken}`).send({ nome: 'Devs CE', descricao: 'Comunidade de devs' });
      expect(res.status).toBe(201);
      comunidadeId = res.body.id;
    });

    it('403 se não for dono (update)', async () => {
      const res = await request(app).put(`/communities/${comunidadeId}`).set('Authorization', `Bearer ${outroOrgToken}`).send({ nome: 'Hack' });
      expect(res.status).toBe(403);
    });

    it('404 se não existir (GET)', async () => {
      const res = await request(app).get(`/communities/${randomUUID()}`);
      expect(res.status).toBe(404);
    });

    it('403 se participante tentar criar', async () => {
      const res = await request(app).post('/communities').set('Authorization', `Bearer ${partToken}`).send({ nome: 'Part' });
      expect(res.status).toBe(403);
    });
  });

  describe('Seguidores', () => {
    it('participante segue (201)', async () => {
      const res = await request(app).post(`/communities/${comunidadeId}/follow`).set('Authorization', `Bearer ${partToken}`);
      expect(res.status).toBe(201);
    });

    it('409 se seguir duas vezes', async () => {
      const res = await request(app).post(`/communities/${comunidadeId}/follow`).set('Authorization', `Bearer ${partToken}`);
      expect(res.status).toBe(409);
    });

    it('403 se dono tentar seguir a si mesmo', async () => {
      const res = await request(app).post(`/communities/${comunidadeId}/follow`).set('Authorization', `Bearer ${orgToken}`);
      expect(res.status).toBe(403);
    });

    it('lista seguidores (só dono)', async () => {
      const res = await request(app).get(`/communities/${comunidadeId}/followers`).set('Authorization', `Bearer ${orgToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data[0].id).toBe(partId);
    });

    it('404 ao deixar de seguir sem seguir', async () => {
      const res = await request(app).delete(`/communities/${comunidadeId}/follow`).set('Authorization', `Bearer ${outroOrgToken}`);
      expect(res.status).toBe(404);
    });

    it('deixa de seguir (204)', async () => {
      const res = await request(app).delete(`/communities/${comunidadeId}/follow`).set('Authorization', `Bearer ${partToken}`);
      expect(res.status).toBe(204);
    });

    it('lista minhas comunidades e as que sigo', async () => {
      const resMine = await request(app).get('/communities/mine').set('Authorization', `Bearer ${orgToken}`);
      expect(resMine.status).toBe(200);
      expect(resMine.body.data.length).toBeGreaterThan(0);

      const resFoll = await request(app).get('/users/me/following').set('Authorization', `Bearer ${partToken}`);
      expect(resFoll.status).toBe(200);
    });
  });

  describe('Vínculo Evento ↔ Comunidade', () => {
    it('deve criar evento com comunidade', async () => {
      const res = await request(app).post('/events').set('Authorization', `Bearer ${orgToken}`).send({
        titulo: 'Evento Com', 
        descricao: 'Descricao longa aqui para passar', 
        categoria: 'Tecnologia', 
        dataHora: new Date(Date.now() + 86400000).toISOString(), 
        local: 'Sobral', 
        comunidadeId
      });
      expect(res.status).toBe(201);
      expect(res.body.comunidade.id).toBe(comunidadeId);
    });

    it('403 se vincular a comunidade de outro organizador', async () => {
      const res = await request(app).post('/events').set('Authorization', `Bearer ${outroOrgToken}`).send({
        titulo: 'Evento Errado', 
        descricao: 'Descricao longa aqui para passar', 
        categoria: 'Tecnologia', 
        dataHora: new Date(Date.now() + 86400000).toISOString(), 
        local: 'Sobral', 
        comunidadeId
      });
      expect(res.status).toBe(403);
    });
  });
}); // <-- ESSA É A CHAVE QUE ESTAVA FALTANDO!