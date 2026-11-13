import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';
import * as mailerConfig from '../src/config/mailer';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';

const sendMailMock = jest.spyOn(mailerConfig, 'sendMail');

const DIA = 24 * 60 * 60 * 1000;

/** O e-mail sai sem await depois do 201; espera a promise dele assentar. */
async function aguardarEmails(quantidade: number) {
  for (let i = 0; i < 50 && sendMailMock.mock.calls.length < quantidade; i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe('Inscrições em eventos', () => {
  const sufixo = Date.now();
  let organizadorId: string;
  let outroOrganizadorId: string;
  let participanteId: string;
  let participante2Id: string;
  let tokenOrganizador: string;
  let tokenOutroOrganizador: string;
  let tokenParticipante: string;
  let tokenParticipante2: string;

  async function criarEvento(dados: Partial<{ capacidade: number | null; status: string; dataHora: Date; titulo: string }> = {}) {
    return prisma.evento.create({
      data: {
        titulo: dados.titulo ?? 'Evento de Inscrição',
        descricao: 'Evento criado pela suíte de inscrições.',
        categoria: 'Tecnologia',
        dataHora: dados.dataHora ?? new Date(Date.now() + 30 * DIA),
        local: 'Sobral, CE',
        endereco: 'Rua Coronel Estanislau Frota, 563',
        capacidade: dados.capacidade === undefined ? null : dados.capacidade,
        status: dados.status ?? 'published',
        organizadorId,
      },
    });
  }

  beforeAll(async () => {
    const criar = (nome: string, role: string) =>
      prisma.user.create({
        data: { name: nome, email: `${nome.toLowerCase().replace(/\s/g, '')}-${sufixo}@email.com`, password: 'hashed', role },
      });

    const [organizador, outroOrganizador, participante, participante2] = await Promise.all([
      criar('Org Inscricao', 'organizador'),
      criar('Outro Org Inscricao', 'organizador'),
      criar('Participante Um', 'participante'),
      criar('Participante Dois', 'participante'),
    ]);

    organizadorId = organizador.id;
    outroOrganizadorId = outroOrganizador.id;
    participanteId = participante.id;
    participante2Id = participante2.id;

    tokenOrganizador = generateToken({ id: organizador.id, role: organizador.role });
    tokenOutroOrganizador = generateToken({ id: outroOrganizador.id, role: outroOrganizador.role });
    tokenParticipante = generateToken({ id: participante.id, role: participante.role });
    tokenParticipante2 = generateToken({ id: participante2.id, role: participante2.role });
  });

  beforeEach(() => {
    sendMailMock.mockReset();
    sendMailMock.mockResolvedValue({ accepted: ['mock'] } as never);
  });

  afterAll(async () => {
    // Inscrições saem junto por cascade (evento e usuário).
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({
      where: { id: { in: [organizadorId, outroOrganizadorId, participanteId, participante2Id] } },
    });
  });

  describe('POST /events/:id/register', () => {
    it('inscreve o participante (201) e dispara o e-mail de confirmação', async () => {
      const evento = await criarEvento({ titulo: 'Workshop <script>' });

      const res = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ eventoId: evento.id, usuarioId: participanteId, status: 'CONFIRMADA' });

      await aguardarEmails(1);
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      const email = sendMailMock.mock.calls[0][0];
      expect(email.to).toBe(`participanteum-${sufixo}@email.com`);
      expect(email.html).toContain('Workshop &lt;script&gt;');
      expect(email.html).toContain('Rua Coronel Estanislau Frota, 563');
    });

    it('responde 201 mesmo com o SMTP fora do ar', async () => {
      sendMailMock.mockRejectedValue(new Error('SMTP indisponível'));
      const erroLog = jest.spyOn(console, 'error').mockImplementation(() => {});
      const evento = await criarEvento();

      const res = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);

      expect(res.status).toBe(201);
      await aguardarEmails(1);
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      erroLog.mockRestore();
    });

    it('barra inscrição duplicada (409)', async () => {
      const evento = await criarEvento();
      await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);

      const res = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Você já está inscrito neste evento');
    });

    it('barra inscrição com a capacidade esgotada (409)', async () => {
      const evento = await criarEvento({ capacidade: 1 });
      await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);

      const res = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante2}`);

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Vagas esgotadas');
    });

    it('barra inscrição em evento em rascunho (400)', async () => {
      const evento = await criarEvento({ status: 'draft' });

      const res = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);

      expect(res.status).toBe(400);
    });

    it('barra inscrição em evento que já aconteceu (400)', async () => {
      const evento = await criarEvento({ dataHora: new Date(Date.now() - DIA) });

      const res = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Este evento já foi encerrado');
    });

    it('não deixa o organizador se inscrever no próprio evento (403)', async () => {
      const evento = await criarEvento();

      const res = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenOrganizador}`);

      expect(res.status).toBe(403);
    });

    it('401 sem token, 404 para evento inexistente e 400 para id inválido', async () => {
      const evento = await criarEvento();

      const semToken = await request(app).post(`/events/${evento.id}/register`);
      const inexistente = await request(app)
        .post(`/events/${randomUUID()}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);
      const invalido = await request(app)
        .post('/events/nao-e-uuid/register')
        .set('Authorization', `Bearer ${tokenParticipante}`);

      expect(semToken.status).toBe(401);
      expect(inexistente.status).toBe(404);
      expect(invalido.status).toBe(400);
    });
  });

  describe('DELETE /events/:id/register', () => {
    it('cancela (204) e a vaga volta para outra pessoa e para quem cancelou', async () => {
      const evento = await criarEvento({ capacidade: 1 });
      await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);

      const cancelamento = await request(app)
        .delete(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);
      expect(cancelamento.status).toBe(204);

      const registro = await prisma.inscricao.findUnique({
        where: { eventoId_usuarioId: { eventoId: evento.id, usuarioId: participanteId } },
      });
      expect(registro?.status).toBe('CANCELADA');

      const outro = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante2}`);
      expect(outro.status).toBe(201);

      // Lotou de novo com o participante 2; ele cancela e o 1 consegue voltar.
      await request(app).delete(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante2}`);
      const volta = await request(app)
        .post(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);
      expect(volta.status).toBe(201);
      expect(volta.body.id).toBe(registro?.id);
    });

    it('404 quando o usuário não tem inscrição ativa no evento e 401 sem token', async () => {
      const evento = await criarEvento();

      const semInscricao = await request(app)
        .delete(`/events/${evento.id}/register`)
        .set('Authorization', `Bearer ${tokenParticipante}`);
      const semToken = await request(app).delete(`/events/${evento.id}/register`);

      expect(semInscricao.status).toBe(404);
      expect(semToken.status).toBe(401);
    });
  });

  describe('GET /events/:id/participants', () => {
    it('lista os inscritos confirmados para o dono, sem dados sensíveis', async () => {
      const evento = await criarEvento({ capacidade: 10 });
      await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);
      await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante2}`);
      await request(app).delete(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante2}`);

      const res = await request(app)
        .get(`/events/${evento.id}/participants`)
        .set('Authorization', `Bearer ${tokenOrganizador}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
      expect(res.body.evento).toMatchObject({ id: evento.id, capacidade: 10 });
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].usuario).toEqual({
        id: participanteId,
        name: 'Participante Um',
        email: `participanteum-${sufixo}@email.com`,
      });
      expect(JSON.stringify(res.body)).not.toContain('password');
    });

    it('403 para organizador que não é dono e 404 para evento inexistente', async () => {
      const evento = await criarEvento();

      const naoDono = await request(app)
        .get(`/events/${evento.id}/participants`)
        .set('Authorization', `Bearer ${tokenOutroOrganizador}`);
      const inexistente = await request(app)
        .get(`/events/${randomUUID()}/participants`)
        .set('Authorization', `Bearer ${tokenOrganizador}`);

      expect(naoDono.status).toBe(403);
      expect(inexistente.status).toBe(404);
    });
  });

  describe('GET /users/me/registrations', () => {
    it('só traz as inscrições do usuário logado, com o evento embutido', async () => {
      const evento = await criarEvento({ titulo: 'Só do participante 2' });
      await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante2}`);

      const res = await request(app)
        .get('/users/me/registrations?pageSize=100')
        .set('Authorization', `Bearer ${tokenParticipante2}`);

      expect(res.status).toBe(200);
      const minhas = res.body.data as Array<{ evento: { id: string; organizador: unknown; preco: unknown } }>;
      expect(minhas.some((i) => i.evento.id === evento.id)).toBe(true);

      const doOutro = await prisma.inscricao.findMany({ where: { usuarioId: participanteId } });
      const idsDoOutro = new Set(doOutro.map((i) => i.id));
      expect(res.body.data.every((i: { id: string }) => !idsDoOutro.has(i.id))).toBe(true);

      const item = minhas.find((i) => i.evento.id === evento.id)!;
      expect(item.evento.organizador).toMatchObject({ id: organizadorId, name: 'Org Inscricao' });
    });

    it('filtra por status e separa eventos futuros de passados', async () => {
      const futuro = await criarEvento({ titulo: 'Futuro filtrado' });
      const passado = await criarEvento({ titulo: 'Passado filtrado', dataHora: new Date(Date.now() - 10 * DIA) });
      await request(app).post(`/events/${futuro.id}/register`).set('Authorization', `Bearer ${tokenParticipante2}`);
      // Inscrição antiga: o evento já passou, então entra direto pelo banco.
      await prisma.inscricao.create({ data: { eventoId: passado.id, usuarioId: participante2Id, codigoCheckin: gerarCodigoCheckin() } });

      const get = (query: string) =>
        request(app).get(`/users/me/registrations?pageSize=100&${query}`).set('Authorization', `Bearer ${tokenParticipante2}`);

      const futuros = await get('periodo=futuros&status=confirmada');
      const passados = await get('periodo=passados');
      const canceladas = await get('status=CANCELADA');

      const titulos = (res: request.Response) => res.body.data.map((i: { evento: { titulo: string } }) => i.evento.titulo);
      expect(titulos(futuros)).toContain('Futuro filtrado');
      expect(titulos(futuros)).not.toContain('Passado filtrado');
      expect(titulos(passados)).toContain('Passado filtrado');
      expect(titulos(passados)).not.toContain('Futuro filtrado');
      expect(canceladas.body.data.every((i: { status: string }) => i.status === 'CANCELADA')).toBe(true);
    });

    it('400 para filtro inválido e 401 sem token', async () => {
      const invalido = await request(app)
        .get('/users/me/registrations?periodo=ontem')
        .set('Authorization', `Bearer ${tokenParticipante}`);
      const semToken = await request(app).get('/users/me/registrations');

      expect(invalido.status).toBe(400);
      expect(semToken.status).toBe(401);
    });
  });

  describe('GET /events/:id com dados de inscrição', () => {
    it('informa vagas restantes e se o usuário logado está inscrito', async () => {
      const evento = await criarEvento({ capacidade: 5 });
      await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);

      const inscrito = await request(app).get(`/events/${evento.id}`).set('Authorization', `Bearer ${tokenParticipante}`);
      const naoInscrito = await request(app).get(`/events/${evento.id}`).set('Authorization', `Bearer ${tokenParticipante2}`);
      const visitante = await request(app).get(`/events/${evento.id}`);
      const tokenInvalido = await request(app).get(`/events/${evento.id}`).set('Authorization', 'Bearer lixo');

      expect(inscrito.body).toMatchObject({ isRegistered: true, inscritos: 1, vagasRestantes: 4 });
      expect(naoInscrito.body).toMatchObject({ isRegistered: false, vagasRestantes: 4 });
      expect(visitante.status).toBe(200);
      expect(visitante.body.isRegistered).toBe(false);
      expect(tokenInvalido.status).toBe(200);
    });

    it('excluir o evento leva as inscrições junto', async () => {
      const evento = await criarEvento();
      await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);

      const res = await request(app).delete(`/events/${evento.id}`).set('Authorization', `Bearer ${tokenOrganizador}`);

      expect(res.status).toBe(204);
      expect(await prisma.inscricao.count({ where: { eventoId: evento.id } })).toBe(0);
    });
  });
});
