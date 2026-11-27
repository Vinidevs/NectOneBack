import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';
import * as mailerConfig from '../src/config/mailer';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';

jest.spyOn(mailerConfig, 'sendMail').mockResolvedValue({ accepted: ['mock'] } as never);

const DIA = 24 * 60 * 60 * 1000;

/** Os avisos saem sem await depois da resposta; espera até aparecerem. */
async function esperarNotificacao(usuarioId: string, tipo: string) {
  for (let i = 0; i < 50; i++) {
    const n = await prisma.notificacao.findFirst({ where: { usuarioId, tipo }, orderBy: { createdAt: 'desc' } });
    if (n) return n;
    await new Promise((r) => setTimeout(r, 30));
  }
  return null;
}

describe('Notificações', () => {
  const sufixo = Date.now();
  let organizadorId: string;
  let participanteId: string;
  let seguidorId: string;
  let tokenOrganizador: string;
  let tokenParticipante: string;
  let tokenSeguidor: string;
  let comunidadeId: string;

  beforeAll(async () => {
    const criar = (nome: string, role: string) =>
      prisma.user.create({
        data: { name: nome, email: `notif-${nome.replace(/\s/g, '')}-${sufixo}@email.com`, password: 'hashed', role },
      });
    const [org, participante, seguidor] = await Promise.all([
      criar('Org Notif', 'organizador'),
      criar('Participante Notif', 'participante'),
      criar('Seguidor Notif', 'participante'),
    ]);
    organizadorId = org.id;
    participanteId = participante.id;
    seguidorId = seguidor.id;
    tokenOrganizador = generateToken({ id: org.id, role: org.role });
    tokenParticipante = generateToken({ id: participante.id, role: participante.role });
    tokenSeguidor = generateToken({ id: seguidor.id, role: seguidor.role });

    const comunidade = await prisma.comunidade.create({
      data: { nome: 'Comunidade Notif', descricao: 'Comunidade da suíte de notificações.', organizadorId },
    });
    comunidadeId = comunidade.id;
    await prisma.comunidadeSeguidor.create({ data: { comunidadeId, usuarioId: seguidorId } });
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.comunidade.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({ where: { id: { in: [organizadorId, participanteId, seguidorId] } } });
  });

  const payloadEvento = (titulo: string, extra: object = {}) => ({
    titulo,
    descricao: 'Evento criado pela suíte de notificações.',
    categoria: 'Tecnologia',
    dataHora: new Date(Date.now() + 10 * DIA).toISOString(),
    local: 'Sobral, CE',
    gratuito: true,
    ...extra,
  });

  it('inscrição gera a notificação "Inscrição confirmada"', async () => {
    const evento = await prisma.evento.create({
      data: { ...payloadEvento('Evento Inscricao Notif'), dataHora: new Date(Date.now() + 10 * DIA), organizadorId },
    });
    await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);

    const n = await esperarNotificacao(participanteId, 'inscricao');
    expect(n).toMatchObject({ titulo: 'Inscrição confirmada', link: '/pages/minhas-inscricoes', lidaEm: null });
  });

  it('publicar evento na comunidade avisa os seguidores', async () => {
    const res = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send(payloadEvento('Evento Comunidade Notif', { comunidadeId }));
    expect(res.status).toBe(201);

    const n = await esperarNotificacao(seguidorId, 'novo_evento_comunidade');
    expect(n?.titulo).toBe('Novo evento em Comunidade Notif');
    expect(n?.link).toBe(`/pages/eventos/${res.body.id}`);
  });

  it('rascunho não avisa ninguém; publicar depois avisa', async () => {
    await prisma.notificacao.deleteMany({ where: { usuarioId: seguidorId } });

    const criado = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send(payloadEvento('Rascunho Comunidade Notif', { comunidadeId, status: 'draft' }));
    await new Promise((r) => setTimeout(r, 200));
    expect(await prisma.notificacao.count({ where: { usuarioId: seguidorId } })).toBe(0);

    await request(app)
      .put(`/events/${criado.body.id}`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ status: 'published' });
    expect(await esperarNotificacao(seguidorId, 'novo_evento_comunidade')).not.toBeNull();
  });

  it('mudar data ou local avisa os inscritos; mudar só a descrição não', async () => {
    const evento = await prisma.evento.create({
      data: { ...payloadEvento('Evento Muda Notif'), dataHora: new Date(Date.now() + 10 * DIA), organizadorId },
    });
    await prisma.inscricao.create({ data: { eventoId: evento.id, usuarioId: participanteId, codigoCheckin: gerarCodigoCheckin() } });
    await prisma.notificacao.deleteMany({ where: { usuarioId: participanteId } });

    await request(app)
      .put(`/events/${evento.id}`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ descricao: 'Só a descrição mudou, ninguém precisa saber.' });
    await new Promise((r) => setTimeout(r, 200));
    expect(await prisma.notificacao.count({ where: { usuarioId: participanteId } })).toBe(0);

    await request(app)
      .put(`/events/${evento.id}`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ local: 'Fortaleza, CE' });
    const n = await esperarNotificacao(participanteId, 'evento_alterado');
    expect(n?.mensagem).toContain('Fortaleza, CE');
  });

  it('excluir evento futuro avisa os inscritos do cancelamento', async () => {
    const evento = await prisma.evento.create({
      data: { ...payloadEvento('Evento Cancelado Notif'), dataHora: new Date(Date.now() + 10 * DIA), organizadorId },
    });
    await prisma.inscricao.create({ data: { eventoId: evento.id, usuarioId: participanteId, codigoCheckin: gerarCodigoCheckin() } });

    const res = await request(app).delete(`/events/${evento.id}`).set('Authorization', `Bearer ${tokenOrganizador}`);
    expect(res.status).toBe(204);

    const n = await esperarNotificacao(participanteId, 'evento_cancelado');
    expect(n?.mensagem).toContain('Evento Cancelado Notif');
  });

  describe('API da central', () => {
    beforeAll(async () => {
      await prisma.notificacao.deleteMany({ where: { usuarioId: participanteId } });
      for (let i = 1; i <= 3; i++) {
        await prisma.notificacao.create({
          // createdAt explícito: criadas no mesmo milissegundo, a ordem empatava.
          data: { usuarioId: participanteId, tipo: 'teste', titulo: `Aviso ${i}`, mensagem: `Mensagem ${i}`, createdAt: new Date(Date.now() - (4 - i) * 1000) },
        });
      }
    });

    it('lista as do usuário logado, mais recentes primeiro, com o total de não lidas', async () => {
      const res = await request(app).get('/users/me/notifications').set('Authorization', `Bearer ${tokenParticipante}`);
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(3);
      expect(res.body.naoLidas).toBe(3);
      expect(res.body.data[0].titulo).toBe('Aviso 3');

      const contagem = await request(app)
        .get('/users/me/notifications/unread-count')
        .set('Authorization', `Bearer ${tokenParticipante}`);
      expect(contagem.body).toEqual({ naoLidas: 3 });
    });

    it('marca uma como lida e filtra só as não lidas', async () => {
      const lista = await request(app).get('/users/me/notifications').set('Authorization', `Bearer ${tokenParticipante}`);
      const id = lista.body.data[0].id;

      const lida = await request(app)
        .patch(`/users/me/notifications/${id}/read`)
        .set('Authorization', `Bearer ${tokenParticipante}`);
      expect(lida.status).toBe(200);
      expect(lida.body.lidaEm).toBeTruthy();

      const naoLidas = await request(app)
        .get('/users/me/notifications?naoLidas=true')
        .set('Authorization', `Bearer ${tokenParticipante}`);
      expect(naoLidas.body.total).toBe(2);
      expect(naoLidas.body.naoLidas).toBe(2);
    });

    it('não deixa ler nem apagar notificação de outra pessoa (404)', async () => {
      const lista = await request(app).get('/users/me/notifications').set('Authorization', `Bearer ${tokenParticipante}`);
      const id = lista.body.data[0].id;

      const ler = await request(app).patch(`/users/me/notifications/${id}/read`).set('Authorization', `Bearer ${tokenSeguidor}`);
      expect(ler.status).toBe(404);
      const apagar = await request(app).delete(`/users/me/notifications/${id}`).set('Authorization', `Bearer ${tokenSeguidor}`);
      expect(apagar.status).toBe(404);
    });

    it('marca todas como lidas e apaga uma', async () => {
      const todas = await request(app)
        .patch('/users/me/notifications/read-all')
        .set('Authorization', `Bearer ${tokenParticipante}`);
      expect(todas.body).toEqual({ atualizadas: 2 });

      const lista = await request(app).get('/users/me/notifications').set('Authorization', `Bearer ${tokenParticipante}`);
      expect(lista.body.naoLidas).toBe(0);

      const apagar = await request(app)
        .delete(`/users/me/notifications/${lista.body.data[0].id}`)
        .set('Authorization', `Bearer ${tokenParticipante}`);
      expect(apagar.status).toBe(204);
    });

    it('exige login e id válido', async () => {
      expect((await request(app).get('/users/me/notifications')).status).toBe(401);
      const invalido = await request(app)
        .patch('/users/me/notifications/nao-e-uuid/read')
        .set('Authorization', `Bearer ${tokenParticipante}`);
      expect(invalido.status).toBe(400);
    });
  });
});
