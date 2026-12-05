import { Request, Response, NextFunction } from 'express';
import { AvaliacaoService } from '../../src/services/avaliacao.service';
import { AvaliacaoRepository, arredondarMedia } from '../../src/repositories/avaliacao.repository';
import { EventRepository } from '../../src/repositories/event.repository';
import { InscricaoRepository } from '../../src/repositories/inscricao.repository';
import { NotificacaoService } from '../../src/services/notificacao.service';
import { AvaliacaoController } from '../../src/controllers/avaliacao.controller';
import { avaliacaoSchema } from '../../src/validators/avaliacao.validator';
import { AppError } from '../../src/errors/AppError';

describe('Módulo de Avaliações (Notas) - Testes Unitários', () => {
  let avaliacaoService: AvaliacaoService;
  let avaliacaoController: AvaliacaoController;

  const eventoPassado = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    titulo: 'Workshop Node.js',
    organizadorId: 'org-1',
    dataHora: new Date(Date.now() - 86400000), // Ontem (evento já aconteceu)
  };

  beforeEach(() => {
    jest.clearAllMocks();
    avaliacaoService = new AvaliacaoService();
    avaliacaoController = new AvaliacaoController();
  });

  // 1. Deve criar avaliação com nota válida (1 a 5)
  it('01. Deve criar avaliação com nota válida (1 a 5)', async () => {
    jest.spyOn(EventRepository.prototype, 'findById').mockResolvedValue(eventoPassado as any);
    jest
      .spyOn(InscricaoRepository.prototype, 'findByEventoEUsuario')
      .mockResolvedValue({ status: 'CONFIRMADA' } as any);
    jest.spyOn(AvaliacaoRepository.prototype, 'findByEventoEUsuario').mockResolvedValue(null);

    const mockAvaliacao = {
      id: 'aval-1',
      eventoId: eventoPassado.id,
      usuarioId: 'user-2',
      nota: 5,
      comentario: 'Excelente evento!',
    };

    const upsertSpy = jest
      .spyOn(AvaliacaoRepository.prototype, 'upsert')
      .mockResolvedValue(mockAvaliacao as any);
    const notificarSpy = jest
      .spyOn(NotificacaoService.prototype, 'notificar')
      .mockResolvedValue(undefined as any);

    const resultado = await avaliacaoService.avaliar(eventoPassado.id, 'user-2', {
      nota: 5,
      comentario: 'Excelente evento!',
    });

    expect(upsertSpy).toHaveBeenCalledWith(
      eventoPassado.id,
      'user-2',
      5,
      'Excelente evento!'
    );
    expect(notificarSpy).toHaveBeenCalled();
    expect(resultado).toEqual({ avaliacao: mockAvaliacao, criada: true });
  });

  // 2. Deve rejeitar nota fora do intervalo permitido
  it('02. Deve rejeitar nota fora do intervalo permitido (< 1, > 5 ou decimal)', () => {
    const notaZero = avaliacaoSchema.safeParse({ nota: 0 });
    const notaSeis = avaliacaoSchema.safeParse({ nota: 6 });
    const notaDecimal = avaliacaoSchema.safeParse({ nota: 4.5 });

    expect(notaZero.success).toBe(false);
    expect(notaSeis.success).toBe(false);
    expect(notaDecimal.success).toBe(false);
  });

  // 3. Deve impedir avaliação de usuário sem inscrição confirmada no evento
  it('03. Deve impedir avaliação de usuário sem inscrição confirmada no evento', async () => {
    jest.spyOn(EventRepository.prototype, 'findById').mockResolvedValue(eventoPassado as any);
    jest
      .spyOn(InscricaoRepository.prototype, 'findByEventoEUsuario')
      .mockResolvedValue({ status: 'CANCELADA' } as any);

    await expect(
      avaliacaoService.avaliar(eventoPassado.id, 'user-sem-inscricao', { nota: 5 })
    ).rejects.toEqual(new AppError('Só quem se inscreveu no evento pode avaliá-lo', 403));
  });

  // 4. Deve listar avaliações de um evento com paginação e resumo
  it('04. Deve listar avaliações de um evento', async () => {
    const listaMock = {
      data: [
        { id: 'aval-1', nota: 5, comentario: 'Top', usuario: { id: 'user-2', name: 'Ana' } },
        { id: 'aval-2', nota: 4, comentario: 'Muito bom', usuario: { id: 'user-3', name: 'João' } },
      ],
      page: 1,
      pageSize: 10,
      total: 2,
      totalPages: 1,
    };

    const resumoMock = {
      media: 4.5,
      total: 2,
      distribuicao: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 },
    };

    jest.spyOn(EventRepository.prototype, 'findById').mockResolvedValue(eventoPassado as any);
    jest.spyOn(AvaliacaoRepository.prototype, 'findByEvento').mockResolvedValue(listaMock as any);
    jest.spyOn(AvaliacaoRepository.prototype, 'resumo').mockResolvedValue(resumoMock);

    const resultado = await avaliacaoService.listar(eventoPassado.id, 1, 10);

    expect(resultado.data).toHaveLength(2);
    expect(resultado.resumo).toEqual(resumoMock);
  });

// 5. Deve calcular média das notas e distribuição corretamente
  it('05. Deve calcular média das notas corretamente', async () => {
    expect(arredondarMedia(13 / 3)).toBe(4.3);
    expect(arredondarMedia(4.25)).toBe(4.3);
    expect(arredondarMedia(null)).toBeNull();

    jest.spyOn(EventRepository.prototype, 'findById').mockResolvedValue(eventoPassado as any);
    jest.spyOn(AvaliacaoRepository.prototype, 'findByEvento').mockResolvedValue({
      data: [],
      page: 1,
      pageSize: 10,
      total: 3,
      totalPages: 1,
    } as any);
    jest.spyOn(AvaliacaoRepository.prototype, 'resumo').mockResolvedValue({
      media: arredondarMedia((5 * 2 + 3 * 1) / 3),
      total: 3,
      distribuicao: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 2 },
    });

    const resultado = await avaliacaoService.listar(eventoPassado.id, 1, 10);

    expect(resultado.resumo.total).toBe(3);
    expect(resultado.resumo.media).toBe(4.3);
    expect(resultado.resumo.distribuicao).toEqual({ 1: 0, 2: 0, 3: 1, 4: 0, 5: 2 });
  });

  // 6. Deve retornar 404 ao avaliar evento inexistente
  it('06. Deve retornar 404 ao avaliar evento inexistente', async () => {
    jest.spyOn(EventRepository.prototype, 'findById').mockResolvedValue(null);

    await expect(
      avaliacaoService.avaliar('evento-inexistente', 'user-2', { nota: 5 })
    ).rejects.toEqual(new AppError('Evento não encontrado', 404));
  });

  // 7. Deve retornar 401 ao avaliar sem autenticação
  it('07. Deve retornar 401 ao avaliar sem autenticação', async () => {
    const req = {
      params: { id: eventoPassado.id },
      body: { nota: 5, comentario: 'Sem token' },
      user: undefined,
    } as unknown as Request;

    const res = {} as Response;
    const next = jest.fn() as NextFunction;

    await avaliacaoController.upsert(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const erroPassado = (next as jest.Mock).mock.calls[0][0] as AppError;
    expect(erroPassado.statusCode).toBe(401);
  });

  // 8. Deve impedir avaliação do próprio organizador
  it('08. Deve impedir avaliação do próprio organizador', async () => {
    jest.spyOn(EventRepository.prototype, 'findById').mockResolvedValue(eventoPassado as any);

    await expect(
      avaliacaoService.avaliar(eventoPassado.id, 'org-1', { nota: 5 })
    ).rejects.toEqual(new AppError('O organizador não pode avaliar o próprio evento', 403));
  });

  // 9. Deve atualizar avaliação existente do usuário (sem duplicar e sem reenviar notificação)
  it('09. Deve atualizar avaliação existente do usuário', async () => {
    jest.spyOn(EventRepository.prototype, 'findById').mockResolvedValue(eventoPassado as any);
    jest
      .spyOn(InscricaoRepository.prototype, 'findByEventoEUsuario')
      .mockResolvedValue({ status: 'CONFIRMADA' } as any);

    // Simula que já existe uma avaliação anterior do mesmo usuário neste evento
    jest.spyOn(AvaliacaoRepository.prototype, 'findByEventoEUsuario').mockResolvedValue({
      id: 'aval-existente',
      eventoId: eventoPassado.id,
      usuarioId: 'user-2',
      nota: 3,
      comentario: 'Bom',
    } as any);

    const avaliacaoAtualizada = {
      id: 'aval-existente',
      eventoId: eventoPassado.id,
      usuarioId: 'user-2',
      nota: 5,
      comentario: 'Mudei de ideia, foi ótimo!',
    };

    const upsertSpy = jest
      .spyOn(AvaliacaoRepository.prototype, 'upsert')
      .mockResolvedValue(avaliacaoAtualizada as any);
    const notificarSpy = jest.spyOn(NotificacaoService.prototype, 'notificar');

    const resultado = await avaliacaoService.avaliar(eventoPassado.id, 'user-2', {
      nota: 5,
      comentario: 'Mudei de ideia, foi ótimo!',
    });

    expect(upsertSpy).toHaveBeenCalledWith(
      eventoPassado.id,
      'user-2',
      5,
      'Mudei de ideia, foi ótimo!'
    );
    expect(notificarSpy).not.toHaveBeenCalled();
    expect(resultado).toEqual({ avaliacao: avaliacaoAtualizada, criada: false });
  });

  // 10. Deve deletar avaliação do próprio usuário
  it('10. Deve deletar avaliação do próprio usuário', async () => {
    jest.spyOn(AvaliacaoRepository.prototype, 'findByEventoEUsuario').mockResolvedValue({
      id: 'aval-1',
      eventoId: eventoPassado.id,
      usuarioId: 'user-2',
      nota: 4,
    } as any);

    const deleteSpy = jest
      .spyOn(AvaliacaoRepository.prototype, 'delete')
      .mockResolvedValue(undefined);

    await avaliacaoService.excluirMinha(eventoPassado.id, 'user-2');

    expect(deleteSpy).toHaveBeenCalledWith('aval-1');
  });
});