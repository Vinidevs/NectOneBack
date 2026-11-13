import { Request, Response, NextFunction } from 'express';
import { EventService } from '../services/event.service';
import { RecomendacaoService } from '../services/recomendacao.service';
import { lerCoordenadas } from '../utils/geo';
import { AppError } from '../errors/AppError';
import { createEventSchema, updateEventSchema } from '../validators/event.validator';
const eventService = new EventService();
const recomendacaoService = new RecomendacaoService();

export class EventController {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validationResult = createEventSchema.safeParse(req.body);
      if (!validationResult.success) {
        throw new AppError(
          'Erro de validação',
          400,
          validationResult.error.flatten().fieldErrors,
        );
      }

      const organizadorId = req.user?.id;
      if (!organizadorId) {
        throw new AppError('Utilizador não autenticado', 401);
      }

      const event = await eventService.createEvent({
        ...validationResult.data,
        organizadorId,
      });

      res.status(201).json(event);
    } catch (error) {
      next(error);
    }
  }

  async show(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const eventId = Array.isArray(id) ? id[0] : id;
      const event = await eventService.getEventById(eventId, req.user?.id);
      res.status(200).json(event);
    } catch (error) {
      next(error);
    }
  }

  async index(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // Todos os filtros chegam como texto da query string; o service interpreta.
      const texto = (valor: unknown) => (typeof valor === 'string' ? valor : undefined);
      const q = req.query;
      const result = await eventService.listEvents({
        page: texto(q.page),
        pageSize: texto(q.pageSize),
        categoria: texto(q.categoria),
        dataHora: texto(q.dataHora),
        dataInicio: texto(q.dataInicio),
        dataFim: texto(q.dataFim),
        local: texto(q.local),
        titulo: texto(q.titulo),
        search: texto(q.search),
        periodo: texto(q.periodo),
        lat: texto(q.lat),
        lng: texto(q.lng),
        raioKm: texto(q.raioKm),
        ordenar: texto(q.ordenar),
        gratuito: texto(q.gratuito),
        comVagas: texto(q.comVagas),
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async recomendados(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const limite = Math.min(Math.max(Number(req.query.limite) || 8, 1), 20);
      const origem = lerCoordenadas(req.query.lat, req.query.lng);
      res.status(200).json(await recomendacaoService.recomendar(req.user?.id, origem, limite));
    } catch (error) {
      next(error);
    }
  }

  async locais(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await eventService.listLocais());
    } catch (error) {
      next(error);
    }
  }

  async mine(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const organizadorId = req.user?.id;
    if (!organizadorId) {
      throw new AppError('Utilizador não autenticado', 401);
    }

    const { page, pageSize, categoria, dataHora, dataInicio, dataFim, local, titulo, search, periodo } =
      req.query;

    const result = await eventService.listMyEvents(organizadorId, {
      page: page as string,
      pageSize: pageSize as string,
      categoria: categoria as string,
      dataHora: dataHora as string,
      dataInicio: dataInicio as string,
      dataFim: dataFim as string,
      local: local as string,
      titulo: titulo as string,
      search: search as string,
      periodo: periodo as string,
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const eventId = Array.isArray(id) ? id[0] : id;

      const validationResult = updateEventSchema.safeParse(req.body);
      if (!validationResult.success) {
        throw new AppError(
          'Erro de validação',
          400,
          validationResult.error.flatten().fieldErrors,
        );
      }

      const event = await eventService.updateEvent(eventId, validationResult.data);

      res.status(200).json(event);
    } catch (error) {
      next(error);
    }
  }

    async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const eventId = Array.isArray(id) ? id[0] : id;

      await eventService.deleteEvent(eventId);

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
}