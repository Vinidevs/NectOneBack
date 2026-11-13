import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { DashboardService } from '../services/dashboard.service';
import { usuarioLogado, validar } from '../utils/validar';

const service = new DashboardService();

const dashboardQuerySchema = z.object({
  // Janela do gráfico de inscrições por dia.
  dias: z.coerce
    .number()
    .int()
    .refine((valor) => [7, 30, 90].includes(valor), 'Use 7, 30 ou 90 dias.')
    .optional()
    .default(30),
});

export class DashboardController {
  async show(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { dias } = validar(dashboardQuerySchema, req.query);
      res.status(200).json(await service.obter(usuarioLogado(req), dias));
    } catch (error) {
      next(error);
    }
  }
}
