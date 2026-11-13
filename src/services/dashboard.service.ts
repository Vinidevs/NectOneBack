import { DashboardRepository, FUSO_DASHBOARD } from '../repositories/dashboard.repository';
import { AvaliacaoRepository, arredondarMedia } from '../repositories/avaliacao.repository';

const DIA = 24 * 60 * 60 * 1000;

/** Data "YYYY-MM-DD" no fuso do dashboard (en-CA já formata assim). */
const diaLocal = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO_DASHBOARD,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Porcentagem inteira; null quando não há base para calcular. */
function porcentagem(parte: number, todo: number): number | null {
  return todo > 0 ? Math.round((parte / todo) * 100) : null;
}

export class DashboardService {
  private repo = new DashboardRepository();
  private avaliacaoRepository = new AvaliacaoRepository();

  /**
   * Métricas do organizador logado: totais, desempenho por evento e a série
   * de inscrições dos últimos `dias` dias (com os dias sem inscrição em zero,
   * para o gráfico não pular datas).
   */
  async obter(organizadorId: string, dias: number) {
    const agora = Date.now();
    const eventos = await this.repo.findEventosDoOrganizador(organizadorId);
    const ids = eventos.map((e) => e.id);

    // Um dia de folga para trás: o corte exato por fuso sai em preencherSerie.
    const desde = new Date(agora - (dias + 1) * DIA);

    const [contagens, avaliacoes, porDia, comunidades] = await Promise.all([
      this.repo.contagensPorEvento(ids),
      this.avaliacaoRepository.resumoPorEventos(ids),
      this.repo.inscricoesPorDia(organizadorId, desde),
      this.repo.resumoComunidades(organizadorId),
    ]);

    const porEvento = eventos.map((evento) => {
      const inscritos = contagens.inscritos.get(evento.id) ?? 0;
      const checkins = contagens.checkins.get(evento.id) ?? 0;
      const avaliacao = avaliacoes.get(evento.id);
      const realizado = evento.dataHora.getTime() < agora;
      return {
        ...evento,
        visualizacoes: evento.contadorVisualizacoes,
        inscritos,
        checkins,
        realizado,
        ocupacao: evento.capacidade ? Math.min(porcentagem(inscritos, evento.capacidade) ?? 0, 100) : null,
        taxaPresenca: realizado ? porcentagem(checkins, inscritos) : null,
        avaliacaoMedia: avaliacao?.media ?? null,
        totalAvaliacoes: avaliacao?.total ?? 0,
      };
    });

    const soma = (campo: 'inscritos' | 'checkins' | 'visualizacoes', lista = porEvento) =>
      lista.reduce((total, evento) => total + evento[campo], 0);

    const realizados = porEvento.filter((e) => e.realizado && e.status === 'published');
    const totalAvaliacoes = porEvento.reduce((t, e) => t + e.totalAvaliacoes, 0);
    const somaNotas = porEvento.reduce((t, e) => t + (e.avaliacaoMedia ?? 0) * e.totalAvaliacoes, 0);

    const proximos = porEvento
      .filter((e) => !e.realizado && e.status === 'published')
      .sort((a, b) => a.dataHora.getTime() - b.dataHora.getTime());

    return {
      totais: {
        eventos: eventos.length,
        publicados: porEvento.filter((e) => e.status === 'published').length,
        rascunhos: porEvento.filter((e) => e.status === 'draft').length,
        proximos: proximos.length,
        realizados: realizados.length,
        inscritos: soma('inscritos'),
        visualizacoes: soma('visualizacoes'),
        checkins: soma('checkins'),
        // Inscritos que viraram presença, só nos eventos que já aconteceram.
        taxaPresenca: porcentagem(soma('checkins', realizados), soma('inscritos', realizados)),
        // Quantas visualizações viraram inscrição.
        taxaConversao: porcentagem(soma('inscritos'), soma('visualizacoes')),
        avaliacaoMedia: totalAvaliacoes ? arredondarMedia(somaNotas / totalAvaliacoes) : null,
        totalAvaliacoes,
        ...comunidades,
      },
      proximoEvento: proximos[0] ?? null,
      eventos: porEvento,
      inscricoesPorDia: this.preencherSerie(porDia, agora, dias),
    };
  }

  /** Últimos `dias` dias até hoje, com zero nos dias sem inscrição. Fortaleza não tem horário de verão. */
  private preencherSerie(linhas: { dia: string; total: number }[], agora: number, dias: number) {
    const totais = new Map(linhas.map((l) => [l.dia, Number(l.total)]));
    return Array.from({ length: dias }, (_, i) => {
      const data = diaLocal.format(new Date(agora - (dias - 1 - i) * DIA));
      return { data, total: totais.get(data) ?? 0 };
    });
  }
}
