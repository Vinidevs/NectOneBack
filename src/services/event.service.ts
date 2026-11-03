import { EventRepository } from '../repositories/event.repository';
import { InscricaoRepository } from '../repositories/inscricao.repository';
import { AppError } from '../errors/AppError';
import { ComunidadeRepository } from '../repositories/comunidade.repository';

export interface CreateEventDTO {
  titulo: string;
  descricao: string;
  categoria: string;
  dataHora: Date | string;
  local: string;
  endereco?: string;
  capacidade?: number;
  imagemCapa?: string | null;
  gratuito?: boolean;
  preco?: number;
  tags?: string[];
  status?: string;
  comunidadeId?: string | null;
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
export function serializeEvento<T extends { preco?: unknown } | null>(evento: T) {
  if (!evento) return evento;

  const preco = (evento as { preco?: unknown }).preco;
  return {
    ...evento,
    preco: preco === null || preco === undefined ? null : Number(preco),
  };
}

export class EventService {
  private eventRepository: EventRepository;
  private inscricaoRepository: InscricaoRepository;

  constructor() {
    this.eventRepository = new EventRepository();
    this.inscricaoRepository = new InscricaoRepository();
  }

  async createEvent(data: CreateEventDTO) {
    if (!data.titulo || !data.descricao || !data.dataHora || !data.local) {
      throw new AppError('Campos obrigatórios ausentes', 400);
    }

    if (data.comunidadeId) {
      await this.assertComunidadeDoOrganizador(data.comunidadeId, data.organizadorId);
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
      comunidade: data.comunidadeId ? { connect: { id: data.comunidadeId } } : undefined,
      organizador: {
        connect: { id: data.organizadorId },
      },
    });

    return serializeEvento(evento);
  }

  /**
   * `usuarioId` vem do optionalAuthMiddleware: com alguém logado, a resposta diz
   * se essa pessoa já está inscrita, para o botão do detalhe saber o que mostrar.
   * O dono abrindo o próprio evento (página de gestão, edição) não conta visualização.
   */
  async getEventById(id: string, usuarioId?: string) {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    if (event.organizadorId !== usuarioId) {
      await this.eventRepository.incrementViews(id);
    }

    const [updated, inscritos, minhaInscricao] = await Promise.all([
      this.eventRepository.findById(id),
      this.inscricaoRepository.countConfirmadas(id),
      usuarioId ? this.inscricaoRepository.findByEventoEUsuario(id, usuarioId) : null,
    ]);

    return {
      ...serializeEvento(updated!),
      inscritos,
      vagasRestantes:
        event.capacidade === null ? null : Math.max(event.capacidade - inscritos, 0),
      isRegistered: minhaInscricao?.status === 'CONFIRMADA',
    };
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

    if (data.comunidadeId !== undefined) {
      if (data.comunidadeId) {
        await this.assertComunidadeDoOrganizador(data.comunidadeId, event.organizadorId);
      }
      // null desvincula o evento da comunidade.
      updateData.comunidadeId = data.comunidadeId;
    }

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

  /** Comunidade inexistente é erro de campo (400); de outro organizador, 403. */
  private async assertComunidadeDoOrganizador(comunidadeId: string, organizadorId: string) {
    const comunidade = await new ComunidadeRepository().findById(comunidadeId);
    if (!comunidade) {
      throw new AppError('Erro de validação', 400, { comunidadeId: ['Comunidade não encontrada'] });
    }
    if (comunidade.organizadorId !== organizadorId) {
      throw new AppError('Você não é o organizador desta comunidade', 403);
    }
  }
}
