import { EventRepository } from '../repositories/event.repository';
import { Evento } from '@prisma/client';
import { AppError } from '../errors/AppError';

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
  dataInicio?: string;
  dataFim?: string;
  local?: string;
  titulo?: string;
  search?: string;
}

export class EventService {
  private eventRepository: EventRepository;

  constructor() {
    this.eventRepository = new EventRepository();
  }

  async createEvent(data: CreateEventDTO): Promise<Evento> {
    if (!data.titulo || !data.descricao || !data.dataHora || !data.local) {
      throw new AppError('Campos obrigatórios ausentes', 400);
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
      throw new AppError('Evento não encontrado', 404);
    }

    await this.eventRepository.incrementViews(id);

    const updated = await this.eventRepository.findById(id);
    return updated!;
  }

  async listEvents(filters: ListEventsDTO = {}) {
    const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
    const pageSize = Number(filters.pageSize) > 0 ? Number(filters.pageSize) : 10;

    return await this.eventRepository.findAll({
      page,
      pageSize,
      categoria: filters.categoria,
      dataHora: filters.dataHora,
      dataInicio: filters.dataInicio,
      dataFim: filters.dataFim,
      local: filters.local,
      titulo: filters.titulo,
      search: filters.search,
    });
  }

  async listMyEvents(organizadorId: string, filters: ListEventsDTO = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const pageSize = Number(filters.pageSize) > 0 ? Number(filters.pageSize) : 10;

  return await this.eventRepository.findAll({
    page,
    pageSize,
    organizadorId,
    categoria: filters.categoria,
    dataHora: filters.dataHora,
    dataInicio: filters.dataInicio,
    dataFim: filters.dataFim,
    local: filters.local,
    titulo: filters.titulo,
    search: filters.search,
  });
}

  async updateEvent(id: string, data: Partial<CreateEventDTO>): Promise<Evento> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    

    const updateData: Record<string, unknown> = {};

    if (data.titulo !== undefined) updateData.titulo = data.titulo;
    if (data.descricao !== undefined) updateData.descricao = data.descricao;
    if (data.categoria !== undefined) updateData.categoria = data.categoria;
    if (data.dataHora !== undefined) updateData.dataHora = new Date(data.dataHora);
    if (data.local !== undefined) updateData.local = data.local;
    if (data.capacidade !== undefined) updateData.capacidade = data.capacidade;
    if (data.imagemCapa !== undefined) updateData.imagemCapa = data.imagemCapa;

    return await this.eventRepository.update(id, updateData);
  }

    async deleteEvent(id: string): Promise<void> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    await this.eventRepository.delete(id);
  }
}