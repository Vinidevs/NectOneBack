import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ComunidadeService } from '../services/comunidade.service';
import { AppError } from '../errors/AppError';
import {
  comunidadeIdParamSchema,
  paginacaoQuerySchema,
  listComunidadesQuerySchema,
  createComunidadeSchema,
  updateComunidadeSchema,
} from '../validators/comunidade.validator';

const service = new ComunidadeService();

function validar<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError('Erro de validação', 400, result.error.flatten().fieldErrors);
  return result.data;
}

function usuarioLogado(req: Request): string {
  const id = req.user?.id;
  if (!id) throw new AppError('Utilizador não autenticado', 401);
  return id;
}

export class ComunidadeController {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const data = validar(createComunidadeSchema, req.body);
      const result = await service.create(usuarioLogado(req), data);
      res.status(201).json(result);
    } catch (error) { next(error); }
  }

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const { page, pageSize, search } = validar(listComunidadesQuerySchema, req.query);
      const result = await service.list(page, pageSize, search || undefined, req.user?.id);
      res.status(200).json(result);
    } catch (error) { next(error); }
  }

  async show(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = validar(comunidadeIdParamSchema, req.params);
      const result = await service.getById(id, req.user?.id);
      res.status(200).json(result);
    } catch (error) { next(error); }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = validar(comunidadeIdParamSchema, req.params);
      const data = validar(updateComunidadeSchema, req.body);
      const result = await service.update(id, usuarioLogado(req), data);
      res.status(200).json(result);
    } catch (error) { next(error); }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = validar(comunidadeIdParamSchema, req.params);
      await service.delete(id, usuarioLogado(req));
      res.status(204).send();
    } catch (error) { next(error); }
  }

  async follow(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = validar(comunidadeIdParamSchema, req.params);
      await service.follow(id, usuarioLogado(req));
      res.status(201).send();
    } catch (error) { next(error); }
  }

  async unfollow(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = validar(comunidadeIdParamSchema, req.params);
      await service.unfollow(id, usuarioLogado(req));
      res.status(204).send();
    } catch (error) { next(error); }
  }

  async mine(req: Request, res: Response, next: NextFunction) {
    try {
      const { page, pageSize } = validar(paginacaoQuerySchema, req.query);
      const result = await service.listMine(usuarioLogado(req), page, pageSize);
      res.status(200).json(result);
    } catch (error) { next(error); }
  }

  async following(req: Request, res: Response, next: NextFunction) {
    try {
      const { page, pageSize } = validar(paginacaoQuerySchema, req.query);
      const result = await service.listFollowing(usuarioLogado(req), page, pageSize);
      res.status(200).json(result);
    } catch (error) { next(error); }
  }

  async followers(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = validar(comunidadeIdParamSchema, req.params);
      const { page, pageSize } = validar(paginacaoQuerySchema, req.query);
      const result = await service.listSeguidores(id, usuarioLogado(req), page, pageSize);
      res.status(200).json(result);
    } catch (error) { next(error); }
  }
}
