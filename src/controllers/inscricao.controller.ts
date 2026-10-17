import { Request, Response, NextFunction } from 'express';
import { InscricaoService } from '../services/inscricao.service';
import { AppError } from '../errors/AppError';

const inscricaoService = new InscricaoService();

export class InscricaoController {
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // Garante que o ID extraído da URL é uma string (e não um array/undefined)
      const { id } = req.params;
      const eventoId = Array.isArray(id) ? id[0] : id;

      if (!eventoId) {
        throw new AppError('ID do evento inválido', 400);
      }

      const usuarioId = req.user?.id;
      if (!usuarioId) {
        throw new AppError('Utilizador não autenticado', 401);
      }

      const inscricao = await inscricaoService.register(usuarioId, eventoId);

      res.status(201).json({
        message: 'Inscrição realizada com sucesso',
        inscricao,
      });
    } catch (error) {
      next(error);
    }
  }
}