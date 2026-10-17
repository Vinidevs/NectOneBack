import { prisma } from '../config/prisma';
import { Inscricao } from '@prisma/client';

export class InscricaoRepository {
  async findByUserAndEvent(usuarioId: string, eventoId: string): Promise<Inscricao | null> {
    return prisma.inscricao.findUnique({
      where: { eventoId_usuarioId: { usuarioId, eventoId } }, // <-- Corrigido aqui
    });
  }

  async countConfirmadas(eventoId: string): Promise<number> {
    return prisma.inscricao.count({
      where: { eventoId, status: 'CONFIRMADA' },
    });
  }

  async create(usuarioId: string, eventoId: string): Promise<Inscricao> {
    return prisma.inscricao.create({
      data: { usuarioId, eventoId, status: 'CONFIRMADA' },
    });
  }

  async updateStatus(id: string, status: 'CONFIRMADA' | 'CANCELADA'): Promise<Inscricao> {
    return prisma.inscricao.update({
      where: { id },
      data: { status },
    });
  }

  async findParticipantsByEvent(eventoId: string, page: number, pageSize: number) {
    const skip = (page - 1) * pageSize;
    
    const [inscricoes, total] = await Promise.all([
      prisma.inscricao.findMany({
        where: { eventoId, status: 'CONFIRMADA' },
        skip,
        take: pageSize,
        include: {
          usuario: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.inscricao.count({ where: { eventoId, status: 'CONFIRMADA' } }),
    ]);

    return { data: inscricoes, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async findByUser(usuarioId: string, page: number, pageSize: number, status?: string) {
    const skip = (page - 1) * pageSize;
    const where: any = { usuarioId };
    if (status) where.status = status;

    const [inscricoes, total] = await Promise.all([
      prisma.inscricao.findMany({
        where,
        skip,
        take: pageSize,
        include: {
          evento: {
            include: {
              organizador: {
                select: { id: true, name: true, email: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.inscricao.count({ where }),
    ]);

    return { data: inscricoes, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }
}