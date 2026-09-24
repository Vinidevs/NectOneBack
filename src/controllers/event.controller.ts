import { Request, Response } from 'express';
import { EventService } from '../services/event.service';
import { createEventSchema } from '../validators/event.validator';

const eventService = new EventService();

export class EventController {
  async create(req: Request, res: Response): Promise<Response> {
    try {
      // 1. Validar dados de entrada com o Zod
      const validationResult = createEventSchema.safeParse(req.body);
      if (!validationResult.success) {
        return res.status(400).json({ 
          message: 'Erro de validação.', 
          errors: validationResult.error.format() 
        });
      }

      // 2. Obter o ID do organizador autenticado
      const organizadorId = req.user?.id || (req as any).userId;
      if (!organizadorId) {
        return res.status(401).json({ message: 'Utilizador não autenticado.' });
      }

      // 3. Criar o evento utilizando os dados validados e o ID do organizador logado
      const event = await eventService.createEvent({
        ...validationResult.data,
        organizadorId,
      });

      return res.status(201).json(event);
    } catch (error: any) {
      return res.status(400).json({ message: error.message || 'Erro ao criar evento.' });
    }
  }

  async show(req: Request, res: Response): Promise<Response> {
    try {
      const { id } = req.params;
      const eventId = Array.isArray(id) ? id[0] : id;
      const event = await eventService.getEventById(eventId);
      return res.status(200).json(event);
    } catch (error: any) {
      return res.status(404).json({ message: error.message || 'Evento não encontrado.' });
    }
  }

  async index(req: Request, res: Response): Promise<Response> {
    try {
      const { page, pageSize, categoria, dataHora, local, titulo } = req.query;

      const result = await eventService.listEvents({
        page: page as string,
        pageSize: pageSize as string,
        categoria: categoria as string,
        dataHora: dataHora as string,
        local: local as string,
        titulo: titulo as string,
      });

      return res.status(200).json(result);
    } catch (error: any) {
      return res.status(500).json({ message: error.message || 'Erro ao listar eventos.' });
    }
  }
}