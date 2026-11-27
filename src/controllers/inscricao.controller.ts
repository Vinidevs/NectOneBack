import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { InscricaoService } from '../services/inscricao.service';
import { ListaEsperaService } from '../services/listaEspera.service';
import { AppError } from '../errors/AppError';
import {
  checkinSchema,
  desfazerCheckinParamsSchema,
  eventoIdParamSchema,
  inscricaoBodySchema,
  minhasInscricoesQuerySchema,
  participantesQuerySchema,
} from '../validators/inscricao.validator';

const inscricaoService = new InscricaoService();
const listaEspera = new ListaEsperaService();

function validar<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new AppError('Erro de validação', 400, result.error.flatten().fieldErrors);
  }
  return result.data;
}

function usuarioLogado(req: Request): string {
  const usuarioId = req.user?.id;
  if (!usuarioId) throw new AppError('Utilizador não autenticado', 401);
  return usuarioId;
}

export class InscricaoController {
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      const { cpf } = validar(inscricaoBodySchema, req.body ?? {});
      const inscricao = await inscricaoService.inscrever(id, usuarioLogado(req), cpf);
      res.status(201).json(inscricao);
    } catch (error) {
      next(error);
    }
  }

  async cancel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      await inscricaoService.cancelar(id, usuarioLogado(req));
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  async participants(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      const { page, pageSize, busca } = validar(participantesQuerySchema, req.query);
      const result = await inscricaoService.listarParticipantes(id, page, pageSize, busca || undefined);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async mine(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filtros = validar(minhasInscricoesQuerySchema, req.query);
      const result = await inscricaoService.listarMinhasInscricoes(usuarioLogado(req), filtros);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async checkin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      const dados = validar(checkinSchema, req.body);
      res.status(200).json(await inscricaoService.checkin(id, dados));
    } catch (error) {
      next(error);
    }
  }

  async undoCheckin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, inscricaoId } = validar(desfazerCheckinParamsSchema, req.params);
      res.status(200).json(await inscricaoService.desfazerCheckin(id, inscricaoId));
    } catch (error) {
      next(error);
    }
  }

  async joinWaitlist(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      res.status(201).json(await listaEspera.entrar(id, usuarioLogado(req)));
    } catch (error) {
      next(error);
    }
  }

  async leaveWaitlist(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      await listaEspera.sair(id, usuarioLogado(req));
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
}
