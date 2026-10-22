import { Inscricao, Prisma, StatusInscricao } from '@prisma/client';
import { prisma } from '../config/prisma';

const organizadorPublico = {
  select: { id: true, name: true, email: true },
} as const;

interface FindByUserParams {
  usuarioId: string;
  page: number;
  pageSize: number;
  status?: StatusInscricao;
  periodo?: 'futuros' | 'passados';
}

export class InscricaoRepository {
  async findByEventoEUsuario(eventoId: string, usuarioId: string): Promise<Inscricao | null> {
    return prisma.inscricao.findUnique({
      where: { eventoId_usuarioId: { eventoId, usuarioId } },
    });
  }

  async countConfirmadas(eventoId: string): Promise<number> {
    return prisma.inscricao.count({
      where: { eventoId, status: 'CONFIRMADA' },
    });
  }

  async create(eventoId: string, usuarioId: string): Promise<Inscricao> {
    return prisma.inscricao.create({
      data: { eventoId, usuarioId, status: 'CONFIRMADA' },
    });
  }

  async updateStatus(id: string, status: StatusInscricao): Promise<Inscricao> {
    return prisma.inscricao.update({
      where: { id },
      data: { status },
    });
  }

  async findParticipantes(eventoId: string, page: number, pageSize: number) {
    const where: Prisma.InscricaoWhereInput = { eventoId, status: 'CONFIRMADA' };

    const [inscricoes, total] = await Promise.all([
      prisma.inscricao.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { usuario: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.inscricao.count({ where }),
    ]);

    return { data: inscricoes, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async findByUsuario({ usuarioId, page, pageSize, status, periodo }: FindByUserParams) {
    const agora = new Date();
    const where: Prisma.InscricaoWhereInput = { usuarioId };

    if (status) where.status = status;
    if (periodo === 'futuros') where.evento = { dataHora: { gte: agora } };
    if (periodo === 'passados') where.evento = { dataHora: { lt: agora } };

    // Futuros: o mais próximo primeiro. Passados: o mais recente primeiro.
    const orderBy: Prisma.InscricaoOrderByWithRelationInput = {
      evento: { dataHora: periodo === 'passados' ? 'desc' : 'asc' },
    };

    const [inscricoes, total] = await Promise.all([
      prisma.inscricao.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { evento: { include: { organizador: organizadorPublico } } },
        orderBy,
      }),
      prisma.inscricao.count({ where }),
    ]);

    return { data: inscricoes, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }
}
