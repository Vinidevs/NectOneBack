import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';

describe('Comunidades', () => {
  const sufixo = Date.now();
  const nomeComunidade = `Devs CE ${sufixo}`;
  let orgId: string, outroOrgId: string, partId: string;
  let orgToken: string, outroOrgToken: string, partToken: string;
  let comunidadeId: string;
  let eventoId: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const eventoPayload = (extra: Record<string, unknown> = {}) => ({
    titulo: 'Evento Com',
    descricao: 'Descricao longa aqui para passar',
    categoria: 'Tecnologia',
    dataHora: new Date(Date.now() + 86400000).toISOString(),
    local: 'Sobral',
    gratuito: true,
    ...extra,
  });

  beforeAll(async () => {
    const criar = (nome: string, role: string) =>
      prisma.user.create({
        data: {
          name: nome,
          email: `${nome.toLowerCase().replace(/\s/g, '')}-${sufixo}@email.com`,
          password: 'hashed',
          role,
        },
      });

    const [org, outro, part] = await Promise.all([
      criar('Org Com', 'organizador'),
      criar('Outro Com', 'organizador'),
      criar('Part Com', 'participante'),
    ]);

    orgId = org.id;
    outroOrgId = outro.id;
    partId = part.id;
    orgToken = generateToken({ id: org.id, role: org.role });
    outroOrgToken = generateToken({ id: outro.id, role: outro.role });
    partToken = generateToken({ id: part.id, role: part.role });
  });

  afterAll(async () => {
    // Eventos e seguidores saem em cascata com os usuários.
    await prisma.comunidade.deleteMany({ where: { organizadorId: { in: [orgId, outroOrgId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [orgId, outroOrgId, partId] } } });
  });

  describe('POST /communities', () => {
    it('cria a comunidade e devolve o organizador sem a senha', async () => {
      const res = await request(app)
        .post('/communities')
        .set(auth(orgToken))
        .send({ nome: nomeComunidade, descricao: 'Comunidade de devs do Ceará' });

      expect(res.status).toBe(201);
      expect(res.body.nome).toBe(nomeComunidade);
      expect(res.body.organizador).toEqual({ id: orgId, name: 'Org Com', email: expect.any(String) });
      expect(res.body.organizador.password).toBeUndefined();
      comunidadeId = res.body.id;
    });

    it('400 com erro por campo quando o payload é inválido', async () => {
      const res = await request(app)
        .post('/communities')
        .set(auth(orgToken))
        .send({ nome: 'ab', descricao: 'curta', imagem: 'nao-e-url' });

      expect(res.status).toBe(400);
      expect(res.body.issues).toEqual(
        expect.objectContaining({
          nome: expect.any(Array),
          descricao: expect.any(Array),
          imagem: expect.any(Array),
        }),
      );
    });

    it('403 se participante tentar criar', async () => {
      const res = await request(app)
        .post('/communities')
        .set(auth(partToken))
        .send({ nome: 'Part', descricao: 'Comunidade de participante' });
      expect(res.status).toBe(403);
    });

    it('401 sem token', async () => {
      const res = await request(app).post('/communities').send({ nome: 'Sem token' });
      expect(res.status).toBe(401);
    });
  });

  describe('PUT /communities/:id', () => {
    it('o dono edita (200)', async () => {
      const res = await request(app)
        .put(`/communities/${comunidadeId}`)
        .set(auth(orgToken))
        .send({ descricao: 'Comunidade de devs de Sobral e região' });

      expect(res.status).toBe(200);
      expect(res.body.descricao).toBe('Comunidade de devs de Sobral e região');
      expect(res.body.nome).toBe(nomeComunidade);
    });

    it('403 se não for dono', async () => {
      const res = await request(app)
        .put(`/communities/${comunidadeId}`)
        .set(auth(outroOrgToken))
        .send({ nome: 'Hack' });
      expect(res.status).toBe(403);
    });

    it('404 se não existir', async () => {
      const res = await request(app)
        .put(`/communities/${randomUUID()}`)
        .set(auth(orgToken))
        .send({ nome: 'Fantasma' });
      expect(res.status).toBe(404);
    });
  });

  describe('Seguidores', () => {
    it('participante segue (201)', async () => {
      const res = await request(app).post(`/communities/${comunidadeId}/follow`).set(auth(partToken));
      expect(res.status).toBe(201);
    });

    it('409 se seguir duas vezes', async () => {
      const res = await request(app).post(`/communities/${comunidadeId}/follow`).set(auth(partToken));
      expect(res.status).toBe(409);
    });

    it('403 se o dono tentar seguir a própria comunidade', async () => {
      const res = await request(app).post(`/communities/${comunidadeId}/follow`).set(auth(orgToken));
      expect(res.status).toBe(403);
    });

    it('404 ao seguir comunidade inexistente', async () => {
      const res = await request(app).post(`/communities/${randomUUID()}/follow`).set(auth(partToken));
      expect(res.status).toBe(404);
    });

    it('o dono lista os seguidores com paginação', async () => {
      const res = await request(app).get(`/communities/${comunidadeId}/followers`).set(auth(orgToken));

      expect(res.status).toBe(200);
      expect(res.body).toEqual(expect.objectContaining({ total: 1, page: 1, totalPages: 1 }));
      expect(res.body.data[0]).toEqual({ id: partId, name: 'Part Com', email: expect.any(String) });
    });

    it('403 se outra pessoa tentar ver os seguidores', async () => {
      const res = await request(app).get(`/communities/${comunidadeId}/followers`).set(auth(partToken));
      expect(res.status).toBe(403);
    });

    it('GET /users/me/following traz a comunidade seguida', async () => {
      const res = await request(app).get('/users/me/following').set(auth(partToken));

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0]).toEqual(
        expect.objectContaining({ id: comunidadeId, seguidores: 1, isFollowing: true }),
      );
    });

    it('GET /communities/mine traz as comunidades do organizador', async () => {
      const res = await request(app).get('/communities/mine').set(auth(orgToken));

      expect(res.status).toBe(200);
      expect(res.body.data.map((c: { id: string }) => c.id)).toEqual([comunidadeId]);
      expect(res.body.data[0].seguidores).toBe(1);
    });
  });

  describe('GET /communities (listagem)', () => {
    it('busca por nome, com total de seguidores e isFollowing para quem segue', async () => {
      const res = await request(app)
        .get('/communities')
        .query({ search: `devs ce ${sufixo}` })
        .set(auth(partToken));

      expect(res.status).toBe(200);
      expect(res.body).toEqual(expect.objectContaining({ total: 1, page: 1, pageSize: 10, totalPages: 1 }));
      expect(res.body.data[0]).toEqual(
        expect.objectContaining({ id: comunidadeId, seguidores: 1, isFollowing: true }),
      );
      expect(res.body.data[0]._count).toBeUndefined();
    });

    it('sem token é pública e isFollowing vem false', async () => {
      const res = await request(app).get('/communities').query({ search: String(sufixo) });

      expect(res.status).toBe(200);
      expect(res.body.data[0]).toEqual(expect.objectContaining({ id: comunidadeId, isFollowing: false }));
    });

    it('respeita pageSize', async () => {
      const res = await request(app).get('/communities').query({ pageSize: 1 });

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeLessThanOrEqual(1);
      expect(res.body.pageSize).toBe(1);
    });
  });

  describe('Vínculo Evento ↔ Comunidade', () => {
    it('cria evento vinculado à comunidade', async () => {
      const res = await request(app).post('/events').set(auth(orgToken)).send(eventoPayload({ comunidadeId }));

      expect(res.status).toBe(201);
      expect(res.body.comunidade).toEqual({ id: comunidadeId, nome: nomeComunidade });
      eventoId = res.body.id;
    });

    it('403 se vincular a comunidade de outro organizador', async () => {
      const res = await request(app)
        .post('/events')
        .set(auth(outroOrgToken))
        .send(eventoPayload({ titulo: 'Evento Errado', comunidadeId }));
      expect(res.status).toBe(403);
    });

    it('400 no campo comunidadeId se a comunidade não existe', async () => {
      const res = await request(app)
        .post('/events')
        .set(auth(orgToken))
        .send(eventoPayload({ comunidadeId: randomUUID() }));

      expect(res.status).toBe(400);
      expect(res.body.issues.comunidadeId).toBeDefined();
    });

    it('GET /events/:id inclui a comunidade', async () => {
      const res = await request(app).get(`/events/${eventoId}`);

      expect(res.status).toBe(200);
      expect(res.body.comunidade).toEqual({ id: comunidadeId, nome: nomeComunidade });
    });

    it('o detalhe da comunidade traz os próximos eventos, seguidores e isFollowing', async () => {
      const res = await request(app).get(`/communities/${comunidadeId}`).set(auth(partToken));

      expect(res.status).toBe(200);
      expect(res.body).toEqual(expect.objectContaining({ id: comunidadeId, seguidores: 1, isFollowing: true }));
      expect(res.body.organizador).toEqual({ id: orgId, name: 'Org Com', email: expect.any(String) });
      expect(res.body.eventos.map((e: { id: string }) => e.id)).toEqual([eventoId]);
      expect(res.body.eventos[0].organizador.id).toBe(orgId);
    });

    it('404 no detalhe de comunidade inexistente', async () => {
      const res = await request(app).get(`/communities/${randomUUID()}`);
      expect(res.status).toBe(404);
    });

    it('PUT /events/:id com comunidadeId null desvincula, e o evento pode voltar', async () => {
      const desvincula = await request(app)
        .put(`/events/${eventoId}`)
        .set(auth(orgToken))
        .send({ comunidadeId: null });
      expect(desvincula.status).toBe(200);
      expect(desvincula.body.comunidade).toBeNull();

      const revincula = await request(app)
        .put(`/events/${eventoId}`)
        .set(auth(orgToken))
        .send({ comunidadeId });
      expect(revincula.status).toBe(200);
      expect(revincula.body.comunidade.id).toBe(comunidadeId);
    });
  });

  describe('Deixar de seguir e excluir', () => {
    it('404 ao deixar de seguir sem seguir', async () => {
      const res = await request(app).delete(`/communities/${comunidadeId}/follow`).set(auth(outroOrgToken));
      expect(res.status).toBe(404);
    });

    it('deixa de seguir (204) e isFollowing volta a false', async () => {
      const res = await request(app).delete(`/communities/${comunidadeId}/follow`).set(auth(partToken));
      expect(res.status).toBe(204);

      const detalhe = await request(app).get(`/communities/${comunidadeId}`).set(auth(partToken));
      expect(detalhe.body).toEqual(expect.objectContaining({ seguidores: 0, isFollowing: false }));
    });

    it('403 se não for dono (DELETE)', async () => {
      const res = await request(app).delete(`/communities/${comunidadeId}`).set(auth(outroOrgToken));
      expect(res.status).toBe(403);
    });

    it('o dono exclui (204): seguidores saem junto e o evento só é desvinculado', async () => {
      await request(app).post(`/communities/${comunidadeId}/follow`).set(auth(partToken)).expect(201);

      const res = await request(app).delete(`/communities/${comunidadeId}`).set(auth(orgToken));
      expect(res.status).toBe(204);

      const evento = await prisma.evento.findUnique({ where: { id: eventoId } });
      expect(evento).not.toBeNull();
      expect(evento?.comunidadeId).toBeNull();

      const seguidores = await prisma.comunidadeSeguidor.count({ where: { comunidadeId } });
      expect(seguidores).toBe(0);
    });

    it('404 ao excluir comunidade inexistente', async () => {
      const res = await request(app).delete(`/communities/${comunidadeId}`).set(auth(orgToken));
      expect(res.status).toBe(404);
    });
  });
});
