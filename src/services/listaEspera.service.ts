import { prisma } from '../config/prisma';
import { sendMail } from '../config/mailer';
import { env } from '../config/env';
import { AppError } from '../errors/AppError';
import { InscricaoRepository } from '../repositories/inscricao.repository';
import { EventRepository } from '../repositories/event.repository';
import { NotificacaoService } from './notificacao.service';
import { emailDetalhe, emailLayout, escapeHtml } from '../utils/emailLayout';

const dataEmail = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'America/Fortaleza',
});

/**
 * Lista de espera de evento lotado. Fica num serviço próprio porque tanto o
 * cancelamento de inscrição quanto a edição do evento (aumentar a capacidade)
 * abrem vaga e precisam promover quem está na fila.
 */
export class ListaEsperaService {
  private inscricaoRepository = new InscricaoRepository();
  private eventRepository = new EventRepository();
  private notificacaoService = new NotificacaoService();

  async entrar(eventoId: string, usuarioId: string) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);
    if (evento.status !== 'published') throw new AppError('Este evento não está publicado', 400);
    if (evento.dataHora.getTime() < Date.now()) throw new AppError('Este evento já foi encerrado', 400);
    if (evento.organizadorId === usuarioId) {
      throw new AppError('O organizador não pode entrar na fila do próprio evento', 403);
    }

    const existente = await this.inscricaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    if (existente?.status === 'CONFIRMADA') throw new AppError('Você já está inscrito neste evento', 409);
    if (existente?.status === 'LISTA_ESPERA') throw new AppError('Você já está na lista de espera', 409);

    const confirmadas = await this.inscricaoRepository.countConfirmadas(eventoId);
    if (evento.capacidade === null || confirmadas < evento.capacidade) {
      throw new AppError('Ainda há vagas: faça a inscrição direto', 409);
    }

    const inscricao = existente
      ? await this.inscricaoRepository.entrarNaFila(existente.id)
      : await this.inscricaoRepository.create(eventoId, usuarioId, 'LISTA_ESPERA');

    return { ...inscricao, posicaoNaFila: await this.posicao(eventoId, inscricao.entrouNaFilaEm!) };
  }

  async sair(eventoId: string, usuarioId: string) {
    const existente = await this.inscricaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    if (existente?.status !== 'LISTA_ESPERA') throw new AppError('Você não está na lista de espera', 404);
    await this.inscricaoRepository.updateStatus(existente.id, 'CANCELADA');
  }

  /** Posição (1 = próximo a ser chamado) de quem entrou na fila em `entrouEm`. */
  async posicao(eventoId: string, entrouEm: Date) {
    return (await this.inscricaoRepository.countNaFilaAntesDe(eventoId, entrouEm)) + 1;
  }

  /**
   * Enquanto houver vaga e gente na fila, confirma quem chegou primeiro. Cada
   * promoção roda numa transação que reconfere a lotação, para dois
   * cancelamentos simultâneos não promoverem a mesma pessoa duas vezes.
   */
  async promover(eventoId: string): Promise<number> {
    let promovidos = 0;

    for (;;) {
      const promovida = await prisma.$transaction(async (tx) => {
        const evento = await tx.evento.findUnique({ where: { id: eventoId } });
        if (!evento || evento.status !== 'published' || evento.dataHora.getTime() < Date.now()) return null;

        const confirmadas = await tx.inscricao.count({ where: { eventoId, status: 'CONFIRMADA' } });
        if (evento.capacidade !== null && confirmadas >= evento.capacidade) return null;

        const primeiro = await tx.inscricao.findFirst({
          where: { eventoId, status: 'LISTA_ESPERA' },
          orderBy: { entrouNaFilaEm: 'asc' },
        });
        if (!primeiro) return null;

        const atualizada = await tx.inscricao.update({
          where: { id: primeiro.id },
          data: { status: 'CONFIRMADA', entrouNaFilaEm: null },
          include: { usuario: { select: { id: true, name: true, email: true } } },
        });
        return { inscricao: atualizada, evento };
      });

      if (!promovida) return promovidos;
      promovidos++;

      const { inscricao, evento } = promovida;
      await this.notificacaoService.notificar([inscricao.usuarioId], {
        tipo: 'vaga_liberada',
        titulo: 'Sua vaga foi liberada',
        mensagem: `Você saiu da lista de espera e está inscrito em ${evento.titulo}. O ingresso já está em Minhas inscrições.`,
        link: `/pages/eventos/${evento.id}`,
      });

      void sendMail({
        to: inscricao.usuario.email,
        subject: `Vaga liberada: ${evento.titulo}`,
        html: emailLayout({
          titulo: 'Sua vaga foi liberada',
          conteudo: `<p style="margin:0 0 16px">Boa notícia, ${escapeHtml(inscricao.usuario.name)}! Abriu uma vaga em <strong style="color:#fafafc">${escapeHtml(evento.titulo)}</strong> e ela é sua: você saiu da lista de espera e já está inscrito.</p>
            <table role="presentation" cellpadding="0" cellspacing="0">
              ${emailDetalhe('Quando', dataEmail.format(evento.dataHora))}
              ${emailDetalhe('Local', evento.local)}
              ${emailDetalhe('Ingresso', inscricao.codigoCheckin)}
            </table>`,
          botao: { texto: 'Ver meu ingresso', href: `${env.FRONTEND_URL}/pages/minhas-inscricoes` },
          rodape: 'Não vai mais poder ir? Cancele a inscrição para a vaga passar para a próxima pessoa da fila.',
        }),
      }).catch((error) => console.error('Falha ao enviar e-mail de vaga liberada:', error));
    }
  }
}
