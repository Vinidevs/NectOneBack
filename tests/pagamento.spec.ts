import request from 'supertest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/config/prisma';
import { generateToken } from '../src/utils/jwt';
import * as mailerConfig from '../src/config/mailer';

jest.spyOn(mailerConfig, 'sendMail').mockResolvedValue({ accepted: ['mock'] } as never);

const DIA = 24 * 60 * 60 * 1000;
const CPF_VALIDO = '52998224725';
const TOKEN_WEBHOOK = 'token-de-teste-webhook';

/** Simula a API da Asaas: customer, cobrança e remoção. */
function mockAsaas() {
  const chamadas: { url: string; method: string; body: unknown }[] = [];
  // Cobranças "na Asaas": o webhook consulta GET /payments/:id antes de agir.
  const cobrancas = new Map<string, { id: string; value: number; externalReference: string; status: string }>();
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    chamadas.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.endsWith('/customers')) return json(200, { id: 'cus_teste' });
    if (url.endsWith('/payments') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as { value: number; externalReference: string };
      const cobranca = { id: `pay_${Math.random().toString(36).slice(2)}`, value: body.value, externalReference: body.externalReference, status: 'PENDING' };
      cobrancas.set(cobranca.id, cobranca);
      return json(200, { ...cobranca, invoiceUrl: 'https://www.asaas.com/i/teste' });
    }
    const consulta = url.match(/\/payments\/([^/?]+)$/);
    if (consulta && method === 'GET') {
      const cobranca = cobrancas.get(decodeURIComponent(consulta[1]));
      return cobranca ? json(200, cobranca) : json(404, { errors: [{ code: 'not_found', description: 'não existe' }] });
    }
    if (url.includes('/payments/') && method === 'DELETE') return json(200, { deleted: true });
    return json(404, { errors: [{ code: 'not_found', description: 'não mockado' }] });
  });
  /** Muda o status da cobrança "na Asaas" (simula o pagamento ou o estorno). */
  const marcar = (id: string, status: string) => {
    cobrancas.get(id)!.status = status;
  };
  return { chamadas, fetchMock, marcar };
}

describe('Inscrição em evento pago (Asaas)', () => {
  const sufixo = Date.now();
  let organizadorId: string;
  let participanteId: string;
  let tokenParticipante: string;
  const chaveOriginal = env.ASAAS_API_KEY;
  const tokenOriginal = env.ASAAS_WEBHOOK_TOKEN;

  async function criarEventoPago(capacidade: number | null = null) {
    return prisma.evento.create({
      data: {
        titulo: 'Evento Pago',
        descricao: 'Evento pago da suíte de pagamentos.',
        categoria: 'Shows',
        dataHora: new Date(Date.now() + 10 * DIA),
        local: 'Sobral, CE',
        capacidade,
        gratuito: false,
        preco: 25,
        organizadorId,
      },
    });
  }

  beforeAll(async () => {
    const org = await prisma.user.create({
      data: { name: 'Org Pagamento', email: `org-pag-${sufixo}@email.com`, password: 'x', role: 'organizador' },
    });
    const part = await prisma.user.create({
      data: { name: 'Part Pagamento', email: `part-pag-${sufixo}@email.com`, password: 'x', role: 'participante' },
    });
    organizadorId = org.id;
    participanteId = part.id;
    tokenParticipante = generateToken({ id: part.id, role: part.role });
  });

  beforeEach(() => {
    env.ASAAS_API_KEY = 'chave-de-teste';
    env.ASAAS_WEBHOOK_TOKEN = TOKEN_WEBHOOK;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(mailerConfig, 'sendMail').mockResolvedValue({ accepted: ['mock'] } as never);
  });

  afterAll(async () => {
    env.ASAAS_API_KEY = chaveOriginal;
    env.ASAAS_WEBHOOK_TOKEN = tokenOriginal;
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({ where: { id: { in: [organizadorId, participanteId] } } });
  });

  it('sem a chave da Asaas configurada responde 503', async () => {
    env.ASAAS_API_KEY = undefined;
    const evento = await criarEventoPago();
    const res = await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);
    expect(res.status).toBe(503);
  });

  it('pede o CPF (400 com issues.cpf) quando o usuário ainda não tem', async () => {
    mockAsaas();
    const evento = await criarEventoPago();
    const res = await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);
    expect(res.status).toBe(400);
    expect(res.body.issues.cpf).toBeDefined();
  });

  it('recusa CPF inválido', async () => {
    mockAsaas();
    const evento = await criarEventoPago();
    const res = await request(app)
      .post(`/events/${evento.id}/register`)
      .set('Authorization', `Bearer ${tokenParticipante}`)
      .send({ cpf: '111.111.111-11' });
    expect(res.status).toBe(400);
  });

  it('gera a cobrança, deixa a inscrição pendente e o webhook confirma a vaga', async () => {
    const { chamadas, marcar } = mockAsaas();
    const evento = await criarEventoPago(10);

    const res = await request(app)
      .post(`/events/${evento.id}/register`)
      .set('Authorization', `Bearer ${tokenParticipante}`)
      .send({ cpf: '529.982.247-25' });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('PENDENTE_PAGAMENTO');
    expect(res.body.checkoutUrl).toBe('https://www.asaas.com/i/teste');

    const cobranca = chamadas.find((c) => c.url.endsWith('/payments'));
    expect(cobranca?.body).toMatchObject({ value: 25, billingType: 'UNDEFINED', externalReference: res.body.id });
    expect((await prisma.user.findUnique({ where: { id: participanteId } }))?.cpf).toBe(CPF_VALIDO);

    // Pendente não ocupa vaga confirmada e o detalhe mostra "pagar agora".
    const detalhe = await request(app).get(`/events/${evento.id}`).set('Authorization', `Bearer ${tokenParticipante}`);
    expect(detalhe.body.isRegistered).toBe(false);
    expect(detalhe.body.inscritos).toBe(0);
    expect(detalhe.body.pagamentoPendente).toEqual({ checkoutUrl: 'https://www.asaas.com/i/teste' });

    // Clicar de novo devolve a mesma fatura, sem nova cobrança.
    const deNovo = await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);
    expect(deNovo.body.id).toBe(res.body.id);
    expect(chamadas.filter((c) => c.url.endsWith('/payments')).length).toBe(1);

    // Webhook com token válido mas cobrança ainda não paga na Asaas: não confirma.
    await request(app)
      .post('/webhooks/asaas')
      .set('asaas-access-token', TOKEN_WEBHOOK)
      .send({ event: 'PAYMENT_RECEIVED', payment: { id: res.body.asaasPaymentId, customer: 'x', value: 25, billingType: 'PIX', status: 'RECEIVED', externalReference: res.body.id } });
    expect((await prisma.inscricao.findUnique({ where: { id: res.body.id } }))?.status).toBe('PENDENTE_PAGAMENTO');

    marcar(res.body.asaasPaymentId, 'RECEIVED');

    // Webhook sem token é recusado.
    const semToken = await request(app).post('/webhooks/asaas').send({ event: 'PAYMENT_RECEIVED' });
    expect(semToken.status).toBe(401);

    const webhook = await request(app)
      .post('/webhooks/asaas')
      .set('asaas-access-token', TOKEN_WEBHOOK)
      .send({
        event: 'PAYMENT_RECEIVED',
        payment: { id: res.body.asaasPaymentId, customer: 'cus_teste', value: 25, billingType: 'PIX', status: 'RECEIVED', externalReference: res.body.id },
      });
    expect(webhook.status).toBe(200);

    const inscricao = await prisma.inscricao.findUnique({ where: { id: res.body.id } });
    expect(inscricao?.status).toBe('CONFIRMADA');
    expect(Number(inscricao?.valorPago)).toBe(25);
    expect(inscricao?.pagoEm).not.toBeNull();
    expect(inscricao?.checkoutUrl).toBeNull();
  });

  it('desistir antes de pagar cancela a inscrição e apaga a cobrança', async () => {
    const { chamadas } = mockAsaas();
    await prisma.user.update({ where: { id: participanteId }, data: { cpf: CPF_VALIDO } });
    const evento = await criarEventoPago();

    const res = await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);
    expect(res.status).toBe(201);

    const cancel = await request(app).delete(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);
    expect(cancel.status).toBe(204);
    expect((await prisma.inscricao.findUnique({ where: { id: res.body.id } }))?.status).toBe('CANCELADA');

    await new Promise((r) => setTimeout(r, 50));
    expect(chamadas.some((c) => c.method === 'DELETE' && c.url.includes('/payments/'))).toBe(true);
  });

  it('reembolso pelo webhook cancela a inscrição confirmada', async () => {
    const { marcar } = mockAsaas();
    await prisma.user.update({ where: { id: participanteId }, data: { cpf: CPF_VALIDO } });
    const evento = await criarEventoPago();
    const res = await request(app).post(`/events/${evento.id}/register`).set('Authorization', `Bearer ${tokenParticipante}`);
    const pagamento = { id: res.body.asaasPaymentId, customer: 'cus_teste', value: 25, billingType: 'PIX', status: 'RECEIVED', externalReference: res.body.id };

    marcar(pagamento.id, 'CONFIRMED');
    await request(app).post('/webhooks/asaas').set('asaas-access-token', TOKEN_WEBHOOK).send({ event: 'PAYMENT_CONFIRMED', payment: pagamento });
    expect((await prisma.inscricao.findUnique({ where: { id: res.body.id } }))?.status).toBe('CONFIRMADA');

    // Estorno "falso" (a Asaas diz que segue paga): ignora.
    await request(app).post('/webhooks/asaas').set('asaas-access-token', TOKEN_WEBHOOK).send({ event: 'PAYMENT_REFUNDED', payment: pagamento });
    expect((await prisma.inscricao.findUnique({ where: { id: res.body.id } }))?.status).toBe('CONFIRMADA');

    marcar(pagamento.id, 'REFUNDED');
    await request(app).post('/webhooks/asaas').set('asaas-access-token', TOKEN_WEBHOOK).send({ event: 'PAYMENT_REFUNDED', payment: pagamento });

    expect((await prisma.inscricao.findUnique({ where: { id: res.body.id } }))?.status).toBe('CANCELADA');
  });
});
