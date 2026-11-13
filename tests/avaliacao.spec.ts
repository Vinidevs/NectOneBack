import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';

const DIA = 24 * 60 * 60 * 1000;

describe('Avaliações pós-evento', () => {
  const sufixo = Date.now();
  let organizadorId: string;
  let tokenOrganizador: string;
  const participantes: { id: string; token: string }[] = [];
  let naoInscritoId: string;
  let tokenNaoInscrito: string;
  let eventoPassadoId: string;
  let eventoFuturoId: string;

  beforeAll(async () => {
    const criar = (nome: string, role: string) =>
      prisma.user.create({
        data: { name: nome, email: `avaliacao-${nome.replace(/\s/g, '')}-${sufixo}@email.com`, password: 'hashed', role },
      });

    const org = await criar('Org Avaliacao', 'organizador');
    organizadorId = org.id;
    tokenOrganizador = generateToken({ id: org.id, role: org.role });

    for (const nome of ['Ana Avaliadora', 'Bruno Avaliador', 'Carla Avaliadora']) {
      const u = await criar(nome, 'participante');
      participantes.push({ id: u.id, token: generateToken({ id: u.id, role: u.role }) });
    }
    const naoInscrito = await criar('Sem Inscricao', 'participante');
    naoInscritoId = naoInscrito.id;
    tokenNaoInscrito = generateToken({ id: naoInscrito.id, role: naoInscrito.role });

    const base = { descricao: 'Evento da suíte de avaliações.', categoria: 'Cultura', local: 'Sobral, CE', organizadorId };
    eventoPassadoId = (
      await prisma.evento.create({ data: { ...base, titulo: 'Evento Passado Avaliado', dataHora: new Date(Date.now() - 2 * DIA) } })
    ).id;
    eventoFuturoId = (
      await prisma.evento.create({ data: { ...base, titulo: 'Evento Futuro Avaliado', dataHora: new Date(Date.now() + 2 * DIA) } })
    ).id;

    for (const p of participantes) {
      for (const eventoId of [eventoPassadoId, eventoFuturoId]) {
        await prisma.inscricao.create({ data: { eventoId, usuarioId: p.id, codigoCheckin: gerarCodigoCheckin() } });
      }
    }
    // Carla cancelou a inscrição do evento passado: não pode avaliar.
    await prisma.inscricao.update({
      where: { eventoId_usuarioId: { eventoId: eventoPassadoId, usuarioId: participantes[2].id } },
      data: { status: 'CANCELADA' },
    });
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({
      where: { id: { in: [organizadorId, naoInscritoId, ...participantes.map((p) => p.id)] } },
    });
  });

  const avaliar = (eventoId: string, token: string, corpo: object) =>
    request(app).post(`/events/${eventoId}/reviews`).set('Authorization', `Bearer ${token}`).send(corpo);

  it('participante inscrito avalia evento que já aconteceu (201) e o organizador é avisado', async () => {
    const res = await avaliar(eventoPassadoId, participantes[0].token, { nota: 5, comentario: '  Muito bom!  ' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ nota: 5, comentario: 'Muito bom!', usuarioId: participantes[0].id });

    // A notificação sai sem await; dá um instante para ela assentar.
    await new Promise((r) => setTimeout(r, 100));
    const aviso = await prisma.notificacao.findFirst({ where: { usuarioId: organizadorId, tipo: 'nova_avaliacao' } });
    expect(aviso).not.toBeNull();
  });

  it('reenviar atualiza a mesma avaliação (200)', async () => {
    const res = await avaliar(eventoPassadoId, participantes[0].token, { nota: 4, comentario: '' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ nota: 4, comentario: null });
    expect(await prisma.avaliacao.count({ where: { eventoId: eventoPassadoId } })).toBe(1);
  });

  it('calcula média e distribuição na listagem pública', async () => {
    await avaliar(eventoPassadoId, participantes[1].token, { nota: 3 });

    const res = await request(app).get(`/events/${eventoPassadoId}/reviews`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.resumo).toEqual({ media: 3.5, total: 2, distribuicao: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 0 } });
    // Avaliação pública não expõe e-mail.
    expect(res.body.data[0].usuario).toEqual({ id: expect.any(String), name: expect.any(String) });
  });

  it('detalhe e listagem do evento trazem a média', async () => {
    const detalhe = await request(app)
      .get(`/events/${eventoPassadoId}`)
      .set('Authorization', `Bearer ${participantes[0].token}`);
    expect(detalhe.body).toMatchObject({
      avaliacaoMedia: 3.5,
      totalAvaliacoes: 2,
      encerrado: true,
      podeAvaliar: true,
      minhaAvaliacao: { nota: 4, comentario: null },
    });

    const lista = await request(app).get('/events?search=Evento Passado Avaliado&pageSize=50');
    const item = lista.body.data.find((e: { id: string }) => e.id === eventoPassadoId);
    expect(item).toMatchObject({ avaliacaoMedia: 3.5, totalAvaliacoes: 2, inscritos: 2 });
  });

  it('"minhas inscrições" informa a nota dada e se pode avaliar', async () => {
    const res = await request(app)
      .get('/users/me/registrations?periodo=passados')
      .set('Authorization', `Bearer ${participantes[0].token}`);
    const item = res.body.data.find((i: { evento: { id: string } }) => i.evento.id === eventoPassadoId);
    expect(item).toMatchObject({ podeAvaliar: true, minhaAvaliacao: { nota: 4, comentario: null } });
  });

  it('recusa avaliar evento que ainda não aconteceu', async () => {
    const res = await avaliar(eventoFuturoId, participantes[0].token, { nota: 5 });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('A avaliação abre depois que o evento acontecer');
  });

  it('recusa quem não se inscreveu ou cancelou a inscrição', async () => {
    const naoInscrito = await avaliar(eventoPassadoId, tokenNaoInscrito, { nota: 5 });
    expect(naoInscrito.status).toBe(403);

    const cancelou = await avaliar(eventoPassadoId, participantes[2].token, { nota: 5 });
    expect(cancelou.status).toBe(403);
  });

  it('organizador não avalia o próprio evento', async () => {
    const res = await avaliar(eventoPassadoId, tokenOrganizador, { nota: 5 });
    expect(res.status).toBe(403);
  });

  it('valida a nota (inteiro de 1 a 5) e o tamanho do comentário', async () => {
    for (const corpo of [{}, { nota: 0 }, { nota: 6 }, { nota: 4.5 }, { nota: 3, comentario: 'x'.repeat(1001) }]) {
      const res = await avaliar(eventoPassadoId, participantes[1].token, corpo);
      expect(res.status).toBe(400);
    }
  });

  it('exige login para avaliar e responde 404 para evento inexistente', async () => {
    const semToken = await request(app).post(`/events/${eventoPassadoId}/reviews`).send({ nota: 5 });
    expect(semToken.status).toBe(401);

    const inexistente = await request(app).get('/events/00000000-0000-4000-8000-000000000000/reviews');
    expect(inexistente.status).toBe(404);
  });

  it('a pessoa exclui a própria avaliação', async () => {
    const res = await request(app)
      .delete(`/events/${eventoPassadoId}/reviews/me`)
      .set('Authorization', `Bearer ${participantes[1].token}`);
    expect(res.status).toBe(204);

    const repetido = await request(app)
      .delete(`/events/${eventoPassadoId}/reviews/me`)
      .set('Authorization', `Bearer ${participantes[1].token}`);
    expect(repetido.status).toBe(404);

    const lista = await request(app).get(`/events/${eventoPassadoId}/reviews`);
    expect(lista.body.resumo.media).toBe(4);
  });
});
