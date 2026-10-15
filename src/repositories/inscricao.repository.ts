import { PrismaClient, Inscricao, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

export class InscricaoRepository {
  async create(data: Prisma.InscricaoUncheckedCreateInput): Promise<Inscricao> {
    return await prisma.inscricao.create({
      data,
    });
  }

  async findByEventoEUsuario(eventoId: string, usuarioId: string): Promise<Inscricao | null> {
    return await prisma.inscricao.findUnique({
      where: {
        eventoId_usuarioId: {
          eventoId,
          usuarioId,
        },
      },
    });
  }

  async countConfirmadasByEvento(eventoId: string): Promise<number> {
    return await prisma.inscricao.count({
      where: {
        eventoId,
        status: 'CONFIRMADA',
      },
    });
  }
  async cancelarInscricao(eventoId: string, usuarioId: string): Promise<Inscricao> {
    return await prisma.inscricao.update({
      where: {
        eventoId_usuarioId: {
          eventoId,
          usuarioId,
        },
      },
      data: {
        status: 'CANCELADA',
      },
    });
  }
}