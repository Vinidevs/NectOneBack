import { EventRepository, type FiltrosEventos } from '../repositories/event.repository';
import { InscricaoRepository } from '../repositories/inscricao.repository';
import { AppError } from '../errors/AppError';
import { ComunidadeRepository } from '../repositories/comunidade.repository';
import { AvaliacaoRepository } from '../repositories/avaliacao.repository';
import { NotificacaoService } from './notificacao.service';
import { ListaEsperaService } from './listaEspera.service';
import { caixaEnvolvente, distanciaKm, lerCoordenadas, type Coordenadas } from '../utils/geo';

const DIA = 24 * 60 * 60 * 1000;
/** Teto de eventos avaliados em memória nas ordenações por distância/popularidade. */
const LIMITE_CANDIDATOS = 500;
const ORDENACOES = ['data', 'distancia', 'populares'] as const;
type Ordenacao = (typeof ORDENACOES)[number];

const dataAviso = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Fortaleza',
});

export interface CreateEventDTO {
  titulo: string;
  descricao: string;
  categoria: string;
  dataHora: Date | string;
  local: string;
  endereco?: string;
  capacidade?: number;
  imagemCapa?: string | null;
  gratuito?: boolean;
  preco?: number;
  tags?: string[];
  status?: string;
  comunidadeId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  organizadorId: string;
}

export interface ListEventsDTO {
  page?: string | number;
  pageSize?: string | number;
  categoria?: string;
  dataHora?: string;
  dataInicio?: string;
  dataFim?: string;
  local?: string;
  titulo?: string;
  search?: string;
  periodo?: string;
  /** Localização de quem busca: calcula a distância de cada evento. */
  lat?: string;
  lng?: string;
  /** Com lat/lng: só eventos até esse raio (km). */
  raioKm?: string;
  ordenar?: string;
  gratuito?: string;
  /** Só eventos sem limite ou com vaga sobrando. */
  comVagas?: string;
}

function periodoValido(periodo?: string): 'futuros' | 'passados' | undefined {
  return periodo === 'futuros' || periodo === 'passados' ? periodo : undefined;
}

/**
 * `preco` é Decimal no Prisma, que serializa como string no JSON. A API expõe
 * número para o front não precisar converter em todo lugar que lê o valor.
 */
export function serializeEvento<T extends { preco?: unknown } | null>(evento: T) {
  if (!evento) return evento;

  const preco = (evento as { preco?: unknown }).preco;
  return {
    ...evento,
    preco: preco === null || preco === undefined ? null : Number(preco),
  };
}

export class EventService {
  private eventRepository: EventRepository;
  private inscricaoRepository: InscricaoRepository;
  private avaliacaoRepository: AvaliacaoRepository;
  private comunidadeRepository: ComunidadeRepository;
  private notificacaoService: NotificacaoService;
  private listaEspera: ListaEsperaService;

  constructor() {
    this.eventRepository = new EventRepository();
    this.inscricaoRepository = new InscricaoRepository();
    this.avaliacaoRepository = new AvaliacaoRepository();
    this.comunidadeRepository = new ComunidadeRepository();
    this.notificacaoService = new NotificacaoService();
    this.listaEspera = new ListaEsperaService();
  }

  /**
   * Junta aos eventos o que os cards precisam além do registro: inscritos,
   * vagas, inscrições da última semana (selo "em alta"), média das avaliações
   * e, com a localização de quem busca, a distância. Três agregações para a
   * lista toda, nada de consulta por card.
   */
  async resumir<
    T extends { id: string; preco?: unknown; capacidade: number | null; latitude: number | null; longitude: number | null },
  >(eventos: T[], origem?: Coordenadas | null) {
    const ids = eventos.map((e) => e.id);
    const [inscritos, recentes, avaliacoes] = await Promise.all([
      this.eventRepository.countInscritosPorEventos(ids),
      this.eventRepository.countInscritosPorEventos(ids, new Date(Date.now() - 7 * DIA)),
      this.avaliacaoRepository.resumoPorEventos(ids),
    ]);

    return eventos.map((evento) => {
      const totalInscritos = inscritos.get(evento.id) ?? 0;
      const temCoordenadas = evento.latitude !== null && evento.longitude !== null;
      return {
        ...serializeEvento(evento),
        inscritos: totalInscritos,
        vagasRestantes: evento.capacidade === null ? null : Math.max(evento.capacidade - totalInscritos, 0),
        inscricoesRecentes: recentes.get(evento.id) ?? 0,
        avaliacaoMedia: avaliacoes.get(evento.id)?.media ?? null,
        totalAvaliacoes: avaliacoes.get(evento.id)?.total ?? 0,
        distanciaKm:
          origem && temCoordenadas ? distanciaKm(origem, { lat: evento.latitude!, lng: evento.longitude! }) : null,
      };
    });
  }

  async listLocais() {
    return this.eventRepository.findLocais();
  }

  /** Avisa os seguidores quando um evento publicado entra na comunidade. */
  private avisarSeguidores(evento: { id: string; titulo: string; comunidadeId: string | null; organizadorId: string }) {
    if (!evento.comunidadeId) return;
    const comunidadeId = evento.comunidadeId;

    void (async () => {
      const [comunidade, seguidores] = await Promise.all([
        this.comunidadeRepository.findById(comunidadeId),
        this.comunidadeRepository.findSeguidoresIds(comunidadeId),
      ]);
      if (!comunidade) return;
      await this.notificacaoService.notificar(
        seguidores.filter((id) => id !== evento.organizadorId),
        {
          tipo: 'novo_evento_comunidade',
          titulo: `Novo evento em ${comunidade.nome}`,
          mensagem: `${evento.titulo} acabou de ser publicado. Garanta sua vaga!`,
          link: `/pages/eventos/${evento.id}`,
        },
      );
    })().catch((error) => console.error('Falha ao avisar seguidores da comunidade:', error));
  }

  async createEvent(data: CreateEventDTO) {
    if (!data.titulo || !data.descricao || !data.dataHora || !data.local) {
      throw new AppError('Campos obrigatórios ausentes', 400);
    }

    if (data.comunidadeId) {
      await this.assertComunidadeDoOrganizador(data.comunidadeId, data.organizadorId);
    }

    const gratuito = data.gratuito ?? false;

    const evento = await this.eventRepository.create({
      titulo: data.titulo,
      descricao: data.descricao,
      categoria: data.categoria,
      dataHora: new Date(data.dataHora),
      local: data.local,
      endereco: data.endereco,
      capacidade: data.capacidade,
      imagemCapa: data.imagemCapa,
      gratuito,
      preco: gratuito ? null : data.preco,
      tags: data.tags ?? [],
      status: data.status ?? 'published',
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      comunidade: data.comunidadeId ? { connect: { id: data.comunidadeId } } : undefined,
      organizador: {
        connect: { id: data.organizadorId },
      },
    });

    if (evento.status === 'published') this.avisarSeguidores(evento);

    return serializeEvento(evento);
  }

  /**
   * `usuarioId` vem do optionalAuthMiddleware: com alguém logado, a resposta diz
   * se essa pessoa já está inscrita, para o botão do detalhe saber o que mostrar.
   * O dono abrindo o próprio evento (página de gestão, edição) não conta visualização.
   */
  async getEventById(id: string, usuarioId?: string) {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    if (event.organizadorId !== usuarioId) {
      await this.eventRepository.incrementViews(id);
    }

    const [updated, inscritos, minhaInscricao, avaliacoes, minhaAvaliacao] = await Promise.all([
      this.eventRepository.findById(id),
      this.inscricaoRepository.countConfirmadas(id),
      usuarioId ? this.inscricaoRepository.findByEventoEUsuario(id, usuarioId) : null,
      this.avaliacaoRepository.resumo(id),
      usuarioId ? this.avaliacaoRepository.findByEventoEUsuario(id, usuarioId) : null,
    ]);

    const isRegistered = minhaInscricao?.status === 'CONFIRMADA';
    const encerrado = event.dataHora.getTime() < Date.now();
    const naFila = minhaInscricao?.status === 'LISTA_ESPERA' && minhaInscricao.entrouNaFilaEm;
    const [listaDeEspera, posicaoNaFila] = await Promise.all([
      this.inscricaoRepository.countNaFila(id),
      naFila ? this.listaEspera.posicao(id, minhaInscricao.entrouNaFilaEm!) : null,
    ]);

    return {
      ...serializeEvento(updated!),
      inscritos,
      vagasRestantes:
        event.capacidade === null ? null : Math.max(event.capacidade - inscritos, 0),
      isRegistered,
      encerrado,
      listaDeEspera,
      naListaDeEspera: Boolean(naFila),
      posicaoNaFila,
      avaliacaoMedia: avaliacoes.media,
      totalAvaliacoes: avaliacoes.total,
      // Só para quem está logado e inscrito: o ingresso aparece direto no detalhe.
      meuIngresso:
        isRegistered && minhaInscricao
          ? { codigoCheckin: minhaInscricao.codigoCheckin, checkinEm: minhaInscricao.checkinEm }
          : null,
      podeAvaliar: isRegistered && encerrado,
      // Evento pago com fatura aberta: o botão vira "Pagar agora".
      pagamentoPendente:
        minhaInscricao?.status === 'PENDENTE_PAGAMENTO' && minhaInscricao.checkoutUrl
          ? { checkoutUrl: minhaInscricao.checkoutUrl }
          : null,
      minhaAvaliacao: minhaAvaliacao
        ? { nota: minhaAvaliacao.nota, comentario: minhaAvaliacao.comentario }
        : null,
    };
  }

  /**
   * Listagem pública. Ordenar por data usa a paginação do banco; distância,
   * popularidade, "com vagas" e o raio exato dependem de números calculados,
   * então os candidatos (até LIMITE_CANDIDATOS) são ordenados em memória.
   */
  async listEvents(filters: ListEventsDTO = {}) {
    const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
    const pageSize = Number(filters.pageSize) > 0 ? Math.min(Number(filters.pageSize), 100) : 10;
    const origem = lerCoordenadas(filters.lat, filters.lng);
    const raioKm = origem && Number(filters.raioKm) > 0 ? Math.min(Number(filters.raioKm), 500) : null;
    const pedida = (ORDENACOES as readonly string[]).includes(filters.ordenar ?? '') ? (filters.ordenar as Ordenacao) : 'data';
    // Sem localização não há distância: cai para data.
    const ordenar: Ordenacao = pedida === 'distancia' && !origem ? 'data' : pedida;
    const comVagas = filters.comVagas === 'true';

    const filtros: FiltrosEventos = {
      // Listagem pública nunca mostra rascunho — só o dono vê, em /events/mine.
      status: 'published',
      categoria: filters.categoria,
      dataHora: filters.dataHora,
      dataInicio: filters.dataInicio,
      dataFim: filters.dataFim,
      local: filters.local,
      titulo: filters.titulo,
      search: filters.search,
      periodo: periodoValido(filters.periodo),
      gratuito: filters.gratuito === 'true',
      caixa: origem && raioKm ? caixaEnvolvente(origem, raioKm) : undefined,
    };

    if (ordenar === 'data' && !comVagas && !raioKm) {
      const result = await this.eventRepository.findAll({ page, pageSize, ...filtros });
      return { ...result, data: await this.resumir(result.data, origem) };
    }

    const candidatos = await this.resumir(
      await this.eventRepository.findCandidatos(filtros, LIMITE_CANDIDATOS),
      origem,
    );
    const filtrados = candidatos.filter(
      (e) =>
        (!comVagas || e.vagasRestantes === null || e.vagasRestantes > 0) &&
        (!raioKm || (e.distanciaKm !== null && e.distanciaKm <= raioKm)),
    );

    if (ordenar === 'distancia') {
      // Sem coordenadas vai para o fim, na ordem de data.
      filtrados.sort((x, y) => (x.distanciaKm ?? Infinity) - (y.distanciaKm ?? Infinity));
    } else if (ordenar === 'populares') {
      filtrados.sort(
        (x, y) =>
          y.inscricoesRecentes - x.inscricoesRecentes ||
          y.inscritos - x.inscritos ||
          x.dataHora.getTime() - y.dataHora.getTime(),
      );
    }

    const total = filtrados.length;
    return {
      data: filtrados.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async listMyEvents(organizadorId: string, filters: ListEventsDTO = {}) {
    const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
    const pageSize = Number(filters.pageSize) > 0 ? Number(filters.pageSize) : 10;

    const result = await this.eventRepository.findAll({
      page,
      pageSize,
      organizadorId,
      categoria: filters.categoria,
      dataHora: filters.dataHora,
      dataInicio: filters.dataInicio,
      dataFim: filters.dataFim,
      local: filters.local,
      titulo: filters.titulo,
      search: filters.search,
      periodo: periodoValido(filters.periodo),
    });

    return { ...result, data: await this.resumir(result.data) };
  }

  async updateEvent(id: string, data: Partial<CreateEventDTO>) {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    const updateData: Record<string, unknown> = {};

    if (data.titulo !== undefined) updateData.titulo = data.titulo;
    if (data.descricao !== undefined) updateData.descricao = data.descricao;
    if (data.categoria !== undefined) updateData.categoria = data.categoria;
    if (data.dataHora !== undefined) updateData.dataHora = new Date(data.dataHora);
    if (data.local !== undefined) updateData.local = data.local;
    if (data.endereco !== undefined) updateData.endereco = data.endereco;
    if (data.capacidade !== undefined) updateData.capacidade = data.capacidade;
    if (data.imagemCapa !== undefined) updateData.imagemCapa = data.imagemCapa;
    if (data.tags !== undefined) updateData.tags = data.tags;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.latitude !== undefined) updateData.latitude = data.latitude;
    if (data.longitude !== undefined) updateData.longitude = data.longitude;

    if (data.comunidadeId !== undefined) {
      if (data.comunidadeId) {
        await this.assertComunidadeDoOrganizador(data.comunidadeId, event.organizadorId);
      }
      // null desvincula o evento da comunidade.
      updateData.comunidadeId = data.comunidadeId;
    }

    // Virar gratuito zera o preço; o par anda junto para o registro não ficar
    // com "gratuito = true" e um valor antigo pendurado.
    if (data.gratuito !== undefined) {
      updateData.gratuito = data.gratuito;
      if (data.gratuito) updateData.preco = null;
    }
    if (data.preco !== undefined && !updateData.gratuito) {
      updateData.preco = data.preco;
    }

    const atualizado = await this.eventRepository.update(id, updateData);
    this.avisarMudancas(event, atualizado);

    // Mais vagas (ou capacidade removida) chamam quem está na lista de espera.
    const abriuVaga =
      data.capacidade !== undefined &&
      (atualizado.capacidade === null || (event.capacidade !== null && atualizado.capacidade > event.capacidade));
    if (abriuVaga || (event.status !== 'published' && atualizado.status === 'published')) {
      await this.listaEspera.promover(id).catch((error) => console.error('Falha ao promover a fila:', error));
    }
    return serializeEvento(atualizado);
  }

  /**
   * Depois de uma edição: inscritos ficam sabendo de data/local novos, e os
   * seguidores da comunidade, de um evento que acabou de ser publicado nela.
   */
  private avisarMudancas(
    antes: { dataHora: Date; local: string; endereco: string | null; status: string; comunidadeId: string | null },
    depois: { id: string; titulo: string; dataHora: Date; local: string; endereco: string | null; status: string; comunidadeId: string | null; organizadorId: string },
  ) {
    const mudancas: string[] = [];
    if (antes.dataHora.getTime() !== depois.dataHora.getTime()) {
      mudancas.push(`nova data: ${dataAviso.format(depois.dataHora)}`);
    }
    if (antes.local !== depois.local || antes.endereco !== depois.endereco) {
      mudancas.push(`novo local: ${depois.endereco ? `${depois.endereco}, ` : ''}${depois.local}`);
    }

    if (mudancas.length > 0 && depois.status === 'published') {
      void this.inscricaoRepository
        .findUsuariosConfirmados(depois.id)
        .then((inscritos) =>
          this.notificacaoService.notificar(inscritos, {
            tipo: 'evento_alterado',
            titulo: `${depois.titulo} mudou`,
            mensagem: `O organizador atualizou o evento (${mudancas.join('; ')}).`,
            link: `/pages/eventos/${depois.id}`,
          }),
        )
        .catch((error) => console.error('Falha ao avisar inscritos da mudança:', error));
    }

    const publicadoAgora = antes.status !== 'published' && depois.status === 'published';
    const entrouNaComunidade = depois.comunidadeId && antes.comunidadeId !== depois.comunidadeId;
    if (depois.status === 'published' && (publicadoAgora || entrouNaComunidade)) {
      this.avisarSeguidores(depois);
    }
  }

  async deleteEvent(id: string): Promise<void> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    // Os ids saem antes do delete: as inscrições somem junto por cascade.
    const inscritos =
      event.dataHora.getTime() > Date.now()
        ? await this.inscricaoRepository.findUsuariosConfirmados(id)
        : [];

    await this.eventRepository.delete(id);

    void this.notificacaoService.notificar(inscritos, {
      tipo: 'evento_cancelado',
      titulo: 'Evento cancelado',
      mensagem: `${event.titulo}, marcado para ${dataAviso.format(event.dataHora)}, foi cancelado pelo organizador.`,
      link: '/pages/eventos',
    });
  }

  /** Comunidade inexistente é erro de campo (400); de outro organizador, 403. */
  private async assertComunidadeDoOrganizador(comunidadeId: string, organizadorId: string) {
    const comunidade = await new ComunidadeRepository().findById(comunidadeId);
    if (!comunidade) {
      throw new AppError('Erro de validação', 400, { comunidadeId: ['Comunidade não encontrada'] });
    }
    if (comunidade.organizadorId !== organizadorId) {
      throw new AppError('Você não é o organizador desta comunidade', 403);
    }
  }
}
