import { prisma } from '../config/prisma';
import { Prisma } from '@prisma/client';

const organizadorPublico = { select: { id: true, name: true, email: true } } as const;

function paginar(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

function pagina<T>(data: T[], total: number, page: number, pageSize: number) {
  return { data, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

export class ComunidadeRepository {
  async create(data: Prisma.ComunidadeUncheckedCreateInput) {
    return prisma.comunidade.create({ data, include: { organizador: organizadorPublico } });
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

  async update(id: string, data: Prisma.ComunidadeUpdateInput) {
    return prisma.comunidade.update({
      where: { id },
      data,
      include: { organizador: organizadorPublico },
    });
  }

  async delete(id: string) {
    await prisma.comunidade.delete({ where: { id } });
  }

  /**
   * Listagem pública. Com `usuarioId`, traz junto o vínculo de seguidor daquele
   * usuário (no máximo um, pelo @@unique) para calcular o isFollowing sem uma
   * consulta por item.
   */
  async findAll(page: number, pageSize: number, search?: string, usuarioId?: string) {
    const where: Prisma.ComunidadeWhereInput = search
      ? { nome: { contains: search, mode: 'insensitive' } }
      : {};

    const [comunidades, total] = await Promise.all([
      prisma.comunidade.findMany({
        where,
        ...paginar(page, pageSize),
        orderBy: { createdAt: 'desc' },
        include: {
          organizador: organizadorPublico,
          _count: { select: { seguidores: true } },
          seguidores: { where: { usuarioId: usuarioId ?? '' }, select: { id: true } },
        },
      }),
      prisma.comunidade.count({ where }),
    ]);

    return pagina(comunidades, total, page, pageSize);
  }

  async findByOrganizadorId(organizadorId: string, page: number, pageSize: number) {
    const where = { organizadorId };
    const [data, total] = await Promise.all([
      prisma.comunidade.findMany({
        where,
        ...paginar(page, pageSize),
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { seguidores: true } } },
      }),
      prisma.comunidade.count({ where }),
    ]);
    return pagina(data, total, page, pageSize);
  }

  async findProximosEventos(comunidadeId: string) {
    return prisma.evento.findMany({
      where: { comunidadeId, dataHora: { gte: new Date() }, status: 'published' },
      take: 3,
      orderBy: { dataHora: 'asc' },
      include: { organizador: organizadorPublico },
    });
  }

  async findSeguidoresIds(comunidadeId: string): Promise<string[]> {
    const seguidores = await prisma.comunidadeSeguidor.findMany({
      where: { comunidadeId },
      select: { usuarioId: true },
    });
    return seguidores.map((s) => s.usuarioId);
  }

  async isFollowing(comunidadeId: string, usuarioId: string) {
    const seguidor = await prisma.comunidadeSeguidor.findUnique({
      where: { comunidadeId_usuarioId: { comunidadeId, usuarioId } },
    });
    return !!seguidor;
  }

  async follow(comunidadeId: string, usuarioId: string) {
    return prisma.comunidadeSeguidor.create({ data: { comunidadeId, usuarioId } });
  }

  async unfollow(comunidadeId: string, usuarioId: string) {
    await prisma.comunidadeSeguidor.delete({
      where: { comunidadeId_usuarioId: { comunidadeId, usuarioId } },
    });
  }

  async findSeguidores(comunidadeId: string, page: number, pageSize: number) {
    const where = { comunidadeId };
    const [data, total] = await Promise.all([
      prisma.comunidadeSeguidor.findMany({
        where,
        ...paginar(page, pageSize),
        include: { usuario: organizadorPublico },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.comunidadeSeguidor.count({ where }),
    ]);
    return pagina(data.map((d) => d.usuario), total, page, pageSize);
  }

  async findFollowingByUser(usuarioId: string, page: number, pageSize: number) {
    const where = { usuarioId };
    const [data, total] = await Promise.all([
      prisma.comunidadeSeguidor.findMany({
        where,
        ...paginar(page, pageSize),
        include: {
          comunidade: {
            include: {
              organizador: organizadorPublico,
              _count: { select: { seguidores: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.comunidadeSeguidor.count({ where }),
    ]);
    return pagina(data.map((d) => d.comunidade), total, page, pageSize);
  }
}
