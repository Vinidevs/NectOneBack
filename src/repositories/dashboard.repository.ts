import { prisma } from '../config/prisma';

/** Fuso usado para agrupar inscrições por dia (o público do NectOne é do Ceará). */
export const FUSO_DASHBOARD = 'America/Fortaleza';

export class DashboardRepository {
  async findEventosDoOrganizador(organizadorId: string) {
    return prisma.evento.findMany({
      where: { organizadorId },
      select: {
        id: true,
        titulo: true,
        categoria: true,
        dataHora: true,
        status: true,
        capacidade: true,
        imagemCapa: true,
        contadorVisualizacoes: true,
      },
      orderBy: { dataHora: 'desc' },
    });
  }

  /** Inscrições confirmadas e check-ins por evento, em duas agregações. */
  async contagensPorEvento(eventoIds: string[]) {
    const [inscritos, checkins] = await Promise.all([
      prisma.inscricao.groupBy({
        by: ['eventoId'],
        where: { eventoId: { in: eventoIds }, status: 'CONFIRMADA' },
        _count: { _all: true },
      }),
      prisma.inscricao.groupBy({
        by: ['eventoId'],
        where: { eventoId: { in: eventoIds }, status: 'CONFIRMADA', checkinEm: { not: null } },
        _count: { _all: true },
      }),
    ]);

    return {
      inscritos: new Map(inscritos.map((g) => [g.eventoId, g._count._all])),
      checkins: new Map(checkins.map((g) => [g.eventoId, g._count._all])),
    };
  }

  /** Inscrições confirmadas criadas desde `desde`, agrupadas por dia no fuso local. */
  async inscricoesPorDia(organizadorId: string, desde: Date) {
    return prisma.$queryRaw<{ dia: string; total: number }[]>`
      SELECT to_char(date_trunc('day', i."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${FUSO_DASHBOARD}), 'YYYY-MM-DD') AS dia,
             COUNT(*)::int AS total
      FROM inscricoes i
      JOIN eventos e ON e.id = i."eventoId"
      WHERE e.organizador_id = ${organizadorId}
        AND i.status = 'CONFIRMADA'
        AND i."createdAt" >= ${desde}
      GROUP BY dia
      ORDER BY dia
    `;
  }

  async resumoComunidades(organizadorId: string) {
    const [comunidades, seguidores] = await Promise.all([
      prisma.comunidade.count({ where: { organizadorId } }),
      prisma.comunidadeSeguidor.count({ where: { comunidade: { organizadorId } } }),
    ]);
    return { comunidades, seguidores };
  }
}
