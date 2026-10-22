import { Evento, StatusInscricao } from '@prisma/client';
import { InscricaoRepository } from '../repositories/inscricao.repository';
import { EventRepository } from '../repositories/event.repository';
import { UserRepository } from '../repositories/UserRepository';
import { AppError } from '../errors/AppError';
import { sendMail } from '../config/mailer';
import { serializeEvento } from './event.service';
import { emailDetalhe, emailLayout, escapeHtml } from '../utils/emailLayout';

export interface ListMyRegistrationsDTO {
  page: number;
  pageSize: number;
  status?: StatusInscricao;
  periodo?: 'futuros' | 'passados';
}

export class InscricaoService {
  private inscricaoRepository: InscricaoRepository;
  private eventRepository: EventRepository;
  private userRepository: UserRepository;

  constructor() {
    this.inscricaoRepository = new InscricaoRepository();
    this.eventRepository = new EventRepository();
    this.userRepository = new UserRepository();
  }

  async inscrever(eventoId: string, usuarioId: string) {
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

    if (evento.capacidade !== null) {
      const confirmadas = await this.inscricaoRepository.countConfirmadas(eventoId);
      if (confirmadas >= evento.capacidade) throw new AppError('Vagas esgotadas', 409);
    }

    // Cancelar só muda o status, então quem volta reaproveita a mesma linha
    // (o índice único em eventoId+usuarioId não deixa criar outra).
    const inscricao = existente
      ? await this.inscricaoRepository.updateStatus(existente.id, 'CONFIRMADA')
      : await this.inscricaoRepository.create(eventoId, usuarioId);

    // Sem await: SMTP fora do ar não pode atrasar nem derrubar a inscrição.
    void this.enviarEmailConfirmacao(usuarioId, evento);

    return inscricao;
  }

  async cancelar(eventoId: string, usuarioId: string): Promise<void> {
    const inscricao = await this.inscricaoRepository.findByEventoEUsuario(eventoId, usuarioId);
    if (!inscricao || inscricao.status !== 'CONFIRMADA') {
      throw new AppError('Inscrição não encontrada', 404);
    }

    await this.inscricaoRepository.updateStatus(inscricao.id, 'CANCELADA');
  }

  async listarParticipantes(eventoId: string, page: number, pageSize: number) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);

    const result = await this.inscricaoRepository.findParticipantes(eventoId, page, pageSize);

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
      data: result.data.map((inscricao) => ({
        id: inscricao.id,
        status: inscricao.status,
        createdAt: inscricao.createdAt,
        usuario: inscricao.usuario,
      })),
    };
  }

  async listarMinhasInscricoes(usuarioId: string, filtros: ListMyRegistrationsDTO) {
    const result = await this.inscricaoRepository.findByUsuario({ usuarioId, ...filtros });

    return {
      ...result,
      data: result.data.map((inscricao) => ({
        id: inscricao.id,
        status: inscricao.status,
        createdAt: inscricao.createdAt,
        evento: serializeEvento(inscricao.evento),
      })),
    };
  }

  private async enviarEmailConfirmacao(usuarioId: string, evento: Evento) {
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
            </table>`,
          botao: { texto: 'Ver evento', href: `${frontendUrl}/pages/eventos/${evento.id}` },
          rodape: 'Não vai mais poder ir? Cancele a inscrição na página do evento para liberar a vaga.',
        }),
      });
    } catch (error) {
      console.error('Falha ao enviar e-mail de confirmação de inscrição (a inscrição foi salva):', error);
    }
  }
}
