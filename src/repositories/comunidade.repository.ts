import { prisma } from '../config/prisma';
import { Prisma } from '@prisma/client';

// Adicionado o 'as const' para o TypeScript não reclamar na hora do include
const organizadorPublico = { select: { id: true, name: true, email: true } } as const;

export class ComunidadeRepository {
  async create(data: Prisma.ComunidadeUncheckedCreateInput) {
    return prisma.comunidade.create({ data });
  }

  async findById(id: string) {
    return prisma.comunidade.findUnique({
      where: { id },
      include: {
        organizador: organizadorPublico,
        _count: { select: { seguidores: true } },
      },
    });
  }

  async findByOrganizadorId(organizadorId: string, page: number, pageSize: number) {
    const where = { organizadorId };
    const [data, total] = await Promise.all([
      prisma.comunidade.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.comunidade.count({ where }),
    ]);
    return { data, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async findProximosEventos(comunidadeId: string) {
    return prisma.evento.findMany({
      where: { comunidadeId, dataHora: { gte: new Date() }, status: 'published' },
      take: 3,
      orderBy: { dataHora: 'asc' },
      include: { organizador: organizadorPublico },
    });
  }

  async isFollowing(comunidadeId: string, usuarioId: string) {
    const seguidor = await prisma.seguidorComunidade.findUnique({
      where: { comunidadeId_usuarioId: { comunidadeId, usuarioId } },
    });
    return !!seguidor;
  }

  async follow(comunidadeId: string, usuarioId: string) {
    return prisma.seguidorComunidade.create({
      data: { comunidadeId, usuarioId },
    });
  }

  async unfollow(comunidadeId: string, usuarioId: string) {
    return prisma.seguidorComunidade.delete({
      where: { comunidadeId_usuarioId: { comunidadeId, usuarioId } },
    });
  }

  async findSeguidores(comunidadeId: string, page: number, pageSize: number) {
    const where = { comunidadeId };
    const [data, total] = await Promise.all([
      prisma.seguidorComunidade.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { usuario: organizadorPublico },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.seguidorComunidade.count({ where }),
    ]);
    return {
      data: data.map((d) => d.usuario),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async findFollowingByUser(usuarioId: string, page: number, pageSize: number) {
    const where = { usuarioId };
    const [data, total] = await Promise.all([
      prisma.seguidorComunidade.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { comunidade: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.seguidorComunidade.count({ where }),
    ]);
    return {
      data: data.map((d) => d.comunidade),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }
}