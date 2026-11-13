import { Evento, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

interface FindAllEventsParams {
  page: number;
  pageSize: number;
  categoria?: string;
  dataHora?: string;
  dataInicio?: string;
  dataFim?: string;
  local?: string;
  titulo?: string;
  search?: string;
  organizadorId?: string;
  status?: string;
  /** futuros = a partir de agora (mais próximo primeiro); passados = já aconteceram (mais recente primeiro). */
  periodo?: 'futuros' | 'passados';
}

const organizadorPublico = { select: { id: true, name: true, email: true } } as const;
const comunidadePublica = { select: { id: true, nome: true } } as const;

export class EventRepository {
  async create(data: Prisma.EventoCreateInput) {
    return await prisma.evento.create({
      data,
      include: {
        organizador: organizadorPublico,
        comunidade: comunidadePublica,
      },
    });
  }

  async findById(id: string) {
    return await prisma.evento.findUnique({
      where: { id },
      include: {
        organizador: organizadorPublico,
        comunidade: comunidadePublica,
      },
    });
  }

  async incrementViews(id: string): Promise<Evento> {
    return await prisma.evento.update({
      where: { id },
      data: {
        contadorVisualizacoes: { increment: 1 },
      },
    });
  }

  async findAll({
    page,
    pageSize,
    categoria,
    dataHora,
    dataInicio,
    dataFim,
    local,
    titulo,
    search,
    organizadorId,
    status,
    periodo,
  }: FindAllEventsParams) {
    const skip = (page - 1) * pageSize;
    const take = pageSize;

    const andConditions: Prisma.EventoWhereInput[] = [];

    if (organizadorId) {
      andConditions.push({ organizadorId });
    }

    if (status) {
      andConditions.push({ status });
    }

    if (categoria) {
      andConditions.push({ categoria: { contains: categoria, mode: 'insensitive' } });
    }

    if (local) {
      andConditions.push({ local: { contains: local, mode: 'insensitive' } });
    }

    if (titulo) {
      andConditions.push({ titulo: { contains: titulo, mode: 'insensitive' } });
    }

    if (search) {
      andConditions.push({
        OR: [
          { titulo: { contains: search, mode: 'insensitive' } },
          { categoria: { contains: search, mode: 'insensitive' } },
          { local: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    if (dataInicio || dataFim) {
      const dataHoraRange: Prisma.DateTimeFilter = {};

      if (dataInicio) {
        const start = new Date(dataInicio);
        start.setUTCHours(0, 0, 0, 0);
        dataHoraRange.gte = start;
      }

      if (dataFim) {
        const end = new Date(dataFim);
        end.setUTCHours(23, 59, 59, 999);
        dataHoraRange.lte = end;
      }

      andConditions.push({ dataHora: dataHoraRange });
    } else if (dataHora) {
      const startOfDay = new Date(dataHora);
      startOfDay.setUTCHours(0, 0, 0, 0);
      const endOfDay = new Date(dataHora);
      endOfDay.setUTCHours(23, 59, 59, 999);

      andConditions.push({ dataHora: { gte: startOfDay, lte: endOfDay } });
    }

    if (periodo === 'futuros') andConditions.push({ dataHora: { gte: new Date() } });
    if (periodo === 'passados') andConditions.push({ dataHora: { lt: new Date() } });

    const where: Prisma.EventoWhereInput =
      andConditions.length > 0 ? { AND: andConditions } : {};

    const [events, total] = await Promise.all([
      prisma.evento.findMany({
        skip,
        take,
        where,
        include: {
          organizador: organizadorPublico,
          comunidade: comunidadePublica,
        },
        orderBy: { dataHora: periodo === 'passados' ? 'desc' : 'asc' },
      }),
      prisma.evento.count({ where }),
    ]);

    return {
      data: events,
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /** Cidades com evento publicado, para o filtro de local da listagem. */
  async findLocais(): Promise<string[]> {
    const linhas = await prisma.evento.findMany({
      where: { status: 'published' },
      distinct: ['local'],
      select: { local: true },
      orderBy: { local: 'asc' },
    });
    return linhas.map((linha) => linha.local);
  }

  /** Inscritos confirmados de vários eventos numa consulta só (cards da listagem). */
  async countInscritosPorEventos(eventoIds: string[]) {
    if (eventoIds.length === 0) return new Map<string, number>();
    const grupos = await prisma.inscricao.groupBy({
      by: ['eventoId'],
      where: { eventoId: { in: eventoIds }, status: 'CONFIRMADA' },
      _count: { _all: true },
    });
    return new Map(grupos.map((g) => [g.eventoId, g._count._all]));
  }

  async update(id: string, data: Prisma.EventoUpdateInput) {
    return await prisma.evento.update({
      where: { id },
      data,
      include: {
        organizador: organizadorPublico,
        comunidade: comunidadePublica,
      },
    });
  }

  async delete(id: string): Promise<Evento> {
    return await prisma.evento.delete({
      where: { id },
    });
  }
}