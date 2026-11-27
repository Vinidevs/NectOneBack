import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';
import * as mailerConfig from '../src/config/mailer';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';

jest.spyOn(mailerConfig, 'sendMail').mockResolvedValue({ accepted: ['mock'] } as never);

const DIA = 24 * 60 * 60 * 1000;

describe('Check-in por QR Code', () => {
  const sufixo = Date.now();
  let organizadorId: string;
  let outroOrganizadorId: string;
  let participanteId: string;
  let participante2Id: string;
  let tokenOrganizador: string;
  let tokenOutroOrganizador: string;
  let tokenParticipante: string;
  let eventoId: string;
  let outroEventoId: string;

  beforeAll(async () => {
    const criar = (nome: string, role: string) =>
      prisma.user.create({
        data: { name: nome, email: `checkin-${nome.replace(/\s/g, '')}-${sufixo}@email.com`, password: 'hashed', role },
      });

    const [org, outroOrg, p1, p2] = await Promise.all([
      criar('Org Checkin', 'organizador'),
      criar('Outro Org Checkin', 'organizador'),
      criar('Participante Checkin', 'participante'),
      criar('Participante Checkin Dois', 'participante'),
    ]);
    organizadorId = org.id;
    outroOrganizadorId = outroOrg.id;
    participanteId = p1.id;
    participante2Id = p2.id;
    tokenOrganizador = generateToken({ id: org.id, role: org.role });
    tokenOutroOrganizador = generateToken({ id: outroOrg.id, role: outroOrg.role });
    tokenParticipante = generateToken({ id: p1.id, role: p1.role });

    const base = {
      descricao: 'Evento da suíte de check-in.',
      categoria: 'Tecnologia',
      dataHora: new Date(Date.now() + 2 * DIA),
      local: 'Sobral, CE',
      organizadorId,
    };
    eventoId = (await prisma.evento.create({ data: { ...base, titulo: 'Evento Checkin' } })).id;
    outroEventoId = (await prisma.evento.create({ data: { ...base, titulo: 'Outro Evento Checkin' } })).id;
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({
      where: { id: { in: [organizadorId, outroOrganizadorId, participanteId, participante2Id] } },
    });
  });

  it('gera um código de ingresso de 8 caracteres na inscrição', async () => {
    const res = await request(app)
      .post(`/events/${eventoId}/register`)
      .set('Authorization', `Bearer ${tokenParticipante}`);

    expect(res.status).toBe(201);
    expect(res.body.codigoCheckin).toMatch(/^[A-Z2-9]{8}$/);
  });

  it('mostra o ingresso em "minhas inscrições" e no detalhe do evento', async () => {
    const minhas = await request(app)
      .get('/users/me/registrations')
      .set('Authorization', `Bearer ${tokenParticipante}`);
    const item = minhas.body.data.find((i: { evento: { id: string } }) => i.evento.id === eventoId);
    expect(item.codigoCheckin).toMatch(/^[A-Z2-9]{8}$/);
    expect(item.checkinEm).toBeNull();
    expect(item.podeAvaliar).toBe(false);

    const detalhe = await request(app)
      .get(`/events/${eventoId}`)
      .set('Authorization', `Bearer ${tokenParticipante}`);
    expect(detalhe.body.meuIngresso).toEqual({ codigoCheckin: item.codigoCheckin, checkinEm: null });

    const visitante = await request(app).get(`/events/${eventoId}`);
    expect(visitante.body.meuIngresso).toBeNull();
  });

  it('faz check-in pelo código (aceita minúsculas e espaços) e avisa o participante', async () => {
    const inscricao = await prisma.inscricao.findUniqueOrThrow({
      where: { eventoId_usuarioId: { eventoId, usuarioId: participanteId } },
    });
    const digitado = `${inscricao.codigoCheckin.slice(0, 4).toLowerCase()} ${inscricao.codigoCheckin.slice(4)}`;

    const res = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ codigo: digitado });

    expect(res.status).toBe(200);
    expect(res.body.jaRealizado).toBe(false);
    expect(res.body.usuario).toMatchObject({ id: participanteId, name: 'Participante Checkin' });
    expect(res.body.checkinEm).toBeTruthy();

    // A notificação é gravada sem await depois da resposta: espera ela assentar.
    let notificacao = null;
    for (let i = 0; i < 50 && !notificacao; i++) {
      notificacao = await prisma.notificacao.findFirst({ where: { usuarioId: participanteId, tipo: 'checkin' } });
      if (!notificacao) await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(notificacao).not.toBeNull();
  });

  it('repetir o check-in responde 200 com jaRealizado: true', async () => {
    const inscricao = await prisma.inscricao.findUniqueOrThrow({
      where: { eventoId_usuarioId: { eventoId, usuarioId: participanteId } },
    });

    const res = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ codigo: inscricao.codigoCheckin });

    expect(res.status).toBe(200);
    expect(res.body.jaRealizado).toBe(true);
  });

  it('lista de participantes traz checkinEm e o resumo de presença', async () => {
    const res = await request(app)
      .get(`/events/${eventoId}/participants`)
      .set('Authorization', `Bearer ${tokenOrganizador}`);

    expect(res.status).toBe(200);
    expect(res.body.resumo).toEqual({ confirmados: 1, checkins: 1 });
    expect(res.body.data[0].checkinEm).toBeTruthy();
  });

  it('busca participantes por nome ou e-mail', async () => {
    const porNome = await request(app)
      .get(`/events/${eventoId}/participants?busca=checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`);
    expect(porNome.body.total).toBe(1);

    const nada = await request(app)
      .get(`/events/${eventoId}/participants?busca=ninguem-com-esse-nome`)
      .set('Authorization', `Bearer ${tokenOrganizador}`);
    expect(nada.body.total).toBe(0);
    // O resumo continua sendo do evento inteiro.
    expect(nada.body.resumo.confirmados).toBe(1);
  });

  it('desfaz o check-in e permite fazer de novo pelo id da inscrição', async () => {
    const inscricao = await prisma.inscricao.findUniqueOrThrow({
      where: { eventoId_usuarioId: { eventoId, usuarioId: participanteId } },
    });

    const desfeito = await request(app)
      .delete(`/events/${eventoId}/checkin/${inscricao.id}`)
      .set('Authorization', `Bearer ${tokenOrganizador}`);
    expect(desfeito.status).toBe(200);
    expect(desfeito.body.checkinEm).toBeNull();

    const repetido = await request(app)
      .delete(`/events/${eventoId}/checkin/${inscricao.id}`)
      .set('Authorization', `Bearer ${tokenOrganizador}`);
    expect(repetido.status).toBe(409);

    const refeito = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ inscricaoId: inscricao.id });
    expect(refeito.status).toBe(200);
    expect(refeito.body.jaRealizado).toBe(false);
  });

  it('recusa código de outro evento, código inexistente e inscrição cancelada', async () => {
    const outra = await prisma.inscricao.create({
      data: { eventoId: outroEventoId, usuarioId: participante2Id, codigoCheckin: gerarCodigoCheckin() },
    });

    const deOutroEvento = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ codigo: outra.codigoCheckin });
    expect(deOutroEvento.status).toBe(404);
    expect(deOutroEvento.body.message).toBe('Ingresso não encontrado para este evento');

    const inexistente = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ codigo: 'ZZZZZZZZ' });
    expect(inexistente.status).toBe(404);

    await prisma.inscricao.update({ where: { id: outra.id }, data: { status: 'CANCELADA' } });
    const cancelada = await request(app)
      .post(`/events/${outroEventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ codigo: outra.codigoCheckin });
    expect(cancelada.status).toBe(409);
    expect(cancelada.body.message).toBe('Esta inscrição foi cancelada');
  });

  it('valida o corpo: exige código ou inscricaoId (e não os dois)', async () => {
    const vazio = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({});
    expect(vazio.status).toBe(400);

    const ambos = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ codigo: 'ABCDEFGH', inscricaoId: randomUUID() });
    expect(ambos.status).toBe(400);
  });

  it('só o organizador dono faz check-in', async () => {
    const semToken = await request(app).post(`/events/${eventoId}/checkin`).send({ codigo: 'ABCDEFGH' });
    expect(semToken.status).toBe(401);

    const outroOrg = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOutroOrganizador}`)
      .send({ codigo: 'ABCDEFGH' });
    expect(outroOrg.status).toBe(403);

    const participante = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenParticipante}`)
      .send({ codigo: 'ABCDEFGH' });
    expect(participante.status).toBe(403);
  });

  it('não faz check-in em evento rascunho', async () => {
    const rascunho = await prisma.evento.create({
      data: {
        titulo: 'Rascunho Checkin',
        descricao: 'Evento rascunho.',
        categoria: 'Tecnologia',
        dataHora: new Date(Date.now() + DIA),
        local: 'Sobral, CE',
        status: 'draft',
        organizadorId,
      },
    });

    const res = await request(app)
      .post(`/events/${rascunho.id}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ codigo: 'ABCDEFGH' });
    expect(res.status).toBe(400);
  });
});
