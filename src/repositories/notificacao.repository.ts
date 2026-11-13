import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface NovaNotificacao {
  tipo: string;
  titulo: string;
  mensagem: string;
  link?: string | null;
}

export class NotificacaoRepository {
  async createMany(usuarioIds: string[], dados: NovaNotificacao) {
    if (usuarioIds.length === 0) return { count: 0 };
    return prisma.notificacao.createMany({
      data: usuarioIds.map((usuarioId) => ({ usuarioId, ...dados })),
    });
  }

  async findByUsuario(usuarioId: string, page: number, pageSize: number, apenasNaoLidas: boolean) {
    const where: Prisma.NotificacaoWhereInput = { usuarioId };
    if (apenasNaoLidas) where.lidaEm = null;

    const [data, total, naoLidas] = await Promise.all([
      prisma.notificacao.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.notificacao.count({ where }),
      this.countNaoLidas(usuarioId),
    ]);

    return { data, page, pageSize, total, totalPages: Math.ceil(total / pageSize), naoLidas };
  }

  async countNaoLidas(usuarioId: string) {
    return prisma.notificacao.count({ where: { usuarioId, lidaEm: null } });
  }

  async findById(id: string) {
    return prisma.notificacao.findUnique({ where: { id } });
  }

  async marcarLida(id: string) {
    return prisma.notificacao.update({ where: { id }, data: { lidaEm: new Date() } });
  }

  async marcarTodasLidas(usuarioId: string) {
    return prisma.notificacao.updateMany({
      where: { usuarioId, lidaEm: null },
      data: { lidaEm: new Date() },
    });
  }

  async delete(id: string) {
    await prisma.notificacao.delete({ where: { id } });
  }
}
