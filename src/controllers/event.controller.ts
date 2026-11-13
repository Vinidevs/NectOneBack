import { Request, Response, NextFunction } from 'express';
import { EventService } from '../services/event.service';
import { AppError } from '../errors/AppError';
import { createEventSchema, updateEventSchema } from '../validators/event.validator';
const eventService = new EventService();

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
      const { page, pageSize, categoria, dataHora, dataInicio, dataFim, local, titulo, search, periodo } =
        req.query;

      const result = await eventService.listEvents({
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