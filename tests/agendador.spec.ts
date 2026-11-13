import { prisma } from '../src/config/prisma';
import * as mailerConfig from '../src/config/mailer';
import { AgendadorService } from '../src/services/agendador.service';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';

const sendMailMock = jest.spyOn(mailerConfig, 'sendMail');

const HORA = 60 * 60 * 1000;

describe('Agendador de lembretes e pedidos de avaliação', () => {
  const sufixo = Date.now();
  const service = new AgendadorService();
  let organizadorId: string;
  let participanteId: string;
  const inscricoes: Record<string, string> = {};

  beforeAll(async () => {
    const org = await prisma.user.create({
      data: { name: 'Org Agendador', email: `agendador-org-${sufixo}@email.com`, password: 'hashed', role: 'organizador' },
    });
    const participante = await prisma.user.create({
      data: { name: 'Participante Agendador', email: `agendador-p-${sufixo}@email.com`, password: 'hashed', role: 'participante' },
    });
    organizadorId = org.id;
    participanteId = participante.id;

    const casos: Record<string, { horas: number; status?: string }> = {
      amanha: { horas: 20 },
      semana: { horas: 24 * 5 },
      rascunho: { horas: 10, status: 'draft' },
      ontem: { horas: -20 },
      agoraPouco: { horas: -1 },
      antigo: { horas: -24 * 10 },
    };

    for (const [nome, caso] of Object.entries(casos)) {
      const evento = await prisma.evento.create({
        data: {
          titulo: `Agendador ${nome}`,
          descricao: 'Evento da suíte do agendador.',
          categoria: 'Tecnologia',
          dataHora: new Date(Date.now() + caso.horas * HORA),
          local: 'Sobral, CE',
          status: caso.status ?? 'published',
          organizadorId,
        },
      });
      const inscricao = await prisma.inscricao.create({
        data: { eventoId: evento.id, usuarioId: participanteId, codigoCheckin: gerarCodigoCheckin() },
      });
      inscricoes[nome] = inscricao.id;
    }
  });

  beforeEach(() => {
    sendMailMock.mockReset();
    sendMailMock.mockResolvedValue({ accepted: ['mock'] } as never);
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.user.deleteMany({ where: { id: { in: [organizadorId, participanteId] } } });
  });

  const buscar = (nome: string) => prisma.inscricao.findUniqueOrThrow({ where: { id: inscricoes[nome] } });

  it('envia lembrete (e-mail + notificação) só para eventos publicados das próximas 24h', async () => {
    await service.enviarLembretes();

    expect((await buscar('amanha')).lembreteEnviadoEm).not.toBeNull();
    expect((await buscar('semana')).lembreteEnviadoEm).toBeNull();
    expect((await buscar('rascunho')).lembreteEnviadoEm).toBeNull();
    expect((await buscar('ontem')).lembreteEnviadoEm).toBeNull();

    const emails = sendMailMock.mock.calls.filter(([opcoes]) => opcoes.subject === 'Lembrete: Agendador amanha é amanhã');
    expect(emails).toHaveLength(1);
    expect(emails[0][0].html).toContain((await buscar('amanha')).codigoCheckin);

    const aviso = await prisma.notificacao.findFirst({ where: { usuarioId: participanteId, tipo: 'lembrete' } });
    expect(aviso?.mensagem).toContain('Agendador amanha');
  });

  it('não repete o lembrete na rodada seguinte', async () => {
    await service.enviarLembretes();
    const repetidos = sendMailMock.mock.calls.filter(([opcoes]) => opcoes.subject === 'Lembrete: Agendador amanha é amanhã');
    expect(repetidos).toHaveLength(0);
    expect(await prisma.notificacao.count({ where: { usuarioId: participanteId, tipo: 'lembrete' } })).toBe(1);
  });

  it('SMTP fora do ar não trava a rodada: a notificação sai e o lembrete fica marcado', async () => {
    const evento = await prisma.evento.create({
      data: {
        titulo: 'Agendador smtp',
        descricao: 'Evento da suíte do agendador.',
        categoria: 'Tecnologia',
        dataHora: new Date(Date.now() + 3 * HORA),
        local: 'Sobral, CE',
        organizadorId,
      },
    });
    const inscricao = await prisma.inscricao.create({
      data: { eventoId: evento.id, usuarioId: participanteId, codigoCheckin: gerarCodigoCheckin() },
    });
    sendMailMock.mockRejectedValue(new Error('SMTP fora do ar'));
    const erro = jest.spyOn(console, 'error').mockImplementation(() => {});

    await service.enviarLembretes();

    erro.mockRestore();
    const atualizada = await prisma.inscricao.findUniqueOrThrow({ where: { id: inscricao.id } });
    expect(atualizada.lembreteEnviadoEm).not.toBeNull();
  });

  it('pede avaliação de eventos que terminaram entre 2 horas e 7 dias atrás, uma vez só', async () => {
    await service.pedirAvaliacoes();

    expect((await buscar('ontem')).avaliacaoSolicitadaEm).not.toBeNull();
    expect((await buscar('agoraPouco')).avaliacaoSolicitadaEm).toBeNull();
    expect((await buscar('antigo')).avaliacaoSolicitadaEm).toBeNull();
    expect((await buscar('amanha')).avaliacaoSolicitadaEm).toBeNull();

    await service.pedirAvaliacoes();
    const pedidos = await prisma.notificacao.findMany({ where: { usuarioId: participanteId, tipo: 'avaliar_evento' } });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].link).toMatch(/#avaliacoes$/);
  });

  it('não pede avaliação a quem já avaliou, mas marca a inscrição como resolvida', async () => {
    const evento = await prisma.evento.create({
      data: {
        titulo: 'Agendador ja avaliado',
        descricao: 'Evento da suíte do agendador.',
        categoria: 'Tecnologia',
        dataHora: new Date(Date.now() - 30 * HORA),
        local: 'Sobral, CE',
        organizadorId,
      },
    });
    const inscricao = await prisma.inscricao.create({
      data: { eventoId: evento.id, usuarioId: participanteId, codigoCheckin: gerarCodigoCheckin() },
    });
    await prisma.avaliacao.create({ data: { eventoId: evento.id, usuarioId: participanteId, nota: 5 } });
    const antes = await prisma.notificacao.count({ where: { usuarioId: participanteId, tipo: 'avaliar_evento' } });

    await service.pedirAvaliacoes();

    expect(await prisma.notificacao.count({ where: { usuarioId: participanteId, tipo: 'avaliar_evento' } })).toBe(antes);
    const atualizada = await prisma.inscricao.findUniqueOrThrow({ where: { id: inscricao.id } });
    expect(atualizada.avaliacaoSolicitadaEm).not.toBeNull();
  });
});
