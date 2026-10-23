import { Prisma, Comunidade, ComunidadeSeguidor } from '@prisma/client';
import { prisma } from '../config/prisma';

export class ComunidadeRepository {
  async create(data: Prisma.ComunidadeUncheckedCreateInput) {
    return await prisma.comunidade.create({
      data,
      include: { organizador: true }, // Inclui os dados do organizador na resposta (201)
    });
  }

  async findById(id: string): Promise<Comunidade | null> {
    return await prisma.comunidade.findUnique({
      where: { id },
    });
  }

  async update(id: string, data: Prisma.ComunidadeUpdateInput): Promise<Comunidade> {
    return await prisma.comunidade.update({
      where: { id },
      data,
    });
  }

  async delete(id: string): Promise<Comunidade> {
    return await prisma.comunidade.delete({
      where: { id },
    });
  }

  async findSeguidor(comunidadeId: string, usuarioId: string): Promise<ComunidadeSeguidor | null> {
    return await prisma.comunidadeSeguidor.findUnique({
      where: {
        comunidadeId_usuarioId: {
          comunidadeId,
          usuarioId,
        },
      },
    });
  }

  async addSeguidor(comunidadeId: string, usuarioId: string): Promise<ComunidadeSeguidor> {
    return await prisma.comunidadeSeguidor.create({
      data: {
        comunidadeId,
        usuarioId,
      },
    });
  }

  async findAllPaginated(skip: number, take: number, search?: string, usuarioId?: string) {
    const onde = search 
      ? { nome: { contains: search, mode: 'insensitive' as const } } 
      : {};

    const [comunidades, total] = await Promise.all([
      prisma.comunidade.findMany({
        where: onde,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { seguidores: true },
          },
          // Se houver utilizador logado, tenta trazer o registo de seguidor correspondente
          seguidores: usuarioId ? {
            where: { usuarioId },
            select: { id: true }, // Trazemos só o ID para otimizar
          } : false,
        },
      }),
      prisma.comunidade.count({ where: onde }),
    ]);

    return { comunidades, total };
  }
}