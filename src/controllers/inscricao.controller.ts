import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { InscricaoService } from '../services/inscricao.service';
import { AppError } from '../errors/AppError';
import {
  eventoIdParamSchema,
  minhasInscricoesQuerySchema,
  participantesQuerySchema,
} from '../validators/inscricao.validator';

const inscricaoService = new InscricaoService();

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
      const inscricao = await inscricaoService.inscrever(id, usuarioLogado(req));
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
      const { page, pageSize } = validar(participantesQuerySchema, req.query);
      const result = await inscricaoService.listarParticipantes(id, page, pageSize);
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
}
