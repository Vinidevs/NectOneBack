import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';
import * as mailerConfig from '../src/config/mailer';

jest.spyOn(mailerConfig, 'sendMail').mockResolvedValue({ accepted: ['mock'] } as never);

const DIA = 24 * 60 * 60 * 1000;

describe('Lista de espera', () => {
  const sufixo = Date.now();
  let organizadorId: string;
  let tokenOrganizador: string;
  const pessoas: { id: string; token: string }[] = [];
  let eventoId: string;

  beforeAll(async () => {
    const org = await prisma.user.create({
      data: { name: 'Org Fila', email: `fila-org-${sufixo}@email.com`, password: 'hashed', role: 'organizador' },
    });
    organizadorId = org.id;
    tokenOrganizador = generateToken({ id: org.id, role: org.role });
    for (let i = 0; i < 4; i++) {
      const u = await prisma.user.create({
        data: { name: `Pessoa Fila ${i}`, email: `fila-${i}-${sufixo}@email.com`, password: 'hashed', role: 'participante' },
      });
      pessoas.push({ id: u.id, token: generateToken({ id: u.id, role: u.role }) });
    }
    eventoId = (
      await prisma.evento.create({
        data: {
          titulo: 'Evento com fila',
          descricao: 'Evento da suíte de lista de espera.',
          categoria: 'Cultura',
          dataHora: new Date(Date.now() + 5 * DIA),
          local: 'Sobral, CE',
          capacidade: 1,
          organizadorId,
        },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({ where: { id: { in: [organizadorId, ...pessoas.map((p) => p.id)] } } });
  });

  const como = (i: number) => ({ Authorization: `Bearer ${pessoas[i].token}` });

  it('com vaga, recusa entrar na fila (inscreva-se direto)', async () => {
    const res = await request(app).post(`/events/${eventoId}/waitlist`).set(como(0));
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Ainda há vagas: faça a inscrição direto');
  });

  it('evento lotado: as pessoas entram na fila em ordem de chegada', async () => {
    expect((await request(app).post(`/events/${eventoId}/register`).set(como(0))).status).toBe(201);
    expect((await request(app).post(`/events/${eventoId}/register`).set(como(1))).status).toBe(409);

    const primeiro = await request(app).post(`/events/${eventoId}/waitlist`).set(como(1));
    expect(primeiro.status).toBe(201);
    expect(primeiro.body).toMatchObject({ status: 'LISTA_ESPERA', posicaoNaFila: 1 });

    const segundo = await request(app).post(`/events/${eventoId}/waitlist`).set(como(2));
    expect(segundo.body.posicaoNaFila).toBe(2);

    const repetido = await request(app).post(`/events/${eventoId}/waitlist`).set(como(2));
    expect(repetido.status).toBe(409);
  });

  it('o detalhe do evento mostra o tamanho da fila e a posição de quem vê', async () => {
    const res = await request(app).get(`/events/${eventoId}`).set(como(2));
    expect(res.body).toMatchObject({ listaDeEspera: 2, naListaDeEspera: true, posicaoNaFila: 2, isRegistered: false, meuIngresso: null });
  });

  it('"minhas inscrições" lista a fila com status combinado', async () => {
    const res = await request(app).get('/users/me/registrations?status=confirmada,lista_espera').set(como(2));
    const item = res.body.data.find((i: { evento: { id: string } }) => i.evento.id === eventoId);
    expect(item).toMatchObject({ status: 'LISTA_ESPERA', posicaoNaFila: 2 });
  });

  it('quem está na fila não entra no check-in', async () => {
    const fila = await prisma.inscricao.findUniqueOrThrow({
      where: { eventoId_usuarioId: { eventoId, usuarioId: pessoas[1].id } },
    });
    const res = await request(app)
      .post(`/events/${eventoId}/checkin`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ codigo: fila.codigoCheckin });
    expect(res.status).toBe(409);
  });

  it('cancelar uma inscrição promove o primeiro da fila e avisa a pessoa', async () => {
    expect((await request(app).delete(`/events/${eventoId}/register`).set(como(0))).status).toBe(204);

    const promovido = await request(app).get(`/events/${eventoId}`).set(como(1));
    expect(promovido.body).toMatchObject({ isRegistered: true, naListaDeEspera: false, listaDeEspera: 1 });
    expect(promovido.body.meuIngresso.codigoCheckin).toBeTruthy();

    const aviso = await prisma.notificacao.findFirst({ where: { usuarioId: pessoas[1].id, tipo: 'vaga_liberada' } });
    expect(aviso).not.toBeNull();

    const segundo = await request(app).get(`/events/${eventoId}`).set(como(2));
    expect(segundo.body.posicaoNaFila).toBe(1);
  });

  it('aumentar a capacidade chama o próximo da fila', async () => {
    const res = await request(app)
      .put(`/events/${eventoId}`)
      .set('Authorization', `Bearer ${tokenOrganizador}`)
      .send({ capacidade: 2 });
    expect(res.status).toBe(200);

    const detalhe = await request(app).get(`/events/${eventoId}`).set(como(2));
    expect(detalhe.body).toMatchObject({ isRegistered: true, listaDeEspera: 0, inscritos: 2 });
  });

  it('sair da fila', async () => {
    // Lota de novo e coloca a pessoa 3 na fila.
    expect((await request(app).post(`/events/${eventoId}/waitlist`).set(como(3))).status).toBe(201);
    expect((await request(app).delete(`/events/${eventoId}/waitlist`).set(como(3))).status).toBe(204);
    expect((await request(app).delete(`/events/${eventoId}/waitlist`).set(como(3))).status).toBe(404);

    const detalhe = await request(app).get(`/events/${eventoId}`).set(como(3));
    expect(detalhe.body).toMatchObject({ listaDeEspera: 0, naListaDeEspera: false });
  });

  it('exige login', async () => {
    expect((await request(app).post(`/events/${eventoId}/waitlist`)).status).toBe(401);
  });
});
