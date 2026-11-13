import { prisma } from '../config/prisma';

export interface ResumoAvaliacoes {
  media: number | null;
  total: number;
  /** Quantas avaliações de cada nota, de 1 a 5 (chave = nota). */
  distribuicao: Record<1 | 2 | 3 | 4 | 5, number>;
}

/** Média com uma casa decimal (4.25 → 4.3), ou null sem nenhuma avaliação. */
export function arredondarMedia(media: number | null | undefined): number | null {
  if (media === null || media === undefined) return null;
  return Math.round(media * 10) / 10;
}

export class AvaliacaoRepository {
  async findByEventoEUsuario(eventoId: string, usuarioId: string) {
    return prisma.avaliacao.findUnique({
      where: { eventoId_usuarioId: { eventoId, usuarioId } },
    });
  }

  async findByUsuarioEEventos(usuarioId: string, eventoIds: string[]) {
    if (eventoIds.length === 0) return new Map<string, { nota: number; comentario: string | null }>();
    const avaliacoes = await prisma.avaliacao.findMany({
      where: { usuarioId, eventoId: { in: eventoIds } },
      select: { eventoId: true, nota: true, comentario: true },
    });
    return new Map(avaliacoes.map((a) => [a.eventoId, { nota: a.nota, comentario: a.comentario }]));
  }

  /** Quais pares evento+usuário já têm avaliação, como chaves "eventoId:usuarioId". */
  async findPares(pares: { eventoId: string; usuarioId: string }[]) {
    if (pares.length === 0) return new Set<string>();
    const avaliacoes = await prisma.avaliacao.findMany({
      where: { OR: pares },
      select: { eventoId: true, usuarioId: true },
    });
    return new Set(avaliacoes.map((a) => `${a.eventoId}:${a.usuarioId}`));
  }

  async upsert(eventoId: string, usuarioId: string, nota: number, comentario: string | null) {
    return prisma.avaliacao.upsert({
      where: { eventoId_usuarioId: { eventoId, usuarioId } },
      create: { eventoId, usuarioId, nota, comentario },
      update: { nota, comentario },
    });
  }

  async delete(id: string) {
    await prisma.avaliacao.delete({ where: { id } });
  }

  async findByEvento(eventoId: string, page: number, pageSize: number) {
    const where = { eventoId };
    const [data, total] = await Promise.all([
      prisma.avaliacao.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        // Avaliação é pública: vai só o nome de quem avaliou, nunca o e-mail.
        include: { usuario: { select: { id: true, name: true } } },
      }),
      prisma.avaliacao.count({ where }),
    ]);

    return { data, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async resumo(eventoId: string): Promise<ResumoAvaliacoes> {
    const grupos = await prisma.avaliacao.groupBy({
      by: ['nota'],
      where: { eventoId },
      _count: { _all: true },
    });

    const distribuicao = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let total = 0;
    let soma = 0;
    for (const grupo of grupos) {
      distribuicao[grupo.nota as 1 | 2 | 3 | 4 | 5] = grupo._count._all;
      total += grupo._count._all;
      soma += grupo.nota * grupo._count._all;
    }

    return { media: total ? arredondarMedia(soma / total) : null, total, distribuicao };
  }

  /** Média e total de vários eventos numa consulta só (cards da listagem). */
  async resumoPorEventos(eventoIds: string[]) {
    if (eventoIds.length === 0) return new Map<string, { media: number | null; total: number }>();

    const grupos = await prisma.avaliacao.groupBy({
      by: ['eventoId'],
      where: { eventoId: { in: eventoIds } },
      _avg: { nota: true },
      _count: { _all: true },
    });

    return new Map(
      grupos.map((g) => [g.eventoId, { media: arredondarMedia(g._avg.nota), total: g._count._all }]),
    );
  }
}
