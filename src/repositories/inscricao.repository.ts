import { prisma } from '../config/prisma';
import { Inscricao } from '@prisma/client';

export class InscricaoRepository {
  async findByUserAndEvent(usuarioId: string, eventoId: string): Promise<Inscricao | null> {
    return prisma.inscricao.findUnique({
      where: {
        usuarioId_eventoId: { usuarioId, eventoId },
      },
    });
  }

  async countConfirmadas(eventoId: string): Promise<number> {
    return prisma.inscricao.count({
      where: { eventoId, status: 'confirmada' },
    });
  }

  async create(usuarioId: string, eventoId: string): Promise<Inscricao> {
    return prisma.inscricao.create({
      data: {
        usuarioId,
        eventoId,
        status: 'confirmada',
      },
    });
  }

  async updateStatus(id: string, status: string): Promise<Inscricao> {
    return prisma.inscricao.update({
      where: { id },
      data: { status },
    });
  }
}