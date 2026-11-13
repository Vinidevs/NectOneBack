import { NotificacaoRepository, type NovaNotificacao } from '../repositories/notificacao.repository';
import { AppError } from '../errors/AppError';

const repo = new NotificacaoRepository();

export class NotificacaoService {
  /**
   * Cria a mesma notificação para várias pessoas. Falha aqui nunca derruba a
   * ação que originou o aviso (inscrição, edição do evento...), só fica no log.
   */
  async notificar(usuarioIds: string[], dados: NovaNotificacao): Promise<void> {
    try {
      await repo.createMany([...new Set(usuarioIds)], dados);
    } catch (error) {
      console.error('Falha ao criar notificação:', error);
    }
  }

  async listar(usuarioId: string, page: number, pageSize: number, apenasNaoLidas: boolean) {
    return repo.findByUsuario(usuarioId, page, pageSize, apenasNaoLidas);
  }

  async contarNaoLidas(usuarioId: string) {
    return { naoLidas: await repo.countNaoLidas(usuarioId) };
  }

  async marcarLida(id: string, usuarioId: string) {
    const notificacao = await this.findOwned(id, usuarioId);
    if (notificacao.lidaEm) return notificacao;
    return repo.marcarLida(id);
  }

  async marcarTodasLidas(usuarioId: string) {
    const { count } = await repo.marcarTodasLidas(usuarioId);
    return { atualizadas: count };
  }

  async excluir(id: string, usuarioId: string) {
    await this.findOwned(id, usuarioId);
    await repo.delete(id);
  }

  /** Notificação de outra pessoa responde 404, para não confirmar que o id existe. */
  private async findOwned(id: string, usuarioId: string) {
    const notificacao = await repo.findById(id);
    if (!notificacao || notificacao.usuarioId !== usuarioId) {
      throw new AppError('Notificação não encontrada', 404);
    }
    return notificacao;
  }
}
