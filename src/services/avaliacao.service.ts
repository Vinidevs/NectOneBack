import { AvaliacaoRepository } from '../repositories/avaliacao.repository';
import { EventRepository } from '../repositories/event.repository';
import { InscricaoRepository } from '../repositories/inscricao.repository';
import { NotificacaoService } from './notificacao.service';
import { AppError } from '../errors/AppError';

export interface AvaliacaoDTO {
  nota: number;
  comentario?: string | null;
}

export class AvaliacaoService {
  private avaliacaoRepository = new AvaliacaoRepository();
  private eventRepository = new EventRepository();
  private inscricaoRepository = new InscricaoRepository();
  private notificacaoService = new NotificacaoService();

  /**
   * Cria ou atualiza a avaliação de quem participou. Regras: o evento já tem
   * que ter acontecido e a pessoa precisa estar com inscrição confirmada.
   */
  async avaliar(eventoId: string, usuarioId: string, dados: AvaliacaoDTO) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);

    if (evento.organizadorId === usuarioId) {
      throw new AppError('O organizador não pode avaliar o próprio evento', 403);
    }
    if (evento.dataHora.getTime() > Date.now()) {
      throw new AppError('A avaliação abre depois que o evento acontecer', 400);
    }

    const inscricao = await this.inscricaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    if (inscricao?.status !== 'CONFIRMADA') {
      throw new AppError('Só quem se inscreveu no evento pode avaliá-lo', 403);
    }

    const existente = await this.avaliacaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    const comentario = dados.comentario?.trim() ? dados.comentario.trim() : null;
    const avaliacao = await this.avaliacaoRepository.upsert(eventoId, usuarioId, dados.nota, comentario);

    if (!existente) {
      void this.notificacaoService.notificar([evento.organizadorId], {
        tipo: 'nova_avaliacao',
        titulo: 'Nova avaliação',
        mensagem: `${evento.titulo} recebeu ${dados.nota} ${dados.nota === 1 ? 'estrela' : 'estrelas'}.`,
        link: `/pages/eventos/${evento.id}#avaliacoes`,
      });
    }

    return { avaliacao, criada: !existente };
  }

  async listar(eventoId: string, page: number, pageSize: number) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);

    const [lista, resumo] = await Promise.all([
      this.avaliacaoRepository.findByEvento(eventoId, page, pageSize),
      this.avaliacaoRepository.resumo(eventoId),
    ]);

    return { ...lista, resumo };
  }

  async excluirMinha(eventoId: string, usuarioId: string) {
    const avaliacao = await this.avaliacaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    if (!avaliacao) throw new AppError('Avaliação não encontrada', 404);
    await this.avaliacaoRepository.delete(avaliacao.id);
  }
}
