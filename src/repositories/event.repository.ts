import { Evento, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface FiltrosEventos {
  categoria?: string;
  dataHora?: string;
  dataInicio?: string;
  dataFim?: string;
  local?: string;
  titulo?: string;
  search?: string;
  organizadorId?: string;
  status?: string;
  /** futuros = a partir de agora (mais próximo primeiro); passados = já aconteceram (mais recente primeiro). */
  periodo?: 'futuros' | 'passados';
  gratuito?: boolean;
  /** Pré-filtro geográfico (retângulo); só eventos com coordenadas entram. */
  caixa?: { latMin: number; latMax: number; lngMin: number; lngMax: number };
}

interface FindAllEventsParams extends FiltrosEventos {
  page: number;
  pageSize: number;
}

const organizadorPublico = { select: { id: true, name: true, email: true } } as const;
const comunidadePublica = { select: { id: true, nome: true } } as const;
const incluir = { organizador: organizadorPublico, comunidade: comunidadePublica } as const;

/**
 * Data do filtro: "2026-11-20" vira o dia inteiro em UTC (comportamento antigo);
 * um ISO completo ("2026-11-20T03:00:00.000Z") é usado como está, para o front
 * mandar "hoje"/"fim de semana" já no fuso de quem está usando.
 */
function limiteDeData(valor: string, fim: boolean) {
  const data = new Date(valor);
  if (!valor.includes('T')) {
    if (fim) data.setUTCHours(23, 59, 59, 999);
    else data.setUTCHours(0, 0, 0, 0);
  }
  return data;
}

export function montarWhere(filtros: FiltrosEventos): Prisma.EventoWhereInput {
  const and: Prisma.EventoWhereInput[] = [];
  const { categoria, local, titulo, search, dataInicio, dataFim, dataHora } = filtros;

  if (filtros.organizadorId) and.push({ organizadorId: filtros.organizadorId });
  if (filtros.status) and.push({ status: filtros.status });
  if (categoria) and.push({ categoria: { contains: categoria, mode: 'insensitive' } });
  if (local) and.push({ local: { contains: local, mode: 'insensitive' } });
  if (titulo) and.push({ titulo: { contains: titulo, mode: 'insensitive' } });
  if (filtros.gratuito) and.push({ gratuito: true });

  if (search) {
    and.push({
      OR: [
        { titulo: { contains: search, mode: 'insensitive' } },
        { categoria: { contains: search, mode: 'insensitive' } },
        { local: { contains: search, mode: 'insensitive' } },
        { tags: { has: search.toLowerCase() } },
        { comunidade: { nome: { contains: search, mode: 'insensitive' } } },
      ],
    });
  }

  if (dataInicio || dataFim) {
    const faixa: Prisma.DateTimeFilter = {};
    if (dataInicio) faixa.gte = limiteDeData(dataInicio, false);
    if (dataFim) faixa.lte = limiteDeData(dataFim, true);
    and.push({ dataHora: faixa });
  } else if (dataHora) {
    and.push({ dataHora: { gte: limiteDeData(dataHora, false), lte: limiteDeData(dataHora, true) } });
  }

  if (filtros.periodo === 'futuros') and.push({ dataHora: { gte: new Date() } });
  if (filtros.periodo === 'passados') and.push({ dataHora: { lt: new Date() } });

  if (filtros.caixa) {
    const { latMin, latMax, lngMin, lngMax } = filtros.caixa;
    and.push({ latitude: { gte: latMin, lte: latMax }, longitude: { gte: lngMin, lte: lngMax } });
  }

  return and.length > 0 ? { AND: and } : {};
}

export class EventRepository {
  async create(data: Prisma.EventoCreateInput) {
    return await prisma.evento.create({ data, include: incluir });
  }

  async findById(id: string) {
    return await prisma.evento.findUnique({ where: { id }, include: incluir });
  }

  async incrementViews(id: string): Promise<Evento> {
    return await prisma.evento.update({
      where: { id },
      data: { contadorVisualizacoes: { increment: 1 } },
    });
  }

  async findAll({ page, pageSize, ...filtros }: FindAllEventsParams) {
    const where = montarWhere(filtros);

    const [events, total] = await Promise.all([
      prisma.evento.findMany({
        skip: (page - 1) * pageSize,
        take: pageSize,
        where,
        include: incluir,
        orderBy: { dataHora: filtros.periodo === 'passados' ? 'desc' : 'asc' },
      }),
      prisma.evento.count({ where }),
    ]);

    return { data: events, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  /**
   * Todos os eventos que batem com os filtros (até `limite`), para ordenações
   * que o banco não faz sozinho: distância, popularidade, "com vagas".
   */
  async findCandidatos(filtros: FiltrosEventos, limite: number) {
    return prisma.evento.findMany({
      where: montarWhere(filtros),
      include: incluir,
      orderBy: { dataHora: filtros.periodo === 'passados' ? 'desc' : 'asc' },
      take: limite,
    });
  }

  /** Cidades com evento publicado, para o filtro de local da listagem. */
  async findLocais(): Promise<string[]> {
    const linhas = await prisma.evento.findMany({
      where: { status: 'published' },
      distinct: ['local'],
      select: { local: true },
      orderBy: { local: 'asc' },
    });
    return linhas.map((linha) => linha.local);
  }

  /** Inscritos confirmados de vários eventos numa consulta só (cards da listagem). */
  async countInscritosPorEventos(eventoIds: string[], desde?: Date) {
    if (eventoIds.length === 0) return new Map<string, number>();
    const grupos = await prisma.inscricao.groupBy({
      by: ['eventoId'],
      where: {
        eventoId: { in: eventoIds },
        status: 'CONFIRMADA',
        ...(desde && { createdAt: { gte: desde } }),
      },
      _count: { _all: true },
    });
    return new Map(grupos.map((g) => [g.eventoId, g._count._all]));
  }

  async update(id: string, data: Prisma.EventoUpdateInput) {
    return await prisma.evento.update({ where: { id }, data, include: incluir });
  }

  async delete(id: string): Promise<Evento> {
    return await prisma.evento.delete({ where: { id } });
  }
}
