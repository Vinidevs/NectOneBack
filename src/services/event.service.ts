import { EventRepository } from '../repositories/event.repository';
import { AppError } from '../errors/AppError';

export interface CreateEventDTO {
  titulo: string;
  descricao: string;
  categoria: string;
  dataHora: Date | string;
  local: string;
  endereco?: string;
  capacidade?: number;
  imagemCapa?: string;
  gratuito?: boolean;
  preco?: number;
  tags?: string[];
  status?: string;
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

/**
 * `preco` é Decimal no Prisma, que serializa como string no JSON. A API expõe
 * número para o front não precisar converter em todo lugar que lê o valor.
 */
function serializeEvento<T extends { preco?: unknown } | null>(evento: T) {
  if (!evento) return evento;

  const preco = (evento as { preco?: unknown }).preco;
  return {
    ...evento,
    preco: preco === null || preco === undefined ? null : Number(preco),
  };
}

export class EventService {
  private eventRepository: EventRepository;

  constructor() {
    this.eventRepository = new EventRepository();
  }

  async createEvent(data: CreateEventDTO) {
    if (!data.titulo || !data.descricao || !data.dataHora || !data.local) {
      throw new AppError('Campos obrigatórios ausentes', 400);
    }

    const gratuito = data.gratuito ?? false;

    const evento = await this.eventRepository.create({
      titulo: data.titulo,
      descricao: data.descricao,
      categoria: data.categoria,
      dataHora: new Date(data.dataHora),
      local: data.local,
      endereco: data.endereco,
      capacidade: data.capacidade,
      imagemCapa: data.imagemCapa,
      gratuito,
      preco: gratuito ? null : data.preco,
      tags: data.tags ?? [],
      status: data.status ?? 'published',
      organizador: {
        connect: { id: data.organizadorId },
      },
    });

    return serializeEvento(evento);
  }

  async getEventById(id: string) {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    await this.eventRepository.incrementViews(id);

    const updated = await this.eventRepository.findById(id);
    return serializeEvento(updated!);
  }

  async listEvents(filters: ListEventsDTO = {}) {
    const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
    const pageSize = Number(filters.pageSize) > 0 ? Number(filters.pageSize) : 10;

    const result = await this.eventRepository.findAll({
      page,
      pageSize,
      // Listagem pública nunca mostra rascunho — só o dono vê, em /events/mine.
      status: 'published',
      categoria: filters.categoria,
      dataHora: filters.dataHora,
      dataInicio: filters.dataInicio,
      dataFim: filters.dataFim,
      local: filters.local,
      titulo: filters.titulo,
      search: filters.search,
    });

    return { ...result, data: result.data.map(serializeEvento) };
  }

  async listMyEvents(organizadorId: string, filters: ListEventsDTO = {}) {
    const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
    const pageSize = Number(filters.pageSize) > 0 ? Number(filters.pageSize) : 10;

    const result = await this.eventRepository.findAll({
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

    return { ...result, data: result.data.map(serializeEvento) };
  }

  async updateEvent(id: string, data: Partial<CreateEventDTO>) {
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
    if (data.endereco !== undefined) updateData.endereco = data.endereco;
    if (data.capacidade !== undefined) updateData.capacidade = data.capacidade;
    if (data.imagemCapa !== undefined) updateData.imagemCapa = data.imagemCapa;
    if (data.tags !== undefined) updateData.tags = data.tags;
    if (data.status !== undefined) updateData.status = data.status;

    // Virar gratuito zera o preço; o par anda junto para o registro não ficar
    // com "gratuito = true" e um valor antigo pendurado.
    if (data.gratuito !== undefined) {
      updateData.gratuito = data.gratuito;
      if (data.gratuito) updateData.preco = null;
    }
    if (data.preco !== undefined && !updateData.gratuito) {
      updateData.preco = data.preco;
    }

    const atualizado = await this.eventRepository.update(id, updateData);
    return serializeEvento(atualizado);
  }

  async deleteEvent(id: string): Promise<void> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    await this.eventRepository.delete(id);
  }
}
