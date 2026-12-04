/**
 * Testes unitários do módulo de Eventos (CRUD).
 *
 * Testam o EventService, o validador do Zod e os middlewares de permissão
 * de forma isolada: os repositórios, os serviços auxiliares e o Prisma são
 * substituídos por mocks do Jest, então nenhum teste acessa o banco de dados.
 *
 * Como rodar: npx jest tests/unit
 */
import type { NextFunction, Request, Response } from 'express';

import { EventService } from '../../src/services/event.service';
import { createEventSchema } from '../../src/validators/event.validator';
import { ownershipMiddleware } from '../../src/middlewares/ownershipMiddleware';
import { organizerMiddleware } from '../../src/middlewares/organizerMiddleware';
import { AppError } from '../../src/errors/AppError';
import { prisma } from '../../src/config/prisma';

// ---- Mocks: nada aqui fala com o banco, com o e-mail ou com o storage ----
jest.mock('../../src/config/prisma', () => ({
  prisma: { evento: { findUnique: jest.fn() } },
}));
jest.mock('../../src/repositories/event.repository', () => ({ EventRepository: jest.fn() }));
jest.mock('../../src/repositories/inscricao.repository', () => ({ InscricaoRepository: jest.fn() }));
jest.mock('../../src/repositories/avaliacao.repository', () => ({ AvaliacaoRepository: jest.fn() }));
jest.mock('../../src/repositories/comunidade.repository', () => ({ ComunidadeRepository: jest.fn() }));
jest.mock('../../src/services/notificacao.service', () => ({ NotificacaoService: jest.fn() }));
jest.mock('../../src/services/listaEspera.service', () => ({ ListaEsperaService: jest.fn() }));

const findUniqueMock = prisma.evento.findUnique as unknown as jest.Mock;

const ORGANIZADOR_ID = 'org-1';
const OUTRO_USUARIO_ID = 'user-2';
const EVENTO_ID = 'evt-1';

/** Evento como o repositório devolveria do banco. */
function eventoDoBanco(sobrescrever: Record<string, unknown> = {}) {
  return {
    id: EVENTO_ID,
    titulo: 'Semana da Computação 2026',
    descricao: 'Palestras e oficinas sobre tecnologia.',
    categoria: 'Tecnologia',
    dataHora: new Date('2099-12-10T19:00:00.000Z'),
    local: 'Sobral - CE',
    endereco: null,
    capacidade: 50,
    imagemCapa: null,
    gratuito: true,
    preco: null,
    tags: [],
    status: 'published',
    comunidadeId: null,
    latitude: null,
    longitude: null,
    organizadorId: ORGANIZADOR_ID,
    ...sobrescrever,
  };
}

/** Dados válidos para criar um evento pela API. */
function payloadValido(sobrescrever: Record<string, unknown> = {}) {
  return {
    titulo: 'Semana da Computação 2026',
    descricao: 'Palestras e oficinas sobre tecnologia.',
    categoria: 'Tecnologia',
    dataHora: '2099-12-10T19:00:00.000Z',
    local: 'Sobral - CE',
    capacidade: 50,
    gratuito: true,
    ...sobrescrever,
  };
}

/** Monta req/res/next falsos para testar um middleware do Express. */
function montarRequisicao(usuario?: { id: string; role: string }) {
  const req = { user: usuario, params: { id: EVENTO_ID } } as unknown as Request;
  const res = {} as Response;
  const next = jest.fn() as jest.MockedFunction<NextFunction>;
  return { req, res, next };
}

describe('Módulo de Eventos (CRUD) - testes unitários', () => {
  let service: EventService;
  let eventRepository: Record<string, jest.Mock>;
  let inscricaoRepository: Record<string, jest.Mock>;
  let avaliacaoRepository: Record<string, jest.Mock>;
  let notificacaoService: Record<string, jest.Mock>;
  let listaEspera: Record<string, jest.Mock>;

  beforeEach(() => {
    service = new EventService();

    eventRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findAll: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      incrementViews: jest.fn().mockResolvedValue(undefined),
      countInscritosPorEventos: jest.fn().mockResolvedValue(new Map()),
    };
    inscricaoRepository = {
      countConfirmadas: jest.fn().mockResolvedValue(0),
      countNaFila: jest.fn().mockResolvedValue(0),
      findByEventoEUsuario: jest.fn().mockResolvedValue(null),
      findUsuariosConfirmados: jest.fn().mockResolvedValue([]),
    };
    avaliacaoRepository = {
      resumo: jest.fn().mockResolvedValue({ media: null, total: 0 }),
      findByEventoEUsuario: jest.fn().mockResolvedValue(null),
      resumoPorEventos: jest.fn().mockResolvedValue(new Map()),
    };
    notificacaoService = { notificar: jest.fn().mockResolvedValue(undefined) };
    listaEspera = { promover: jest.fn().mockResolvedValue(undefined), posicao: jest.fn() };

    // Troca as dependências internas do service pelos mocks.
    Object.assign(service as unknown as Record<string, unknown>, {
      eventRepository,
      inscricaoRepository,
      avaliacaoRepository,
      notificacaoService,
      listaEspera,
    });
  });

  // 1
  it('deve criar evento com dados válidos', async () => {
    eventRepository.create.mockResolvedValue(eventoDoBanco());

    const evento = await service.createEvent({ ...payloadValido(), organizadorId: ORGANIZADOR_ID });

    expect(eventRepository.create).toHaveBeenCalledTimes(1);
    expect(eventRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        titulo: 'Semana da Computação 2026',
        dataHora: new Date('2099-12-10T19:00:00.000Z'),
        capacidade: 50,
        status: 'published', // sem status informado, o evento já nasce publicado
        preco: null, // evento gratuito não guarda preço
        organizador: { connect: { id: ORGANIZADOR_ID } },
      }),
    );
    expect(evento).toMatchObject({ id: EVENTO_ID, titulo: 'Semana da Computação 2026' });
  });

  // 2
  it('deve listar somente eventos publicados, com inscritos e vagas restantes', async () => {
    eventRepository.findAll.mockResolvedValue({
      data: [eventoDoBanco()],
      page: 1,
      pageSize: 10,
      total: 1,
      totalPages: 1,
    });
    eventRepository.countInscritosPorEventos.mockResolvedValue(new Map([[EVENTO_ID, 12]]));

    const resultado = await service.listEvents({});

    expect(eventRepository.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'published', page: 1, pageSize: 10 }),
    );
    expect(resultado.total).toBe(1);
    expect(resultado.data[0]).toMatchObject({ id: EVENTO_ID, inscritos: 12, vagasRestantes: 38 });
  });

  // 3
  it('deve buscar evento por ID existente e contar a visualização', async () => {
    eventRepository.findById.mockResolvedValue(eventoDoBanco());
    inscricaoRepository.countConfirmadas.mockResolvedValue(10);
    avaliacaoRepository.resumo.mockResolvedValue({ media: 4.5, total: 2 });

    const evento = await service.getEventById(EVENTO_ID, OUTRO_USUARIO_ID);

    expect(eventRepository.findById).toHaveBeenCalledWith(EVENTO_ID);
    expect(eventRepository.incrementViews).toHaveBeenCalledWith(EVENTO_ID);
    expect(evento).toMatchObject({
      id: EVENTO_ID,
      titulo: 'Semana da Computação 2026',
      inscritos: 10,
      vagasRestantes: 40,
      encerrado: false,
      isRegistered: false,
      avaliacaoMedia: 4.5,
    });
  });

  // 4
  it('deve retornar 404 ao buscar evento inexistente', async () => {
    eventRepository.findById.mockResolvedValue(null);

    await expect(service.getEventById('nao-existe')).rejects.toMatchObject({
      message: 'Evento não encontrado',
      statusCode: 404,
    });
    expect(eventRepository.incrementViews).not.toHaveBeenCalled();
  });

  // 5
  it('deve atualizar evento pelo organizador dono', async () => {
    // O middleware deixa o dono passar...
    findUniqueMock.mockResolvedValue({ organizadorId: ORGANIZADOR_ID });
    const { req, res, next } = montarRequisicao({ id: ORGANIZADOR_ID, role: 'organizador' });
    await ownershipMiddleware(req, res, next);
    expect(next).toHaveBeenCalledWith();

    // ...e o service grava só o campo alterado.
    eventRepository.findById.mockResolvedValue(eventoDoBanco());
    eventRepository.update.mockResolvedValue(eventoDoBanco({ titulo: 'Semana da Computação - 2ª edição' }));

    const atualizado = await service.updateEvent(EVENTO_ID, { titulo: 'Semana da Computação - 2ª edição' });

    expect(eventRepository.update).toHaveBeenCalledWith(EVENTO_ID, {
      titulo: 'Semana da Computação - 2ª edição',
    });
    expect(atualizado.titulo).toBe('Semana da Computação - 2ª edição');
  });

  // 6
  it('deve impedir atualização por quem não é o organizador do evento (403)', async () => {
    findUniqueMock.mockResolvedValue({ organizadorId: ORGANIZADOR_ID });
    const { req, res, next } = montarRequisicao({ id: OUTRO_USUARIO_ID, role: 'organizador' });

    await ownershipMiddleware(req, res, next);

    const erro = next.mock.calls[0][0] as unknown as AppError;
    expect(erro).toBeInstanceOf(AppError);
    expect(erro.statusCode).toBe(403);
    expect(erro.message).toBe('Sem permissão para modificar este evento');
  });

  // 7
  it('deve deletar evento pelo organizador dono e avisar os inscritos', async () => {
    eventRepository.findById.mockResolvedValue(eventoDoBanco());
    inscricaoRepository.findUsuariosConfirmados.mockResolvedValue(['user-10', 'user-11']);
    eventRepository.delete.mockResolvedValue(eventoDoBanco());

    await service.deleteEvent(EVENTO_ID);

    expect(eventRepository.delete).toHaveBeenCalledWith(EVENTO_ID);
    expect(notificacaoService.notificar).toHaveBeenCalledWith(
      ['user-10', 'user-11'],
      expect.objectContaining({ tipo: 'evento_cancelado', titulo: 'Evento cancelado' }),
    );
  });

  // 8
  it('deve impedir deleção por usuário não autenticado (401)', async () => {
    const { req, res, next } = montarRequisicao(undefined);

    await ownershipMiddleware(req, res, next);

    const erro = next.mock.calls[0][0] as unknown as AppError;
    expect(erro.statusCode).toBe(401);
    // Sem usuário, nem chega a consultar o evento no banco.
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  // 9
  it('deve validar campos obrigatórios na criação', async () => {
    const resultado = createEventSchema.safeParse({});

    expect(resultado.success).toBe(false);
    const campos = Object.keys(resultado.error!.flatten().fieldErrors);
    expect(campos).toEqual(expect.arrayContaining(['titulo', 'descricao', 'categoria', 'dataHora', 'local']));

    // O service também barra a criação, sem chegar a gravar nada.
    await expect(
      service.createEvent({ ...payloadValido({ titulo: '' }), organizadorId: ORGANIZADOR_ID }),
    ).rejects.toMatchObject({ message: 'Campos obrigatórios ausentes', statusCode: 400 });
    expect(eventRepository.create).not.toHaveBeenCalled();
  });

  // 10
  it('deve rejeitar dataHora em formato inválido', () => {
    const resultado = createEventSchema.safeParse(payloadValido({ dataHora: '10/12/2099 19:00' }));

    expect(resultado.success).toBe(false);
    expect(resultado.error!.flatten().fieldErrors.dataHora).toContain(
      'A data e hora devem estar num formato válido (ISO 8601).',
    );
  });

  // 11 (extra)
  it('deve impedir criação de evento por usuário com perfil participante (403)', () => {
    const { req, res, next } = montarRequisicao({ id: OUTRO_USUARIO_ID, role: 'participante' });

    organizerMiddleware(req, res, next);

    const erro = next.mock.calls[0][0] as unknown as AppError;
    expect(erro.statusCode).toBe(403);
    expect(erro.message).toBe('Somente organizadores podem realizar esta ação');
  });

  // 12 (extra)
  it('deve recusar evento gratuito com preço maior que zero', () => {
    const resultado = createEventSchema.safeParse(payloadValido({ gratuito: true, preco: 25 }));

    expect(resultado.success).toBe(false);
    expect(resultado.error!.flatten().fieldErrors.preco).toContain('Um evento gratuito não pode ter preço.');
  });
});
