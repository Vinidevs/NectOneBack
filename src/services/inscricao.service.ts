import { InscricaoRepository } from '../repositories/inscricao.repository';
import { EventRepository } from '../repositories/event.repository';

export class InscricaoService {
  private inscricaoRepository: InscricaoRepository;
  private eventRepository: EventRepository;

  constructor() {
    this.inscricaoRepository = new InscricaoRepository();
    this.eventRepository = new EventRepository();
  }

  async inscrever(eventoId: string, usuarioId: string) {
    const evento = await this.eventRepository.findById(eventoId);
    
    // 404: Evento não existe
    if (!evento) {
      throw { statusCode: 404, message: 'Evento não encontrado.' };
    }

    // 400: Evento em rascunho
    if (evento.status === 'draft') {
      throw { statusCode: 400, message: 'Não é possível inscrever-se num evento em rascunho.' };
    }

    // 400: Evento já encerrado
    if (new Date(evento.dataHora) < new Date()) {
      throw { statusCode: 400, message: 'As inscrições para este evento já foram encerradas.' };
    }

    // 409: Já inscrito nesse evento
    const inscricaoExistente = await this.inscricaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    if (inscricaoExistente) {
      throw { statusCode: 409, message: 'Já possuis uma inscrição neste evento.' };
    }

    // 409: Capacidade esgotada
    if (evento.capacidade) {
      const inscritos = await this.inscricaoRepository.countConfirmadasByEvento(eventoId);
      if (inscritos >= evento.capacidade) {
        throw { statusCode: 409, message: 'A capacidade máxima deste evento já foi atingida.' };
      }
    }

    // Cria e retorna a inscrição
    return await this.inscricaoRepository.create({
      eventoId,
      usuarioId,
      status: 'CONFIRMADA',
    });
  }

  async cancelar(eventoId: string, usuarioId: string) {
    // 1. Verifica se o evento existe e se o utilizador está inscrito
    const inscricaoExistente = await this.inscricaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    
    // 404: Inscrição não existe para este utilizador neste evento
    if (!inscricaoExistente) {
      throw { statusCode: 404, message: 'Inscrição não encontrada para este evento.' };
    }

    // Opcional: Se já estiver cancelada, não fazemos nada ou devolvemos um erro 400
    if (inscricaoExistente.status === 'CANCELADA') {
      throw { statusCode: 400, message: 'Esta inscrição já se encontra cancelada.' };
    }

    // 2. Atualiza o status para CANCELADA
    await this.inscricaoRepository.cancelarInscricao(eventoId, usuarioId);
  }
}