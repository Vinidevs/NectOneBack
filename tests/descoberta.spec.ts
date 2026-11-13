import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';
import { distanciaKm } from '../src/utils/geo';

const DIA = 24 * 60 * 60 * 1000;
// Praça de Cuba, Sobral: ponto de onde a "pessoa" busca.
const SOBRAL = { lat: -3.6881, lng: -40.3497 };

describe('Descoberta: perto de mim, filtros, ordenação e recomendações', () => {
  const sufixo = Date.now();
  const cidade = `Descoberta ${sufixo}, CE`;
  let organizadorId: string;
  let participanteId: string;
  let tokenParticipante: string;
  let tokenOrganizador: string;
  const ids: Record<string, string> = {};
  const outros: string[] = [];

  beforeAll(async () => {
    const criar = (nome: string, role: string) =>
      prisma.user.create({
        data: { name: nome, email: `desc-${nome.replace(/\s/g, '')}-${sufixo}@email.com`, password: 'hashed', role },
      });
    const org = await criar('Org Descoberta', 'organizador');
    const participante = await criar('Participante Descoberta', 'participante');
    organizadorId = org.id;
    participanteId = participante.id;
    tokenOrganizador = generateToken({ id: org.id, role: org.role });
    tokenParticipante = generateToken({ id: participante.id, role: participante.role });
    for (let i = 0; i < 4; i++) outros.push((await criar(`Outro Descoberta ${i}`, 'participante')).id);

    const comunidade = await prisma.comunidade.create({
      data: { nome: `Comunidade Descoberta ${sufixo}`, descricao: 'Comunidade da suíte de descoberta.', organizadorId },
    });
    await prisma.comunidadeSeguidor.create({ data: { comunidadeId: comunidade.id, usuarioId: participanteId } });

    const base = { descricao: 'Evento da suíte de descoberta.', local: cidade, organizadorId, status: 'published' };
    const eventos = {
      // ~0,5 km do ponto de busca
      pertinho: { titulo: 'Desc Pertinho', categoria: 'Cultura', latitude: -3.6900, longitude: -40.3530, dataHora: new Date(Date.now() + 5 * DIA), gratuito: true },
      // ~8 km
      medio: { titulo: 'Desc Medio', categoria: 'Esportes', latitude: -3.7400, longitude: -40.3900, dataHora: new Date(Date.now() + 2 * DIA), capacidade: 2 },
      // Fortaleza, ~200 km
      longe: { titulo: 'Desc Longe', categoria: 'Tecnologia', latitude: -3.7319, longitude: -38.5267, dataHora: new Date(Date.now() + 1 * DIA), tags: ['ia'] },
      // sem coordenadas, mas da comunidade seguida
      semMapa: { titulo: 'Desc Sem Mapa', categoria: 'Tecnologia', dataHora: new Date(Date.now() + 9 * DIA), comunidadeId: comunidade.id },
      passado: { titulo: 'Desc Passado', categoria: 'Tecnologia', latitude: -3.6890, longitude: -40.3500, dataHora: new Date(Date.now() - 3 * DIA), tags: ['ia'] },
    };
    for (const [chave, dados] of Object.entries(eventos)) {
      ids[chave] = (await prisma.evento.create({ data: { ...base, ...dados } })).id;
    }

    // "Medio" lota (2 de 2) e fica em alta; "longe" ganha 1 inscrito.
    for (const usuarioId of outros.slice(0, 2)) {
      await prisma.inscricao.create({ data: { eventoId: ids.medio, usuarioId, codigoCheckin: gerarCodigoCheckin() } });
    }
    for (const usuarioId of outros.slice(2, 4)) {
      await prisma.inscricao.create({ data: { eventoId: ids.longe, usuarioId, codigoCheckin: gerarCodigoCheckin() } });
    }
    await prisma.inscricao.create({ data: { eventoId: ids.longe, usuarioId: outros[0], codigoCheckin: gerarCodigoCheckin() } });
    // O participante já foi a um evento de Tecnologia com a tag "ia".
    await prisma.inscricao.create({ data: { eventoId: ids.passado, usuarioId: participanteId, codigoCheckin: gerarCodigoCheckin() } });
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.comunidade.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({ where: { id: { in: [organizadorId, participanteId, ...outros] } } });
  });

  const titulos = (body: { data: { titulo: string }[] }) => body.data.map((e) => e.titulo);
  const listar = (query: Record<string, string | number>) =>
    request(app).get('/events').query({ local: cidade, pageSize: 50, ...query });

  it('calcula a distância de cada evento a partir da localização de quem busca', async () => {
    const res = await listar({ lat: SOBRAL.lat, lng: SOBRAL.lng, periodo: 'futuros' });
    const pertinho = res.body.data.find((e: { titulo: string }) => e.titulo === 'Desc Pertinho');
    expect(pertinho.distanciaKm).toBeCloseTo(distanciaKm(SOBRAL, { lat: -3.69, lng: -40.353 }), 1);
    expect(pertinho.distanciaKm).toBeLessThan(1);
    const semMapa = res.body.data.find((e: { titulo: string }) => e.titulo === 'Desc Sem Mapa');
    expect(semMapa.distanciaKm).toBeNull();
  });

  it('raioKm deixa só o que está dentro do raio', async () => {
    const res = await listar({ lat: SOBRAL.lat, lng: SOBRAL.lng, raioKm: 10, periodo: 'futuros' });
    expect(titulos(res.body).sort()).toEqual(['Desc Medio', 'Desc Pertinho']);
  });

  it('ordenar=distancia põe o mais perto primeiro e quem não tem mapa no fim', async () => {
    const res = await listar({ lat: SOBRAL.lat, lng: SOBRAL.lng, ordenar: 'distancia', periodo: 'futuros' });
    expect(titulos(res.body)).toEqual(['Desc Pertinho', 'Desc Medio', 'Desc Longe', 'Desc Sem Mapa']);
  });

  it('ordenar=distancia sem localização cai para a ordem de data', async () => {
    const res = await listar({ ordenar: 'distancia', periodo: 'futuros' });
    expect(titulos(res.body)).toEqual(['Desc Longe', 'Desc Medio', 'Desc Pertinho', 'Desc Sem Mapa']);
  });

  it('ordenar=populares usa as inscrições da semana', async () => {
    const res = await listar({ ordenar: 'populares', periodo: 'futuros' });
    expect(titulos(res.body).slice(0, 2)).toEqual(['Desc Longe', 'Desc Medio']);
    expect(res.body.data[0].inscricoesRecentes).toBe(3);
  });

  it('gratuito=true e comVagas=true filtram', async () => {
    const gratis = await listar({ gratuito: 'true', periodo: 'futuros' });
    expect(titulos(gratis.body)).toEqual(['Desc Pertinho']);

    const comVagas = await listar({ comVagas: 'true', periodo: 'futuros' });
    expect(titulos(comVagas.body)).not.toContain('Desc Medio');
    expect(comVagas.body.total).toBe(3);
  });

  it('cards trazem vagasRestantes, e a paginação em memória respeita page/pageSize', async () => {
    const res = await listar({ ordenar: 'populares', periodo: 'futuros', pageSize: 2, page: 2 });
    expect(res.body).toMatchObject({ page: 2, pageSize: 2, total: 4, totalPages: 2 });
    expect(res.body.data).toHaveLength(2);

    const medio = (await listar({ titulo: 'Desc Medio' })).body.data[0];
    expect(medio.vagasRestantes).toBe(0);
  });

  it('aceita data/hora completa em dataInicio/dataFim (dia no fuso de quem usa)', async () => {
    const inicio = new Date(Date.now() + 1.5 * DIA).toISOString();
    const fim = new Date(Date.now() + 6 * DIA).toISOString();
    const res = await listar({ dataInicio: inicio, dataFim: fim });
    expect(titulos(res.body).sort()).toEqual(['Desc Medio', 'Desc Pertinho']);
  });

  it('busca encontra pelo nome da comunidade e por tag', async () => {
    const porComunidade = await request(app).get('/events').query({ search: `Comunidade Descoberta ${sufixo}` });
    expect(titulos(porComunidade.body)).toEqual(['Desc Sem Mapa']);
    const porTag = await listar({ search: 'IA', periodo: 'futuros' });
    expect(titulos(porTag.body)).toContain('Desc Longe');
  });

  it('POST e PUT aceitam coordenadas, sempre em par', async () => {
    const payload = {
      titulo: 'Desc Criado no mapa',
      descricao: 'Evento criado com coordenadas.',
      categoria: 'Cultura',
      dataHora: new Date(Date.now() + 4 * DIA).toISOString(),
      local: cidade,
      gratuito: true,
      latitude: -3.69,
      longitude: -40.35,
    };
    const criado = await request(app).post('/events').set('Authorization', `Bearer ${tokenOrganizador}`).send(payload);
    expect(criado.status).toBe(201);
    expect(criado.body).toMatchObject({ latitude: -3.69, longitude: -40.35 });

    const meio = await request(app)
      .put(`/events/${criado.body.id}`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ latitude: -3.7 });
    expect(meio.status).toBe(400);

    const limpo = await request(app)
      .put(`/events/${criado.body.id}`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ latitude: null, longitude: null });
    expect(limpo.body).toMatchObject({ latitude: null, longitude: null });
  });

  describe('GET /events/recommended', () => {
    it('para quem está logado, explica o motivo de cada recomendação', async () => {
      const res = await request(app)
        .get('/events/recommended')
        .query({ lat: SOBRAL.lat, lng: SOBRAL.lng, limite: 20 })
        .set('Authorization', `Bearer ${tokenParticipante}`);

      expect(res.status).toBe(200);
      expect(res.body.personalizado).toBe(true);
      const porTitulo = Object.fromEntries(res.body.data.map((e: { titulo: string }) => [e.titulo, e]));

      expect(porTitulo['Desc Sem Mapa'].motivo).toEqual({
        tipo: 'comunidade',
        texto: `Da comunidade Comunidade Descoberta ${sufixo}, que você segue`,
      });
      expect(porTitulo['Desc Pertinho'].motivo.tipo).toBe('perto');
      expect(porTitulo['Desc Longe'].motivo.tipo).toMatch(/categoria|em_alta|tag/);
      // Evento passado e evento em que já está inscrito nunca aparecem.
      expect(porTitulo['Desc Passado']).toBeUndefined();
    });

    it('visitante recebe uma lista não personalizada', async () => {
      const res = await request(app).get('/events/recommended');
      expect(res.status).toBe(200);
      expect(res.body.personalizado).toBe(false);
      expect(res.body.data.length).toBeLessThanOrEqual(8);
    });

    it('organizador não recebe os próprios eventos', async () => {
      const res = await request(app)
        .get('/events/recommended')
        .query({ limite: 20 })
        .set('Authorization', `Bearer ${tokenOrganizador}`);
      expect(res.body.data.every((e: { organizadorId: string }) => e.organizadorId !== organizadorId)).toBe(true);
    });
  });
});
