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
}

const organizadorPublico = { select: { id: true, name: true, email: true } } as const;
const comunidadePublica = { select: { id: true, nome: true } } as const; // <-- Adicionado

export class EventRepository {
  async create(data: Prisma.EventoCreateInput) {
    return await prisma.evento.create({
      data,
      include: {
        organizador: organizadorPublico,
        comunidade: comunidadePublica, // <-- Adicionado
      },
    });
  }

  async findById(id: string) {
    return await prisma.evento.findUnique({
      where: { id },
      include: {
        organizador: organizadorPublico,
        comunidade: comunidadePublica, // <-- Adicionado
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

    const where: Prisma.EventoWhereInput =
      andConditions.length > 0 ? { AND: andConditions } : {};

    const [events, total] = await Promise.all([
      prisma.evento.findMany({
        skip,
        take,
        where,
        include: {
          organizador: organizadorPublico,
          comunidade: comunidadePublica, // <-- Adicionado
        },
        orderBy: { dataHora: 'asc' },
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

  async update(id: string, data: Prisma.EventoUpdateInput) {
    return await prisma.evento.update({
      where: { id },
      data,
      include: {
        organizador: organizadorPublico,
        comunidade: comunidadePublica, // <-- Adicionado
      },
    });
  }

  async delete(id: string): Promise<Evento> {
    return await prisma.evento.delete({
      where: { id },
    });
  }
}