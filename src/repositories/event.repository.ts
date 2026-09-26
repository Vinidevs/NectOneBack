import { Evento, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

interface FindAllEventsParams {
  page: number;
  pageSize: number;
  categoria?: string;
  dataHora?: string;
  local?: string;
  titulo?: string;
  organizadorId?: string;
}

export class EventRepository {
  async create(data: Prisma.EventoCreateInput): Promise<Evento> {
    return await prisma.evento.create({
      data,
    });
  }

  async findById(id: string): Promise<Evento | null> {
    return await prisma.evento.findUnique({
      where: { id },
      include: {
        organizador: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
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
    local,
    titulo,
    organizadorId,
  }: FindAllEventsParams) {
    const skip = (page - 1) * pageSize;
    const take = pageSize;

    const where: Prisma.EventoWhereInput = {};

    if (organizadorId) {
      where.organizadorId = organizadorId;
    }

    if (categoria) {
      where.categoria = { contains: categoria, mode: 'insensitive' };
    }

    if (local) {
      where.local = { contains: local, mode: 'insensitive' };
    }

    if (titulo) {
      where.titulo = { contains: titulo, mode: 'insensitive' };
    }

    if (dataHora) {
      const startOfDay = new Date(dataHora);
      startOfDay.setUTCHours(0, 0, 0, 0);
      const endOfDay = new Date(dataHora);
      endOfDay.setUTCHours(23, 59, 59, 999);

      where.dataHora = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    const [events, total] = await Promise.all([
      prisma.evento.findMany({
        skip,
        take,
        where,
        include: {
          organizador: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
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

  async update(id: string, data: Prisma.EventoUpdateInput): Promise<Evento> {
    return await prisma.evento.update({
      where: { id },
      data,
    });
  }

  async delete(id: string): Promise<Evento> {
    return await prisma.evento.delete({
      where: { id },
    });
  }
}