import { Request, Response, NextFunction } from 'express';
import { InscricaoService } from '../services/inscricao.service';
import { AppError } from '../errors/AppError';

const inscricaoService = new InscricaoService();

export class InscricaoController {
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const eventoId = Array.isArray(id) ? id[0] : id;
      const usuarioId = req.user?.id;
      if (!eventoId) throw new AppError('ID do evento inválido', 400);
      if (!usuarioId) throw new AppError('Utilizador não autenticado', 401);

      const inscricao = await inscricaoService.register(usuarioId, eventoId);
      res.status(201).json({ message: 'Inscrição realizada com sucesso', inscricao });
    } catch (error) { next(error); }
  }

  async cancel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const eventoId = Array.isArray(id) ? id[0] : id;
      const usuarioId = req.user?.id;
      if (!eventoId) throw new AppError('ID do evento inválido', 400);
      if (!usuarioId) throw new AppError('Utilizador não autenticado', 401);

      await inscricaoService.cancel(usuarioId, eventoId);
      res.status(204).send();
    } catch (error) { next(error); }
  }

  async participants(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const eventoId = Array.isArray(id) ? id[0] : id;
      if (!eventoId) throw new AppError('ID do evento inválido', 400);

      const { page, pageSize } = req.query;
      const result = await inscricaoService.listParticipants(
        eventoId,
        Number(page) > 0 ? Number(page) : 1,
        Number(pageSize) > 0 ? Number(pageSize) : 10
      );
      res.status(200).json(result);
    } catch (error) { next(error); }
  }

  async myRegistrations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const usuarioId = req.user?.id;
      if (!usuarioId) throw new AppError('Utilizador não autenticado', 401);

      const { page, pageSize, status } = req.query;
      const result = await inscricaoService.listMyRegistrations(
        usuarioId,
        Number(page) > 0 ? Number(page) : 1,
        Number(pageSize) > 0 ? Number(pageSize) : 10,
        status as string
      );
      res.status(200).json(result);
    } catch (error) { next(error); }
  }
}