import { InscricaoRepository } from '../repositories/inscricao.repository';
import { EventRepository } from '../repositories/event.repository';
import { UserRepository } from '../repositories/UserRepository';
import { AppError } from '../errors/AppError';
import { sendMail } from '../config/mailer';

export class InscricaoService {
  private inscricaoRepository: InscricaoRepository;
  private eventRepository: EventRepository;
  private userRepository: UserRepository;

  constructor() {
    this.inscricaoRepository = new InscricaoRepository();
    this.eventRepository = new EventRepository();
    this.userRepository = new UserRepository();
  }

  async register(usuarioId: string, eventoId: string) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);
    if (evento.status !== 'published') throw new AppError('Não é possível se inscrever em um evento não publicado', 400);
    if (evento.organizadorId === usuarioId) throw new AppError('O organizador não pode se inscrever no próprio evento', 403);

    const inscricaoExistente = await this.inscricaoRepository.findByUserAndEvent(usuarioId, eventoId);

    if (inscricaoExistente && inscricaoExistente.status === 'confirmada') {
      throw new AppError('Você já está inscrito neste evento', 409);
    }

    if (inscricaoExistente && inscricaoExistente.status === 'cancelada') {
      if (evento.capacidade) {
        const count = await this.inscricaoRepository.countConfirmadas(eventoId);
        if (count >= evento.capacidade) throw new AppError('Evento lotado', 409);
      }
      const reativada = await this.inscricaoRepository.updateStatus(inscricaoExistente.id, 'confirmada');
      this.sendConfirmationEmail(usuarioId, evento).catch(console.error);
      return reativada;
    }

    if (evento.capacidade) {
      const count = await this.inscricaoRepository.countConfirmadas(eventoId);
      if (count >= evento.capacidade) throw new AppError('Evento lotado', 409);
    }

    const novaInscricao = await this.inscricaoRepository.create(usuarioId, eventoId);
    this.sendConfirmationEmail(usuarioId, evento).catch(console.error);
    return novaInscricao;
  }

  async cancel(usuarioId: string, eventoId: string) {
    const inscricao = await this.inscricaoRepository.findByUserAndEvent(usuarioId, eventoId);
    if (!inscricao || inscricao.status !== 'confirmada') {
      throw new AppError('Inscrição não encontrada', 404);
    }
    return this.inscricaoRepository.updateStatus(inscricao.id, 'cancelada');
  }

  async listParticipants(eventoId: string, page: number, pageSize: number) {
    const evento = await this.eventRepository.findById(eventoId);
    if (!evento) throw new AppError('Evento não encontrado', 404);

    const result = await this.inscricaoRepository.findParticipantsByEvent(eventoId, page, pageSize);
    
    // Remove dados sensíveis do usuário, deixa só id, name e email
    const sanitizedData = result.data.map((i: any) => ({
      id: i.id,
      status: i.status,
      createdAt: i.createdAt,
      usuario: {
        id: i.usuario.id,
        name: i.usuario.name,
        email: i.usuario.email,
      },
    }));

    return { ...result, data: sanitizedData };
  }

  async listMyRegistrations(usuarioId: string, page: number, pageSize: number, status?: string) {
    const result = await this.inscricaoRepository.findByUser(usuarioId, page, pageSize, status);
    
    // Sanitiza o evento para não vazar senha do organizador
    const sanitizedData = result.data.map((i: any) => ({
      id: i.id,
      status: i.status,
      createdAt: i.createdAt,
      evento: {
        ...i.evento,
        organizador: {
          id: i.evento.organizador.id,
          name: i.evento.organizador.name,
          email: i.evento.organizador.email,
        },
        preco: i.evento.preco !== null ? Number(i.evento.preco) : null,
      },
    }));

    return { ...result, data: sanitizedData };
  }

  private async sendConfirmationEmail(usuarioId: string, evento: any) {
    try {
      const usuario = await this.userRepository.findById(usuarioId);
      if (!usuario) return;
      const dataFormatada = new Date(evento.dataHora).toLocaleDateString('pt-BR');
      await sendMail({
        to: usuario.email,
        subject: `Inscrição confirmada: ${evento.titulo}`,
        html: `<h1>Inscrição Confirmada</h1><p>Olá, ${usuario.name}!</p><p>Sua inscrição no evento <strong>${evento.titulo}</strong> foi confirmada.</p><ul><li><strong>Data:</strong> ${dataFormatada}</li><li><strong>Local:</strong> ${evento.local}</li><li><strong>Endereço:</strong> ${evento.endereco || 'Não informado'}</li></ul>`,
      });
    } catch (error) {
      console.error('Erro ao enviar e-mail de confirmação, mas a inscrição foi salva:', error);
    }
  }
}