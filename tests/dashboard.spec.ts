import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';

const DIA = 24 * 60 * 60 * 1000;

describe('GET /organizers/me/dashboard', () => {
  const sufixo = Date.now();
  let organizadorId: string;
  let organizadorVazioId: string;
  let tokenOrganizador: string;
  let tokenOrganizadorVazio: string;
  let tokenParticipante: string;
  const participantes: string[] = [];
  let passadoId: string;
  let futuroId: string;

  beforeAll(async () => {
    const criar = (nome: string, role: string) =>
      prisma.user.create({
        data: { name: nome, email: `dash-${nome.replace(/\s/g, '')}-${sufixo}@email.com`, password: 'hashed', role },
      });

    const org = await criar('Org Dash', 'organizador');
    const vazio = await criar('Org Dash Vazio', 'organizador');
    organizadorId = org.id;
    organizadorVazioId = vazio.id;
    tokenOrganizador = generateToken({ id: org.id, role: org.role });
    tokenOrganizadorVazio = generateToken({ id: vazio.id, role: vazio.role });

    for (let i = 0; i < 4; i++) participantes.push((await criar(`Participante Dash ${i}`, 'participante')).id);
    tokenParticipante = generateToken({ id: participantes[0], role: 'participante' });

    const base = { descricao: 'Evento da suíte do dashboard.', categoria: 'Tecnologia', local: 'Sobral, CE', organizadorId };
    passadoId = (
      await prisma.evento.create({
        data: { ...base, titulo: 'Passado Dash', dataHora: new Date(Date.now() - 3 * DIA), capacidade: 10, contadorVisualizacoes: 40 },
      })
    ).id;
    futuroId = (
      await prisma.evento.create({
        data: { ...base, titulo: 'Futuro Dash', dataHora: new Date(Date.now() + 3 * DIA), contadorVisualizacoes: 60 },
      })
    ).id;
    await prisma.evento.create({
      data: { ...base, titulo: 'Rascunho Dash', dataHora: new Date(Date.now() + 9 * DIA), status: 'draft' },
    });

    // Passado: 4 inscritos (1 cancelado), 2 check-ins. Futuro: 2 inscritos.
    for (const [i, usuarioId] of participantes.entries()) {
      await prisma.inscricao.create({
        data: {
          eventoId: passadoId,
          usuarioId,
          codigoCheckin: gerarCodigoCheckin(),
          status: i === 3 ? 'CANCELADA' : 'CONFIRMADA',
          checkinEm: i < 2 ? new Date() : null,
        },
      });
    }
    for (const usuarioId of participantes.slice(0, 2)) {
      await prisma.inscricao.create({ data: { eventoId: futuroId, usuarioId, codigoCheckin: gerarCodigoCheckin() } });
    }
    await prisma.avaliacao.createMany({
      data: [
        { eventoId: passadoId, usuarioId: participantes[0], nota: 5 },
        { eventoId: passadoId, usuarioId: participantes[1], nota: 4 },
      ],
    });

    const comunidade = await prisma.comunidade.create({
      data: { nome: 'Comunidade Dash', descricao: 'Comunidade do dashboard.', organizadorId },
    });
    await prisma.comunidadeSeguidor.create({ data: { comunidadeId: comunidade.id, usuarioId: participantes[0] } });
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.comunidade.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({ where: { id: { in: [organizadorId, organizadorVazioId, ...participantes] } } });
  });

  it('soma os totais do organizador', async () => {
    const res = await request(app).get('/organizers/me/dashboard').set('Authorization', `Bearer ${tokenOrganizador}`);

    expect(res.status).toBe(200);
    expect(res.body.totais).toEqual({
      eventos: 3,
      publicados: 2,
      rascunhos: 1,
      proximos: 1,
      realizados: 1,
      inscritos: 5,
      visualizacoes: 100,
      checkins: 2,
      taxaPresenca: 67, // 2 de 3 inscritos no evento que já aconteceu
      taxaConversao: 5, // 5 inscrições / 100 visualizações
      avaliacaoMedia: 4.5,
      totalAvaliacoes: 2,
      comunidades: 1,
      seguidores: 1,
    });
  });

  it('detalha cada evento e aponta o próximo', async () => {
    const res = await request(app).get('/organizers/me/dashboard').set('Authorization', `Bearer ${tokenOrganizador}`);

    const passado = res.body.eventos.find((e: { id: string }) => e.id === passadoId);
    expect(passado).toMatchObject({
      inscritos: 3,
      checkins: 2,
      visualizacoes: 40,
      ocupacao: 30,
      realizado: true,
      taxaPresenca: 67,
      avaliacaoMedia: 4.5,
      totalAvaliacoes: 2,
    });

    const futuro = res.body.eventos.find((e: { id: string }) => e.id === futuroId);
    expect(futuro).toMatchObject({ inscritos: 2, ocupacao: null, realizado: false, taxaPresenca: null });

    expect(res.body.proximoEvento.id).toBe(futuroId);
  });

  it('série de inscrições por dia cobre a janela pedida, com hoje no fim', async () => {
    const res = await request(app)
      .get('/organizers/me/dashboard?dias=7')
      .set('Authorization', `Bearer ${tokenOrganizador}`);

    const serie: { data: string; total: number }[] = res.body.inscricoesPorDia;
    expect(serie).toHaveLength(7);
    expect(serie.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.data))).toBe(true);
    // Todas as 5 inscrições confirmadas foram criadas agora.
    expect(serie[serie.length - 1].total).toBe(5);
    expect(serie.reduce((t, p) => t + p.total, 0)).toBe(5);
  });

  it('organizador sem eventos recebe tudo zerado', async () => {
    const res = await request(app)
      .get('/organizers/me/dashboard')
      .set('Authorization', `Bearer ${tokenOrganizadorVazio}`);

    expect(res.status).toBe(200);
    expect(res.body.totais).toMatchObject({ eventos: 0, inscritos: 0, taxaPresenca: null, taxaConversao: null, avaliacaoMedia: null });
    expect(res.body.eventos).toEqual([]);
    expect(res.body.proximoEvento).toBeNull();
    expect(res.body.inscricoesPorDia).toHaveLength(30);
  });

  it('é só para organizador autenticado e valida a janela', async () => {
    expect((await request(app).get('/organizers/me/dashboard')).status).toBe(401);
    const participante = await request(app)
      .get('/organizers/me/dashboard')
      .set('Authorization', `Bearer ${tokenParticipante}`);
    expect(participante.status).toBe(403);
    const janela = await request(app)
      .get('/organizers/me/dashboard?dias=12')
      .set('Authorization', `Bearer ${tokenOrganizador}`);
    expect(janela.status).toBe(400);
  });
});
