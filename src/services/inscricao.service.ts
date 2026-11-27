import { Evento, StatusInscricao } from '@prisma/client';
import { InscricaoRepository } from '../repositories/inscricao.repository';
import { EventRepository } from '../repositories/event.repository';
import { UserRepository } from '../repositories/UserRepository';
import { AppError } from '../errors/AppError';
import { sendMail } from '../config/mailer';
import { serializeEvento } from './event.service';
import { emailDetalhe, emailLayout, escapeHtml } from '../utils/emailLayout';
import { normalizarCodigoCheckin } from '../utils/codigoCheckin';
import { AvaliacaoRepository } from '../repositories/avaliacao.repository';
import { NotificacaoService } from './notificacao.service';
import { ListaEsperaService } from './listaEspera.service';
import { asaasConfigurado, criarCobrancaIngresso, documentoValido, removerCobranca } from './asaas.service';
import { prisma } from '../config/prisma';

/** Prazo da fatura do ingresso: até o dia do evento, no máximo 3 dias. */
function vencimentoFatura(dataEvento: Date): Date {
  const limite = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  return dataEvento < limite ? new Date(Math.max(dataEvento.getTime(), Date.now())) : limite;
}

function eventoPago(evento: Evento): boolean {
  return !evento.gratuito && evento.preco !== null && Number(evento.preco) > 0;
}

export interface ListMyRegistrationsDTO {
  page: number;
  pageSize: number;
  status?: StatusInscricao | StatusInscricao[];
  periodo?: 'futuros' | 'passados';
}

export interface CheckinDTO {
  codigo?: string;
  inscricaoId?: string;
}

export class InscricaoService {
  private inscricaoRepository: InscricaoRepository;
  private eventRepository: EventRepository;
  private userRepository: UserRepository;
  private avaliacaoRepository: AvaliacaoRepository;
  private notificacaoService: NotificacaoService;
  private listaEspera: ListaEsperaService;

  constructor() {
    this.inscricaoRepository = new InscricaoRepository();
    this.eventRepository = new EventRepository();
    this.userRepository = new UserRepository();
    this.avaliacaoRepository = new AvaliacaoRepository();
    this.notificacaoService = new NotificacaoService();
    this.listaEspera = new ListaEsperaService();
  }

  async inscrever(eventoId: string, usuarioId: string, cpf?: string) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);

    if (evento.status !== 'published') {
      throw new AppError('Não é possível se inscrever em um evento em rascunho', 400);
    }
    if (evento.dataHora.getTime() < Date.now()) {
      throw new AppError('Este evento já foi encerrado', 400);
    }
    if (evento.organizadorId === usuarioId) {
      throw new AppError('O organizador não pode se inscrever no próprio evento', 403);
    }

    const existente = await this.inscricaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    if (existente?.status === 'CONFIRMADA') {
      throw new AppError('Você já está inscrito neste evento', 409);
    }
    // Já tem fatura aberta: devolve a mesma, em vez de gerar outra cobrança.
    if (existente?.status === 'PENDENTE_PAGAMENTO' && existente.checkoutUrl) {
      return existente;
    }

    if (evento.capacidade !== null) {
      const confirmadas = await this.inscricaoRepository.countConfirmadas(eventoId);
      if (confirmadas >= evento.capacidade) throw new AppError('Vagas esgotadas', 409);
    }

    if (eventoPago(evento)) return this.inscreverComPagamento(evento, usuarioId, existente?.id, cpf);

    // Cancelar só muda o status, então quem volta reaproveita a mesma linha
    // (o índice único em eventoId+usuarioId não deixa criar outra).
    const inscricao = existente
      ? await this.inscricaoRepository.updateStatus(existente.id, 'CONFIRMADA')
      : await this.inscricaoRepository.create(eventoId, usuarioId);

    this.avisarConfirmacao(usuarioId, evento, inscricao.codigoCheckin);
    return inscricao;
  }

  /**
   * Evento pago: a inscrição nasce PENDENTE_PAGAMENTO com a fatura da Asaas e
   * só vira CONFIRMADA quando o webhook avisa que o pagamento entrou.
   */
  private async inscreverComPagamento(evento: Evento, usuarioId: string, existenteId: string | undefined, cpf?: string) {
    if (!asaasConfigurado()) {
      throw new AppError('Pagamentos indisponíveis no momento. Tente novamente mais tarde.', 503);
    }

    const usuario = await this.userRepository.findById(usuarioId);
    if (!usuario) throw new AppError('Utilizador não encontrado', 404);

    const documento = (cpf ?? usuario.cpf ?? '').replace(/\D/g, '');
    if (!documento) {
      throw new AppError('Informe seu CPF para gerar o pagamento.', 400, { cpf: ['Informe seu CPF.'] });
    }
    if (!documentoValido(documento)) {
      throw new AppError('CPF inválido.', 400, { cpf: ['CPF inválido.'] });
    }
    if (documento !== usuario.cpf) await this.userRepository.update(usuarioId, { cpf: documento });

    const pendente = existenteId
      ? await this.inscricaoRepository.updateStatus(existenteId, 'PENDENTE_PAGAMENTO')
      : await this.inscricaoRepository.create(evento.id, usuarioId, 'PENDENTE_PAGAMENTO');

    try {
      const cobranca = await criarCobrancaIngresso({
        usuario: { id: usuario.id, name: usuario.name, email: usuario.email, cpf: documento },
        valor: Number(evento.preco),
        descricao: `Ingresso: ${evento.titulo}`.slice(0, 500),
        inscricaoId: pendente.id,
        vencimento: vencimentoFatura(evento.dataHora),
      });
      return prisma.inscricao.update({
        where: { id: pendente.id },
        data: { asaasPaymentId: cobranca.id, checkoutUrl: cobranca.invoiceUrl },
      });
    } catch (error) {
      await this.inscricaoRepository.updateStatus(pendente.id, 'CANCELADA');
      console.error('[Asaas] Falha ao criar cobrança:', error);
      const detalhe = error instanceof Error ? error.message : '';
      throw new AppError(`Não foi possível gerar o pagamento. ${detalhe}`.trim(), 502);
    }
  }

  /** Chamado pelo webhook da Asaas quando o pagamento entra. */
  async confirmarPagamento(inscricaoId: string, paymentId: string, valor: number) {
    const inscricao = await prisma.inscricao.update({
      where: { id: inscricaoId },
      data: { status: 'CONFIRMADA', asaasPaymentId: paymentId, valorPago: valor, pagoEm: new Date(), checkoutUrl: null },
      include: { evento: true },
    });
    this.avisarConfirmacao(inscricao.usuarioId, inscricao.evento, inscricao.codigoCheckin);
    return inscricao;
  }

  private avisarConfirmacao(usuarioId: string, evento: Evento, codigoCheckin: string) {
    // Sem await: SMTP fora do ar não pode atrasar nem derrubar a inscrição.
    void this.enviarEmailConfirmacao(usuarioId, evento, codigoCheckin);
    void this.notificacaoService.notificar([usuarioId], {
      tipo: 'inscricao',
      titulo: 'Inscrição confirmada',
      mensagem: `Sua vaga em ${evento.titulo} está garantida. O ingresso fica em Minhas inscrições.`,
      link: '/pages/minhas-inscricoes',
    });
  }

  async cancelar(eventoId: string, usuarioId: string): Promise<void> {
    const inscricao = await this.inscricaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    if (!inscricao || (inscricao.status !== 'CONFIRMADA' && inscricao.status !== 'PENDENTE_PAGAMENTO')) {
      throw new AppError('Inscrição não encontrada', 404);
    }

    // Desistiu antes de pagar: só apaga a fatura, não havia vaga confirmada.
    if (inscricao.status === 'PENDENTE_PAGAMENTO') {
      await prisma.inscricao.update({ where: { id: inscricao.id }, data: { status: 'CANCELADA', checkoutUrl: null } });
      if (inscricao.asaasPaymentId) void removerCobranca(inscricao.asaasPaymentId);
      return;
    }

    await this.inscricaoRepository.updateStatus(inscricao.id, 'CANCELADA');

    // A vaga que abriu vai para o primeiro da lista de espera.
    try {
      await this.listaEspera.promover(eventoId);
    } catch (error) {
      console.error('Falha ao promover a lista de espera (o cancelamento foi salvo):', error);
    }
  }

  async listarParticipantes(eventoId: string, page: number, pageSize: number, busca?: string) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);

    const [result, confirmados, checkins] = await Promise.all([
      this.inscricaoRepository.findParticipantes(eventoId, page, pageSize, busca),
      this.inscricaoRepository.countConfirmadas(eventoId),
      this.inscricaoRepository.countCheckins(eventoId),
    ]);

    return {
      ...result,
      // Resumo do evento para a tela não precisar de um GET /events/:id à parte
      // (que contaria visualização a cada vez que o organizador abre a lista).
      evento: {
        id: evento.id,
        titulo: evento.titulo,
        dataHora: evento.dataHora,
        capacidade: evento.capacidade,
      },
      // Totais do evento inteiro, independentes da busca e da página.
      resumo: { confirmados, checkins },
      data: result.data.map((inscricao) => ({
        id: inscricao.id,
        status: inscricao.status,
        createdAt: inscricao.createdAt,
        checkinEm: inscricao.checkinEm,
        usuario: inscricao.usuario,
      })),
    };
  }

  /**
   * Marca presença pelo código do ingresso (QR Code) ou pelo id da inscrição
   * (botão na lista). Repetir o check-in não é erro: responde 200 com
   * `jaRealizado: true` para a tela da portaria avisar "já entrou às 19h02".
   */
  async checkin(eventoId: string, dados: CheckinDTO) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);
    if (evento.status !== 'published') {
      throw new AppError('Publique o evento antes de fazer check-in', 400);
    }

    const inscricao = dados.codigo
      ? await this.inscricaoRepository.findByCodigo(normalizarCodigoCheckin(dados.codigo))
      : await this.inscricaoRepository.findById(dados.inscricaoId!);

    if (!inscricao || inscricao.eventoId !== eventoId) {
      throw new AppError('Ingresso não encontrado para este evento', 404);
    }
    if (inscricao.status === 'LISTA_ESPERA') {
      throw new AppError('Esta pessoa está na lista de espera, sem vaga confirmada', 409);
    }
    if (inscricao.status !== 'CONFIRMADA') {
      throw new AppError('Esta inscrição foi cancelada', 409);
    }

    if (inscricao.checkinEm) {
      return { ...this.resumoCheckin(inscricao), jaRealizado: true };
    }

    const atualizada = await this.inscricaoRepository.marcarCheckin(inscricao.id, new Date());

    void this.notificacaoService.notificar([inscricao.usuarioId], {
      tipo: 'checkin',
      titulo: 'Presença confirmada',
      mensagem: `Seu check-in em ${evento.titulo} foi registrado. Aproveite o evento!`,
      link: `/pages/eventos/${evento.id}`,
    });

    return { ...this.resumoCheckin(atualizada), jaRealizado: false };
  }

  async desfazerCheckin(eventoId: string, inscricaoId: string) {
    const inscricao = await this.inscricaoRepository.findById(inscricaoId);
    if (!inscricao || inscricao.eventoId !== eventoId) {
      throw new AppError('Inscrição não encontrada', 404);
    }
    if (!inscricao.checkinEm) {
      throw new AppError('Este participante ainda não fez check-in', 409);
    }

    return this.resumoCheckin(await this.inscricaoRepository.marcarCheckin(inscricao.id, null));
  }

  private resumoCheckin(inscricao: {
    id: string;
    checkinEm: Date | null;
    usuario: { id: string; name: string; email: string };
  }) {
    return { inscricaoId: inscricao.id, checkinEm: inscricao.checkinEm, usuario: inscricao.usuario };
  }

  async listarMinhasInscricoes(usuarioId: string, filtros: ListMyRegistrationsDTO) {
    const result = await this.inscricaoRepository.findByUsuario({ usuarioId, ...filtros });

    // Minha nota em cada evento da página, numa consulta só, para o card saber
    // se mostra "Avaliar" ou as estrelas já dadas.
    const minhasAvaliacoes = await this.avaliacaoRepository.findByUsuarioEEventos(
      usuarioId,
      result.data.map((inscricao) => inscricao.eventoId),
    );
    const agora = Date.now();
    const posicoes = new Map<string, number>();
    for (const inscricao of result.data) {
      if (inscricao.status === 'LISTA_ESPERA' && inscricao.entrouNaFilaEm) {
        posicoes.set(inscricao.id, await this.listaEspera.posicao(inscricao.eventoId, inscricao.entrouNaFilaEm));
      }
    }

    return {
      ...result,
      data: result.data.map((inscricao) => {
        const avaliacao = minhasAvaliacoes.get(inscricao.eventoId) ?? null;
        const encerrado = inscricao.evento.dataHora.getTime() < agora;
        return {
          id: inscricao.id,
          status: inscricao.status,
          createdAt: inscricao.createdAt,
          codigoCheckin: inscricao.codigoCheckin,
          checkinEm: inscricao.checkinEm,
          checkoutUrl: inscricao.status === 'PENDENTE_PAGAMENTO' ? inscricao.checkoutUrl : null,
          valorPago: inscricao.valorPago === null ? null : Number(inscricao.valorPago),
          posicaoNaFila: posicoes.get(inscricao.id) ?? null,
          minhaAvaliacao: avaliacao,
          podeAvaliar: encerrado && inscricao.status === 'CONFIRMADA',
          evento: serializeEvento(inscricao.evento),
        };
      }),
    };
  }

  private async enviarEmailConfirmacao(usuarioId: string, evento: Evento, codigoCheckin: string) {
    try {
      const usuario = await this.userRepository.findById(usuarioId);
      if (!usuario) return;

      const quando = evento.dataHora.toLocaleString('pt-BR', {
        dateStyle: 'full',
        timeStyle: 'short',
        timeZone: 'America/Fortaleza',
      });
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

      await sendMail({
        to: usuario.email,
        subject: `Inscrição confirmada: ${evento.titulo}`,
        html: emailLayout({
          titulo: 'Inscrição confirmada',
          conteudo: `<p style="margin:0 0 16px">Olá, ${escapeHtml(usuario.name)}! Sua vaga em <strong style="color:#fafafc">${escapeHtml(evento.titulo)}</strong> está garantida.</p>
            <table role="presentation" cellpadding="0" cellspacing="0">
              ${emailDetalhe('Quando', quando)}
              ${emailDetalhe('Local', evento.local)}
              ${evento.endereco ? emailDetalhe('Endereço', evento.endereco) : ''}
              ${emailDetalhe('Ingresso', codigoCheckin)}
            </table>
            <p style="margin:16px 0 0">No dia, mostre o QR Code do ingresso (em Minhas inscrições) ou informe o código acima na entrada.</p>`,
          botao: { texto: 'Ver meu ingresso', href: `${frontendUrl}/pages/minhas-inscricoes` },
          rodape: 'Não vai mais poder ir? Cancele a inscrição na página do evento para liberar a vaga.',
        }),
      });
    } catch (error) {
      console.error('Falha ao enviar e-mail de confirmação de inscrição (a inscrição foi salva):', error);
    }
  }
}
