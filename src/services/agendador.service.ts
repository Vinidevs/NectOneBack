import { InscricaoRepository } from '../repositories/inscricao.repository';
import { NotificacaoService } from './notificacao.service';
import { AvaliacaoRepository } from '../repositories/avaliacao.repository';
import { sendMail } from '../config/mailer';
import { env } from '../config/env';
import { emailDetalhe, emailLayout, escapeHtml } from '../utils/emailLayout';

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;
/** Quantas inscrições cada rodada processa, para uma rodada não segurar o banco. */
const LOTE = 200;

const dataEmail = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'America/Fortaleza',
});
const horaAviso = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Fortaleza',
});

/**
 * Tarefas periódicas de notificação. Cada inscrição recebe cada aviso uma vez
 * só: as colunas `lembreteEnviadoEm` e `avaliacaoSolicitadaEm` marcam o envio.
 */
export class AgendadorService {
  private inscricaoRepository = new InscricaoRepository();
  private notificacaoService = new NotificacaoService();
  private avaliacaoRepository = new AvaliacaoRepository();

  /** Lembrete por e-mail + notificação para eventos das próximas 24 horas. */
  async enviarLembretes(agora = new Date()) {
    const inscricoes = await this.inscricaoRepository.findParaLembrete(
      agora,
      new Date(agora.getTime() + DIA),
      LOTE,
    );

    let enviados = 0;
    for (const inscricao of inscricoes) {
      const { evento, usuario } = inscricao;

      await this.notificacaoService.notificar([usuario.id], {
        tipo: 'lembrete',
        titulo: 'Seu evento está chegando',
        mensagem: `${evento.titulo} começa ${horaAviso.format(evento.dataHora)}, em ${evento.local}. Leve o seu ingresso!`,
        link: `/pages/eventos/${evento.id}`,
      });

      try {
        await sendMail({
          to: usuario.email,
          subject: `Lembrete: ${evento.titulo} é amanhã`,
          html: emailLayout({
            titulo: 'Seu evento está chegando',
            conteudo: `<p style="margin:0 0 16px">Olá, ${escapeHtml(usuario.name)}! Passando para lembrar que <strong style="color:#fafafc">${escapeHtml(evento.titulo)}</strong> acontece em breve.</p>
              <table role="presentation" cellpadding="0" cellspacing="0">
                ${emailDetalhe('Quando', dataEmail.format(evento.dataHora))}
                ${emailDetalhe('Local', evento.local)}
                ${evento.endereco ? emailDetalhe('Endereço', evento.endereco) : ''}
                ${emailDetalhe('Ingresso', inscricao.codigoCheckin)}
              </table>`,
            botao: { texto: 'Ver meu ingresso', href: `${env.FRONTEND_URL}/pages/minhas-inscricoes` },
            rodape: 'Não vai mais poder ir? Cancele a inscrição na página do evento para liberar a vaga.',
          }),
        });
      } catch (error) {
        // A notificação no app já saiu; o e-mail não é reenviado para não repetir o aviso.
        console.error('Falha ao enviar lembrete por e-mail:', error);
      }

      await this.inscricaoRepository.marcarLembreteEnviado(inscricao.id);
      enviados++;
    }

    return enviados;
  }

  /**
   * Pede avaliação a quem participou de eventos que terminaram há pelo menos
   * 2 horas (e no máximo 7 dias: depois disso o convite perde o sentido).
   */
  async pedirAvaliacoes(agora = new Date()) {
    const inscricoes = await this.inscricaoRepository.findParaPedirAvaliacao(
      new Date(agora.getTime() - 7 * DIA),
      new Date(agora.getTime() - 2 * HORA),
      LOTE,
    );

    // Quem já avaliou (pelo detalhe do evento, antes do convite) não recebe o pedido.
    const jaAvaliaram = await this.avaliacaoRepository.findPares(
      inscricoes.map((i) => ({ eventoId: i.evento.id, usuarioId: i.usuarioId })),
    );

    for (const inscricao of inscricoes) {
      if (jaAvaliaram.has(`${inscricao.evento.id}:${inscricao.usuarioId}`)) continue;
      await this.notificacaoService.notificar([inscricao.usuarioId], {
        tipo: 'avaliar_evento',
        titulo: 'Como foi o evento?',
        mensagem: `Conte o que achou de ${inscricao.evento.titulo}. Sua avaliação ajuda o organizador e outros participantes.`,
        link: `/pages/eventos/${inscricao.evento.id}#avaliacoes`,
      });
    }

    await this.inscricaoRepository.marcarAvaliacaoSolicitada(inscricoes.map((i) => i.id));
    return inscricoes.length;
  }

  async executar(agora = new Date()) {
    const lembretes = await this.enviarLembretes(agora);
    const avaliacoes = await this.pedirAvaliacoes(agora);
    return { lembretes, avaliacoes };
  }
}
