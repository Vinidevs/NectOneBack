import { prisma } from '../config/prisma';
import { EventRepository } from '../repositories/event.repository';
import { EventService } from './event.service';
import type { Coordenadas } from '../utils/geo';

const DIA = 24 * 60 * 60 * 1000;

export type TipoMotivo = 'comunidade' | 'categoria' | 'tag' | 'perto' | 'em_alta' | 'em_breve' | 'ultimas_vagas';

interface Motivo {
  tipo: TipoMotivo;
  texto: string;
  pontos: number;
}

function formatarKm(km: number) {
  if (km < 1) return 'a menos de 1 km de você';
  return `a ${km.toLocaleString('pt-BR', { maximumFractionDigits: km < 10 ? 1 : 0 })} km de você`;
}

/**
 * "Para você": pontua os próximos eventos publicados pelo que a pessoa já fez
 * na plataforma (comunidades que segue, categorias e tags dos eventos em que
 * se inscreveu), pela distância e pelo movimento do evento. Cada recomendação
 * vai com o motivo mais forte, para a tela explicar por que ela apareceu.
 * Visitante (ou conta nova) recebe só proximidade e popularidade.
 */
export class RecomendacaoService {
  private eventRepository = new EventRepository();
  private eventService = new EventService();

  async recomendar(usuarioId: string | undefined, origem: Coordenadas | null, limite = 8) {
    const [candidatos, perfil] = await Promise.all([
      this.eventRepository.findCandidatos({ status: 'published', periodo: 'futuros' }, 300),
      usuarioId ? this.perfil(usuarioId) : null,
    ]);

    const elegiveis = candidatos.filter(
      (e) => e.organizadorId !== usuarioId && !perfil?.eventosInscritos.has(e.id),
    );
    const resumidos = await this.eventService.resumir(elegiveis, origem);
    const agora = Date.now();

    const pontuados = resumidos.map((evento) => {
      const motivos: Motivo[] = [];

      if (perfil && evento.comunidadeId && perfil.comunidades.has(evento.comunidadeId)) {
        motivos.push({
          tipo: 'comunidade',
          texto: `Da comunidade ${perfil.comunidades.get(evento.comunidadeId)}, que você segue`,
          pontos: 5,
        });
      }

      const vezesCategoria = perfil?.categorias.get(evento.categoria.toLowerCase()) ?? 0;
      if (vezesCategoria > 0) {
        motivos.push({
          tipo: 'categoria',
          texto: `Porque você curte eventos de ${evento.categoria}`,
          pontos: 2 * Math.min(vezesCategoria, 3),
        });
      }

      const tagsEmComum = evento.tags.filter((tag) => perfil?.tags.has(tag.toLowerCase()));
      if (tagsEmComum.length > 0) {
        motivos.push({ tipo: 'tag', texto: `Tem a ver com #${tagsEmComum[0]}`, pontos: Math.min(tagsEmComum.length, 3) });
      }

      if (evento.distanciaKm !== null) {
        const pontos = evento.distanciaKm <= 5 ? 4 : evento.distanciaKm <= 20 ? 2.5 : evento.distanciaKm <= 60 ? 1 : 0;
        if (pontos > 0) motivos.push({ tipo: 'perto', texto: `Fica ${formatarKm(evento.distanciaKm)}`, pontos });
      }

      if (evento.inscricoesRecentes >= 3) {
        motivos.push({
          tipo: 'em_alta',
          texto: `Em alta: ${evento.inscricoesRecentes} inscrições esta semana`,
          pontos: 1.5 + Math.log2(evento.inscricoesRecentes),
        });
      }

      const faltaMs = evento.dataHora.getTime() - agora;
      if (faltaMs < 3 * DIA) motivos.push({ tipo: 'em_breve', texto: 'Acontece nos próximos dias', pontos: 1 });

      if (evento.vagasRestantes !== null && evento.vagasRestantes > 0 && evento.vagasRestantes <= 5) {
        motivos.push({
          tipo: 'ultimas_vagas',
          texto: `Últimas ${evento.vagasRestantes} ${evento.vagasRestantes === 1 ? 'vaga' : 'vagas'}`,
          pontos: 0.5,
        });
      }

      const score = motivos.reduce((t, m) => t + m.pontos, 0);
      const principal = motivos.sort((a, b) => b.pontos - a.pontos)[0];
      return {
        ...evento,
        score: Math.round(score * 10) / 10,
        motivo: principal ? { tipo: principal.tipo, texto: principal.texto } : null,
      };
    });

    pontuados.sort((a, b) => b.score - a.score || a.dataHora.getTime() - b.dataHora.getTime());

    return {
      // false = sem histórico nem localização: a lista é só "os próximos e mais procurados".
      personalizado: Boolean(perfil?.temHistorico || origem),
      data: pontuados.slice(0, limite),
    };
  }

  /** O que a pessoa já demonstrou gostar: categorias, tags e comunidades seguidas. */
  private async perfil(usuarioId: string) {
    const [inscricoes, seguidas] = await Promise.all([
      prisma.inscricao.findMany({
        where: { usuarioId, status: { not: 'CANCELADA' } },
        select: { eventoId: true, evento: { select: { categoria: true, tags: true } } },
      }),
      prisma.comunidadeSeguidor.findMany({
        where: { usuarioId },
        select: { comunidade: { select: { id: true, nome: true } } },
      }),
    ]);

    const categorias = new Map<string, number>();
    const tags = new Set<string>();
    for (const { evento } of inscricoes) {
      const chave = evento.categoria.toLowerCase();
      categorias.set(chave, (categorias.get(chave) ?? 0) + 1);
      evento.tags.forEach((tag) => tags.add(tag.toLowerCase()));
    }

    return {
      eventosInscritos: new Set(inscricoes.map((i) => i.eventoId)),
      categorias,
      tags,
      comunidades: new Map(seguidas.map((s) => [s.comunidade.id, s.comunidade.nome])),
      temHistorico: inscricoes.length > 0 || seguidas.length > 0,
    };
  }
}
