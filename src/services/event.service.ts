import { EventRepository } from '../repositories/event.repository';
import { Evento } from '@prisma/client';

export interface CreateEventDTO {
  titulo: string;
  descricao: string;
  categoria: string;
  dataHora: Date | string;
  local: string;
  capacidade?: number;
  imagemCapa?: string;
  organizadorId: string;
}

export interface ListEventsDTO {
  page?: string | number;
  pageSize?: string | number;
  categoria?: string;
  dataHora?: string;
  local?: string;
  titulo?: string;
}

export class EventService {
  private eventRepository: EventRepository;

  constructor() {
    this.eventRepository = new EventRepository();
  }

  async createEvent(data: CreateEventDTO): Promise<Evento> {
    if (!data.titulo || !data.descricao || !data.dataHora || !data.local) {
      throw new Error('Campos obrigatórios ausentes.');
    }

    return await this.eventRepository.create({
      titulo: data.titulo,
      descricao: data.descricao,
      categoria: data.categoria,
      dataHora: new Date(data.dataHora),
      local: data.local,
      capacidade: data.capacidade,
      imagemCapa: data.imagemCapa,
      organizador: {
        connect: { id: data.organizadorId },
      },
    });
  }

  async getEventById(id: string): Promise<Evento> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new Error('Evento não encontrado.');
    }
    return event;
  }

    async listEvents(filters: ListEventsDTO = {}) {
        const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
        const pageSize = Number(filters.pageSize) > 0 ? Number(filters.pageSize) : 10;

        return await this.eventRepository.findAll({
        page,
        pageSize,
        categoria: filters.categoria,
        dataHora: filters.dataHora,
        local: filters.local,
        titulo: filters.titulo,
        });
    }
}