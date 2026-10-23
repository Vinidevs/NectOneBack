import { Request, Response, NextFunction } from 'express';
import { ComunidadeService } from '../services/comunidade.service';
import { createComunidadeSchema, updateComunidadeSchema } from '../validators/comunidade.validator';
import { AppError } from '../errors/AppError';

const comunidadeService = new ComunidadeService();

export class ComunidadeController {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const validation = createComunidadeSchema.safeParse(req.body);
      
      if (!validation.success) {
        res.status(400).json({
          message: 'Erros de validação',
          issues: validation.error.format()
        });
        return;
      }

      const usuarioId = req.user?.id || (req as any).userId;
      const comunidade = await comunidadeService.create(validation.data, usuarioId);

      res.status(201).json(comunidade);
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      const validation = updateComunidadeSchema.safeParse(req.body);

      if (!validation.success) {
        res.status(400).json({
          message: 'Erros de validação',
          issues: validation.error.format()
        });
        return;
      }

      const comunidadeAtualizada = await comunidadeService.update(id, validation.data);
      res.status(200).json(comunidadeAtualizada);
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      await comunidadeService.delete(id);
      
      res.status(204).send(); // Exclusão com sucesso (sem conteúdo)
    } catch (error) {
      next(error);
    }
  }

  async seguir(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const usuarioId = req.user?.id || (req as any).userId;

      if (!usuarioId) {
        throw new AppError('Utilizador não autenticado.', 401);
      }

      const seguidor = await comunidadeService.seguir(id, usuarioId);
      
      res.status(201).json({
        message: 'Comunidade seguida com sucesso.',
        seguidor,
      });
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const pageSize = parseInt(req.query.pageSize as string) || 10;
      const search = req.query.search as string | undefined;
      
      // optionalAuthMiddleware deve popular isto se o token for válido
      const usuarioId = req.user?.id || (req as any).userId; 

      const result = await comunidadeService.listAll(page, pageSize, search, usuarioId);

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
}