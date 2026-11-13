import { Inscricao, Prisma, StatusInscricao } from '@prisma/client';
import { prisma } from '../config/prisma';
import { gerarCodigoCheckin } from '../utils/codigoCheckin';

const organizadorPublico = {
  select: { id: true, name: true, email: true },
} as const;

interface FindByUserParams {
  usuarioId: string;
  page: number;
  pageSize: number;
  status?: StatusInscricao | StatusInscricao[];
  periodo?: 'futuros' | 'passados';
}

export class InscricaoRepository {
  async findByEventoEUsuario(eventoId: string, usuarioId: string): Promise<Inscricao | null> {
    return prisma.inscricao.findUnique({
      where: { eventoId_usuarioId: { eventoId, usuarioId } },
    });
  }

  /** Inscrições confirmadas de eventos publicados entre `inicio` e `fim` que ainda não receberam lembrete. */
  async findParaLembrete(inicio: Date, fim: Date, limite: number) {
    return prisma.inscricao.findMany({
      where: {
        status: 'CONFIRMADA',
        lembreteEnviadoEm: null,
        evento: { status: 'published', dataHora: { gte: inicio, lte: fim } },
      },
      include: { evento: true, usuario: { select: { id: true, name: true, email: true } } },
      take: limite,
    });
  }

  /** Inscrições confirmadas de eventos que já aconteceram e ainda não tiveram o pedido de avaliação. */
  async findParaPedirAvaliacao(inicio: Date, fim: Date, limite: number) {
    return prisma.inscricao.findMany({
      where: {
        status: 'CONFIRMADA',
        avaliacaoSolicitadaEm: null,
        evento: { status: 'published', dataHora: { gte: inicio, lte: fim } },
      },
      include: { evento: { select: { id: true, titulo: true } } },
      take: limite,
    });
  }

  async marcarLembreteEnviado(id: string) {
    await prisma.inscricao.update({ where: { id }, data: { lembreteEnviadoEm: new Date() } });
  }

  async marcarAvaliacaoSolicitada(ids: string[]) {
    await prisma.inscricao.updateMany({ where: { id: { in: ids } }, data: { avaliacaoSolicitadaEm: new Date() } });
  }

  /** Ids de quem está com inscrição confirmada (destinatários de avisos do evento). */
  async findUsuariosConfirmados(eventoId: string): Promise<string[]> {
    const inscricoes = await prisma.inscricao.findMany({
      where: { eventoId, status: 'CONFIRMADA' },
      select: { usuarioId: true },
    });
    return inscricoes.map((i) => i.usuarioId);
  }

  async countConfirmadas(eventoId: string): Promise<number> {
    return prisma.inscricao.count({
      where: { eventoId, status: 'CONFIRMADA' },
    });
  }

  async create(eventoId: string, usuarioId: string, status: StatusInscricao = 'CONFIRMADA'): Promise<Inscricao> {
    // O código tem 31^8 combinações; colisão é rara, mas se o índice único
    // recusar, sorteia outro em vez de devolver 500.
    for (let tentativa = 0; ; tentativa++) {
      try {
        return await prisma.inscricao.create({
          data: {
            eventoId,
            usuarioId,
            status,
            codigoCheckin: gerarCodigoCheckin(),
            entrouNaFilaEm: status === 'LISTA_ESPERA' ? new Date() : null,
          },
        });
      } catch (error) {
        const colisaoDeCodigo =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target).includes('codigo_checkin');
        if (!colisaoDeCodigo || tentativa >= 4) throw error;
      }
    }
  }

  async findByCodigo(codigoCheckin: string) {
    return prisma.inscricao.findUnique({
      where: { codigoCheckin },
      include: { usuario: { select: { id: true, name: true, email: true } } },
    });
  }

  async findById(id: string) {
    return prisma.inscricao.findUnique({
      where: { id },
      include: { usuario: { select: { id: true, name: true, email: true } } },
    });
  }

  async marcarCheckin(id: string, checkinEm: Date | null) {
    return prisma.inscricao.update({
      where: { id },
      data: { checkinEm },
      include: { usuario: { select: { id: true, name: true, email: true } } },
    });
  }

  async countCheckins(eventoId: string): Promise<number> {
    return prisma.inscricao.count({
      where: { eventoId, status: 'CONFIRMADA', checkinEm: { not: null } },
    });
  }

  /** Sair da fila (confirmando ou cancelando) apaga a posição nela. */
  async updateStatus(id: string, status: StatusInscricao): Promise<Inscricao> {
    return prisma.inscricao.update({
      where: { id },
      data: { status, ...(status !== 'LISTA_ESPERA' && { entrouNaFilaEm: null }) },
    });
  }

  /** Reaproveita a linha (cancelada) para entrar no fim da fila. */
  async entrarNaFila(id: string): Promise<Inscricao> {
    return prisma.inscricao.update({
      where: { id },
      data: { status: 'LISTA_ESPERA', entrouNaFilaEm: new Date(), checkinEm: null },
    });
  }

  async countNaFila(eventoId: string): Promise<number> {
    return prisma.inscricao.count({ where: { eventoId, status: 'LISTA_ESPERA' } });
  }

  async countNaFilaAntesDe(eventoId: string, entrouEm: Date): Promise<number> {
    return prisma.inscricao.count({
      where: { eventoId, status: 'LISTA_ESPERA', entrouNaFilaEm: { lt: entrouEm } },
    });
  }

  async findParticipantes(eventoId: string, page: number, pageSize: number, busca?: string) {
    const where: Prisma.InscricaoWhereInput = { eventoId, status: 'CONFIRMADA' };
    // Busca por nome ou e-mail: na portaria, o organizador acha a pessoa sem o QR.
    if (busca) {
      where.usuario = {
        OR: [
          { name: { contains: busca, mode: 'insensitive' } },
          { email: { contains: busca, mode: 'insensitive' } },
        ],
      };
    }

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

    if (status) where.status = Array.isArray(status) ? { in: status } : status;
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
