/**
 * Testes unitários do módulo de Inscrições: cancelamento, listagens e soft delete.
 *
 * Unitários de verdade: nenhum banco, SMTP ou API externa é tocado. O Prisma é
 * substituído por mocks (jest.fn) e as dependências vizinhas do service
 * (eventos, avaliações, lista de espera, notificações, e-mail, Asaas) também.
 * O InscricaoService e o InscricaoRepository rodam com o código real, então os
 * testes conferem tanto a regra de negócio quanto as consultas montadas.
 */

// ── Mocks (o jest.mock é içado para antes dos imports) ────────────────────────

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    inscricao: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

jest.mock('../../src/repositories/event.repository', () => ({
  EventRepository: jest.fn().mockImplementation(() => ({ findById: mockFindEvento })),
}));

jest.mock('../../src/repositories/avaliacao.repository', () => ({
  AvaliacaoRepository: jest.fn().mockImplementation(() => ({
    findByUsuarioEEventos: jest.fn().mockResolvedValue(new Map()),
  })),
}));

jest.mock('../../src/repositories/UserRepository', () => ({
  UserRepository: jest.fn().mockImplementation(() => ({ findById: jest.fn(), update: jest.fn() })),
}));

jest.mock('../../src/services/listaEspera.service', () => ({
  ListaEsperaService: jest.fn().mockImplementation(() => ({
    promover: mockPromover,
    posicao: jest.fn().mockResolvedValue(1),
  })),
}));

jest.mock('../../src/services/notificacao.service', () => ({
  NotificacaoService: jest.fn().mockImplementation(() => ({ notificar: jest.fn() })),
}));

jest.mock('../../src/services/event.service', () => ({
  serializeEvento: (evento: unknown) => evento,
}));

jest.mock('../../src/services/asaas.service', () => ({
  asaasConfigurado: jest.fn(() => false),
  criarCobrancaIngresso: jest.fn(),
  documentoValido: jest.fn(),
  removerCobranca: jest.fn(),
}));

jest.mock('../../src/config/mailer', () => ({ sendMail: jest.fn() }));

// Variáveis com prefixo "mock" podem ser usadas dentro das fábricas acima.
const mockFindEvento = jest.fn();
const mockPromover = jest.fn();

import { prisma } from '../../src/config/prisma';
import { InscricaoService } from '../../src/services/inscricao.service';
import { AppError } from '../../src/errors/AppError';
import { minhasInscricoesQuerySchema, participantesQuerySchema } from '../../src/validators/inscricao.validator';

const db = prisma.inscricao as unknown as Record<string, jest.Mock>;

// ── Dados de apoio ────────────────────────────────────────────────────────────

const EVENTO_ID = '11111111-1111-4111-8111-111111111111';
const USUARIO_ID = '22222222-2222-4222-8222-222222222222';
const INSCRICAO_ID = '33333333-3333-4333-8333-333333333333';
const DIA = 24 * 60 * 60 * 1000;

function umaInscricao(sobrescrever: Record<string, unknown> = {}) {
  return {
    id: INSCRICAO_ID,
    eventoId: EVENTO_ID,
    usuarioId: USUARIO_ID,
    status: 'CONFIRMADA',
    createdAt: new Date('2026-11-01T10:00:00Z'),
    codigoCheckin: 'ABCD2345',
    checkinEm: null,
    entrouNaFilaEm: null,
    asaasPaymentId: null,
    checkoutUrl: null,
    valorPago: null,
    ...sobrescrever,
  };
}

function umEvento(sobrescrever: Record<string, unknown> = {}) {
  return {
    id: EVENTO_ID,
    titulo: 'Meetup de TypeScript',
    dataHora: new Date(Date.now() + 10 * DIA),
    capacidade: 50,
    status: 'published',
    ...sobrescrever,
  };
}

/** Participante como o Prisma devolveria com o `select` do repositório. */
function umParticipante(n: number) {
  return umaInscricao({
    id: `inscricao-${n}`,
    usuarioId: `usuario-${n}`,
    usuario: { id: `usuario-${n}`, name: `Participante ${n}`, email: `p${n}@nectone.com` },
  });
}

/** Captura o erro lançado por uma promise (ou falha se ela não rejeitar). */
async function capturarErro(promessa: Promise<unknown>): Promise<AppError> {
  try {
    await promessa;
  } catch (error) {
    return error as AppError;
  }
  throw new Error('Era esperado que a operação falhasse');
}

let service: InscricaoService;

beforeEach(() => {
  jest.clearAllMocks();
  service = new InscricaoService();
  mockFindEvento.mockResolvedValue(umEvento());
  mockPromover.mockResolvedValue(undefined);
  db.update.mockImplementation(async ({ data }) => umaInscricao(data));
});

// ── Cancelamento ──────────────────────────────────────────────────────────────

describe('InscricaoService.cancelar', () => {
  it('1. deve cancelar a inscrição CONFIRMADA do usuário logado', async () => {
    db.findUnique.mockResolvedValue(umaInscricao({ status: 'CONFIRMADA' }));

    await expect(service.cancelar(EVENTO_ID, USUARIO_ID)).resolves.toBeUndefined();

    // Busca a inscrição pelo par evento + usuário logado (não cancela a de outra pessoa).
    expect(db.findUnique).toHaveBeenCalledWith({
      where: { eventoId_usuarioId: { eventoId: EVENTO_ID, usuarioId: USUARIO_ID } },
    });
    expect(db.update).toHaveBeenCalledTimes(1);
    expect(db.update.mock.calls[0][0].where).toEqual({ id: INSCRICAO_ID });
    // A vaga liberada vai para a lista de espera.
    expect(mockPromover).toHaveBeenCalledWith(EVENTO_ID);
  });

  it('2. deve retornar 404 ao cancelar uma inscrição inexistente', async () => {
    db.findUnique.mockResolvedValue(null);

    const erro = await capturarErro(service.cancelar(EVENTO_ID, USUARIO_ID));

    expect(erro).toBeInstanceOf(AppError);
    expect(erro.statusCode).toBe(404);
    expect(erro.message).toBe('Inscrição não encontrada');
    expect(db.update).not.toHaveBeenCalled();
  });

  it('3. deve retornar 404 ao cancelar uma inscrição já cancelada', async () => {
    db.findUnique.mockResolvedValue(umaInscricao({ status: 'CANCELADA' }));

    const erro = await capturarErro(service.cancelar(EVENTO_ID, USUARIO_ID));

    expect(erro).toBeInstanceOf(AppError);
    expect(erro.statusCode).toBe(404);
    expect(db.update).not.toHaveBeenCalled();
    expect(mockPromover).not.toHaveBeenCalled();
  });

  it('4. deve manter o registro no banco após o cancelamento (soft delete)', async () => {
    db.findUnique.mockResolvedValue(umaInscricao({ status: 'CONFIRMADA' }));

    await service.cancelar(EVENTO_ID, USUARIO_ID);

    // Nenhuma remoção física: a linha continua lá, só com outro status.
    expect(db.delete).not.toHaveBeenCalled();
    expect(db.deleteMany).not.toHaveBeenCalled();
    expect(db.update).toHaveBeenCalledTimes(1);
  });

  it('5. deve mudar o status para CANCELADA após o cancelamento', async () => {
    db.findUnique.mockResolvedValue(umaInscricao({ status: 'CONFIRMADA' }));

    await service.cancelar(EVENTO_ID, USUARIO_ID);

    const { data } = db.update.mock.calls[0][0];
    expect(data.status).toBe('CANCELADA');
    // Sair da inscrição também limpa a posição na fila.
    expect(data.entrouNaFilaEm).toBeNull();
  });
});

// ── Listagem de participantes ─────────────────────────────────────────────────

describe('InscricaoService.listarParticipantes', () => {
  it('6. deve listar os participantes de um evento com paginação', async () => {
    db.findMany.mockResolvedValue([umParticipante(1), umParticipante(2)]);
    // Ordem das contagens: total da página, confirmados do evento, check-ins.
    db.count.mockResolvedValueOnce(12).mockResolvedValueOnce(12).mockResolvedValueOnce(3);

    const resultado = await service.listarParticipantes(EVENTO_ID, 1, 10);

    expect(resultado.data).toHaveLength(2);
    expect(resultado).toMatchObject({ page: 1, pageSize: 10, total: 12, totalPages: 2 });
    expect(resultado.resumo).toEqual({ confirmados: 12, checkins: 3 });
    expect(resultado.evento).toMatchObject({ id: EVENTO_ID, titulo: 'Meetup de TypeScript' });
    // Só entram inscrições confirmadas do evento pedido.
    expect(db.findMany.mock.calls[0][0].where).toEqual({ eventoId: EVENTO_ID, status: 'CONFIRMADA' });
  });

  it('10. deve ocultar dados sensíveis do usuário na listagem de participantes', async () => {
    db.findMany.mockResolvedValue([umParticipante(1)]);
    db.count.mockResolvedValue(1);

    const resultado = await service.listarParticipantes(EVENTO_ID, 1, 10);

    // A consulta só pede id, nome e e-mail do usuário: senha, CPF, tokens etc. nem saem do banco.
    expect(db.findMany.mock.calls[0][0].include).toEqual({
      usuario: { select: { id: true, name: true, email: true } },
    });

    const participante = resultado.data[0] as Record<string, unknown>;
    expect(Object.keys(participante.usuario as object).sort()).toEqual(['email', 'id', 'name']);
    // Dados internos da inscrição também ficam de fora (código do ingresso, pagamento).
    expect(participante).not.toHaveProperty('codigoCheckin');
    expect(participante).not.toHaveProperty('asaasPaymentId');
    expect(participante).not.toHaveProperty('checkoutUrl');
  });
});

// ── Minhas inscrições ─────────────────────────────────────────────────────────

describe('InscricaoService.listarMinhasInscricoes', () => {
  it('7. deve listar "minhas inscrições" do usuário autenticado', async () => {
    db.findMany.mockResolvedValue([umaInscricao({ evento: umEvento() })]);
    db.count.mockResolvedValue(1);

    const resultado = await service.listarMinhasInscricoes(USUARIO_ID, { page: 1, pageSize: 10 });

    // A consulta é presa ao usuário logado.
    expect(db.findMany.mock.calls[0][0].where).toEqual({ usuarioId: USUARIO_ID });
    expect(resultado.total).toBe(1);
    expect(resultado.data[0]).toMatchObject({
      id: INSCRICAO_ID,
      status: 'CONFIRMADA',
      codigoCheckin: 'ABCD2345',
      evento: { id: EVENTO_ID },
    });
  });

  it('8. deve filtrar minhas inscrições por status', async () => {
    db.findMany.mockResolvedValue([]);
    db.count.mockResolvedValue(0);

    await service.listarMinhasInscricoes(USUARIO_ID, { page: 1, pageSize: 10, status: 'CANCELADA' });
    expect(db.findMany.mock.calls[0][0].where).toEqual({ usuarioId: USUARIO_ID, status: 'CANCELADA' });

    // Vários status de uma vez viram um filtro "in".
    await service.listarMinhasInscricoes(USUARIO_ID, {
      page: 1,
      pageSize: 10,
      status: ['CONFIRMADA', 'LISTA_ESPERA'],
    });
    expect(db.findMany.mock.calls[1][0].where).toEqual({
      usuarioId: USUARIO_ID,
      status: { in: ['CONFIRMADA', 'LISTA_ESPERA'] },
    });

    // A query string "confirmada,lista_espera" chega ao service já nesse formato.
    const query = minhasInscricoesQuerySchema.parse({ status: 'confirmada,lista_espera' });
    expect(query.status).toEqual(['CONFIRMADA', 'LISTA_ESPERA']);
  });

  it('9. deve respeitar page e pageSize na listagem', async () => {
    db.findMany.mockResolvedValue([]);
    db.count.mockResolvedValue(23);

    const resultado = await service.listarMinhasInscricoes(USUARIO_ID, { page: 3, pageSize: 5 });

    // Página 3 de 5 em 5: pula 10 registros e traz no máximo 5.
    expect(db.findMany.mock.calls[0][0]).toMatchObject({ skip: 10, take: 5 });
    expect(resultado).toMatchObject({ page: 3, pageSize: 5, total: 23, totalPages: 5 });

    // Sem page/pageSize na query, valem os padrões 1 e 10; pageSize acima de 100 é recusado.
    expect(participantesQuerySchema.parse({})).toMatchObject({ page: 1, pageSize: 10 });
    expect(participantesQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
    expect(participantesQuerySchema.safeParse({ page: '0' }).success).toBe(false);
  });
});
