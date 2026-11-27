import { PrismaClient, StatusInscricao } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';
// Carrega o env da API (DATABASE_URL, S3_*...): rode o seed com o mesmo .env da API.
import { salvarImagem } from '../src/config/storage';

/**
 * Dados de demonstração do NectOne (apresentação de 02/12/2026).
 *
 * - criador@nectone.com  → organizador com comunidades, eventos passados,
 *   futuros, esgotado (lista de espera) e rascunho.
 * - cliente@nectone.com  → participante inscrito em eventos futuros, com
 *   ingresso pago, presença em eventos passados, avaliação e lista de espera.
 *
 * Rodar de novo recria tudo do zero: apaga só os usuários do seed (o cascade
 * leva eventos, inscrições, comunidades etc.) e cria de novo.
 *
 * As capas são baixadas e enviadas para o storage configurado (MinIO em
 * produção). Sem internet, os eventos ficam com o gradiente padrão.
 */

const prisma = new PrismaClient();

const SENHA = 'Nect@2026';

const CRIADOR = { email: 'criador@nectone.com', name: 'Marina Costa' };
const CLIENTE = { email: 'cliente@nectone.com', name: 'Lucas Andrade' };

const FIGURANTES = [
  'Ana Lima', 'Bruno Sousa', 'Carla Mendes', 'Diego Alves', 'Elisa Rocha', 'Felipe Nunes',
  'Gabriela Torres', 'Henrique Prado', 'Isabela Freitas', 'João Pedro Ramos', 'Karina Duarte',
  'Leonardo Bezerra', 'Mariana Farias', 'Nathalia Cruz', 'Otávio Moura', 'Paula Sampaio',
  'Rafael Teixeira', 'Sabrina Lopes', 'Thiago Barros', 'Vanessa Pinheiro',
];

function emailDe(nome: string) {
  return (
    nome
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/\s+/g, '.') + '@exemplo.com'
  );
}

/** Data em horário de Brasília (UTC-3). */
function br(iso: string) {
  return new Date(`${iso}:00-03:00`);
}

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;

// ── Capas ────────────────────────────────────────────────────────────────────

const usadas = new Set<string>();

async function baixarJpeg(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'NectOne-seed' } });
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    return buffer.length > 5000 && buffer[0] === 0xff && buffer[1] === 0xd8 ? buffer : null;
  } catch {
    return null;
  }
}

/**
 * Foto que combina com o tema, via Openverse (busca de imagens Creative
 * Commons, sem chave de API). Sem resultado, cai numa foto genérica do picsum.
 */
async function baixarCapa(tema: string, lock: number): Promise<Buffer | null> {
  try {
    const busca = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(tema)}&page_size=10&aspect_ratio=wide&license_type=commercial`;
    const res = await fetch(busca, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'NectOne-seed' } });
    const dados = (await res.json()) as { results?: { url: string }[] };
    for (const { url } of dados.results ?? []) {
      if (usadas.has(url)) continue;
      const buffer = await baixarJpeg(url);
      if (buffer) {
        usadas.add(url);
        return buffer;
      }
    }
  } catch {
    // cai no fallback
  }
  return baixarJpeg(`https://picsum.photos/seed/nectone-${lock}/1600/800`);
}

async function capa(tema: string, lock: number): Promise<string | null> {
  if (process.env.SEED_SEM_IMAGENS === 'true') return null;
  try {
    const buffer = await baixarCapa(tema, lock);
    if (!buffer) return null;
    const base = process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 3333}`;
    return await salvarImagem(`seed-${randomUUID()}.jpg`, buffer, 'jpg', base);
  } catch (error) {
    console.warn(`Sem capa para "${tema}":`, (error as Error).message);
    return null;
  }
}

// ── Modelo dos dados ─────────────────────────────────────────────────────────

interface InscricaoSeed {
  /** 'cliente' ou índice em FIGURANTES. */
  quem: 'cliente' | number;
  status?: StatusInscricao;
  checkin?: boolean;
  nota?: number;
  comentario?: string;
}

interface EventoSeed {
  titulo: string;
  descricao: string;
  categoria: string;
  dataHora: Date;
  local: string;
  endereco: string;
  latitude: number;
  longitude: number;
  capacidade: number | null;
  preco: number | null;
  tags: string[];
  status?: 'published' | 'draft';
  comunidade?: 'tech' | 'cultura';
  visualizacoes: number;
  tema: string;
  /** Figurantes 0..n-1 inscritos (além das inscrições listadas em `extras`). */
  figurantes: number;
  /** Quantos dos figurantes fizeram check-in (só eventos passados). */
  checkins?: number;
  /** Notas dos primeiros figurantes (só eventos passados). */
  notas?: number[];
  extras?: InscricaoSeed[];
}

const SOBRAL_UFC: [number, number] = [-3.6935, -40.3545];

const EVENTOS: EventoSeed[] = [
  // ── Já aconteceram ─────────────────────────────────────────────────────────
  {
    titulo: 'Noite do Forró Pé de Serra',
    descricao:
      'Trio de forró pé de serra ao vivo, aula de dança para iniciantes às 20h e comidas típicas. Uma noite para dançar até o sol raiar.',
    categoria: 'Shows', dataHora: br('2026-10-24T20:00'), local: 'Sobral, CE',
    endereco: 'Praça de Cuba, Centro', latitude: -3.6886, longitude: -40.3496,
    capacidade: 150, preco: 20, tags: ['forró', 'dança', 'música'], comunidade: 'cultura',
    visualizacoes: 412, tema: 'forro dance party', figurantes: 18, checkins: 16, notas: [5, 5, 4, 5, 4, 5],
  },
  {
    titulo: 'Workshop de Fotografia Urbana',
    descricao:
      'Saída fotográfica pelo centro histórico de Sobral com dicas de composição, luz natural e edição no celular. Traga sua câmera ou smartphone.',
    categoria: 'Cultura', dataHora: br('2026-11-08T15:00'), local: 'Sobral, CE',
    endereco: 'Igreja da Sé, Centro Histórico', latitude: -3.6887, longitude: -40.3512,
    capacidade: 25, preco: 35, tags: ['fotografia', 'ar-livre'], comunidade: 'cultura',
    visualizacoes: 238, tema: 'street photography workshop', figurantes: 14, checkins: 12, notas: [5, 4, 5, 3],
    extras: [{ quem: 'cliente', checkin: true, nota: 5, comentario: 'Aprendi muito sobre luz natural. A saída pelo centro foi incrível!' }],
  },
  {
    titulo: 'Meetup Dev Sobral #12: IA no dia a dia',
    descricao:
      'Palestras curtas sobre como usar IA no desenvolvimento: copilots, agentes e automação de testes. Coffee break e networking no final.',
    categoria: 'Tecnologia', dataHora: br('2026-11-19T19:00'), local: 'Sobral, CE',
    endereco: 'Campus Mucambinho, UFC Sobral', latitude: SOBRAL_UFC[0], longitude: SOBRAL_UFC[1],
    capacidade: 60, preco: null, tags: ['tecnologia', 'ia', 'comunidade'], comunidade: 'tech',
    visualizacoes: 527, tema: 'tech meetup presentation', figurantes: 20, checkins: 17, notas: [5, 5, 4, 5, 5, 3, 4],
    // O cliente foi e ainda não avaliou: na demo dá para mostrar o "Avaliar".
    extras: [{ quem: 'cliente', checkin: true }],
  },

  // ── Depois da apresentação (02/12) ──────────────────────────────────────────
  {
    titulo: 'Café com Código',
    descricao:
      'Encontro informal para conversar sobre carreira, projetos pessoais e trocar experiências com quem está começando ou já está no mercado.',
    categoria: 'Tecnologia', dataHora: br('2026-12-03T08:30'), local: 'Sobral, CE',
    endereco: 'Café Raízes, Av. Dom José, 1200', latitude: -3.6889, longitude: -40.3489,
    capacidade: null, preco: null, tags: ['carreira', 'comunidade'], comunidade: 'tech',
    visualizacoes: 96, tema: 'coffee laptop meeting', figurantes: 7,
  },
  {
    titulo: 'Sarau no Theatro São João',
    descricao:
      'Poesia, música e microfone aberto no teatro mais charmoso de Sobral. Inscreva-se para se apresentar ou só venha prestigiar.',
    categoria: 'Cultura', dataHora: br('2026-12-04T19:00'), local: 'Sobral, CE',
    endereco: 'Praça Dr. José Sabóia, Centro', latitude: -3.6889, longitude: -40.3497,
    capacidade: null, preco: null, tags: ['poesia', 'música'], comunidade: 'cultura',
    visualizacoes: 143, tema: 'theatre auditorium seats', figurantes: 9,
    extras: [{ quem: 'cliente' }],
  },
  {
    titulo: 'Hackathon NectOne 2026',
    descricao:
      '24 horas para tirar uma ideia do papel em equipe. Mentoria com profissionais do mercado, premiação de R$ 5.000 para os três primeiros lugares e muita pizza.',
    categoria: 'Tecnologia', dataHora: br('2026-12-05T09:00'), local: 'Sobral, CE',
    endereco: 'Campus Mucambinho, UFC Sobral', latitude: SOBRAL_UFC[0], longitude: SOBRAL_UFC[1],
    capacidade: 80, preco: null, tags: ['hackathon', 'programação', 'premiação'], comunidade: 'tech',
    visualizacoes: 864, tema: 'hackathon', figurantes: 20,
    extras: [{ quem: 'cliente' }],
  },
  {
    titulo: 'Oficina de Git e GitHub',
    descricao:
      'Oficina prática para quem está começando: commits, branches, pull requests e resolução de conflitos. Leve seu notebook. Ingresso simbólico de R$ 5.',
    categoria: 'Tecnologia', dataHora: br('2026-12-08T14:00'), local: 'Sobral, CE',
    endereco: 'Laboratório 3, UFC Sobral', latitude: SOBRAL_UFC[0], longitude: SOBRAL_UFC[1],
    capacidade: 30, preco: 5, tags: ['git', 'programação', 'iniciantes'], comunidade: 'tech',
    visualizacoes: 121, tema: 'programming workshop laptop', figurantes: 11,
  },
  {
    titulo: 'Workshop de UX Writing',
    descricao:
      'Como escrever interfaces claras: microtextos, mensagens de erro, onboarding e tom de voz. Com exercícios práticos em grupo.',
    categoria: 'Tecnologia', dataHora: br('2026-12-10T09:00'), local: 'Fortaleza, CE',
    endereco: 'Av. Washington Soares, 85, Edson Queiroz', latitude: -3.7552, longitude: -38.4889,
    capacidade: 40, preco: 60, tags: ['design', 'carreira'],
    visualizacoes: 187, tema: 'ux design workshop', figurantes: 13,
  },
  {
    titulo: 'Festival de Verão Sobral',
    descricao:
      'Dois palcos, oito atrações regionais e nacionais, praça de alimentação e área kids no Parque da Cidade. O maior festival do ano na região norte do Ceará.',
    categoria: 'Shows', dataHora: br('2026-12-12T16:00'), local: 'Sobral, CE',
    endereco: 'Parque da Cidade, Derby', latitude: -3.6981, longitude: -40.3428,
    capacidade: 500, preco: 49.9, tags: ['música', 'festival', 'ar-livre'], comunidade: 'cultura',
    visualizacoes: 1530, tema: 'music festival crowd stage', figurantes: 20,
    // Ingresso pago pelo cliente (aparece com o valor em Minhas inscrições).
    extras: [{ quem: 'cliente' }],
  },
  {
    titulo: 'Corrida Noturna do Acaraú',
    descricao:
      'Percursos de 5 km e 10 km iluminados pela margem do rio Acaraú. Kit com camiseta, número de peito e medalha de participação.',
    categoria: 'Esportes', dataHora: br('2026-12-13T19:00'), local: 'Sobral, CE',
    endereco: 'Av. Pericentro, Margem Esquerda', latitude: -3.6829, longitude: -40.3462,
    // Lotado de propósito: mostra o selo "esgotado" e a lista de espera.
    capacidade: 8, preco: 30, tags: ['corrida', 'saúde', 'ar-livre'],
    visualizacoes: 342, tema: 'night running race', figurantes: 8,
    extras: [{ quem: 'cliente', status: 'LISTA_ESPERA' }, { quem: 12, status: 'LISTA_ESPERA' }],
  },
  {
    titulo: 'Feira Gastronômica do Ceará',
    descricao:
      'Mais de 30 expositores, food trucks, chefs convidados e aulas-show de culinária cearense. Entrada gratuita.',
    categoria: 'Gastronomia', dataHora: br('2026-12-19T11:00'), local: 'Fortaleza, CE',
    endereco: 'Av. Beira Mar, 3821, Mucuripe', latitude: -3.7253, longitude: -38.4914,
    capacidade: null, preco: null, tags: ['comida', 'família', 'ar-livre'],
    visualizacoes: 402, tema: 'food festival', figurantes: 15,
  },
  {
    titulo: 'Réveillon na Beira-Mar',
    descricao:
      'Virada de ano com open food, DJ, banda ao vivo e vista privilegiada para a queima de fogos. Pulseira de acesso entregue na entrada.',
    categoria: 'Shows', dataHora: br('2026-12-31T21:00'), local: 'Fortaleza, CE',
    endereco: 'Av. Beira Mar, Meireles', latitude: -3.7247, longitude: -38.5012,
    capacidade: 300, preco: 120, tags: ['réveillon', 'festa', 'música'],
    visualizacoes: 978, tema: 'new year fireworks beach', figurantes: 17,
  },
  {
    titulo: 'Conferência Empreende Ceará',
    descricao:
      'Um dia inteiro de palestras sobre startups, captação de investimento e marketing digital, com rodada de pitches no fim da tarde.',
    categoria: 'Negócios', dataHora: br('2027-01-16T08:00'), local: 'Fortaleza, CE',
    endereco: 'Centro de Eventos do Ceará, Edson Queiroz', latitude: -3.7768, longitude: -38.4834,
    capacidade: 250, preco: 90, tags: ['empreendedorismo', 'startups', 'networking'],
    visualizacoes: 266, tema: 'business conference audience', figurantes: 10,
  },
  {
    titulo: 'Maratona de Programação UFC',
    descricao: 'Rascunho: ainda falta fechar patrocinadores e a banca. Só a organização enxerga este evento.',
    categoria: 'Tecnologia', dataHora: br('2027-02-20T13:00'), local: 'Sobral, CE',
    endereco: 'Campus Mucambinho, UFC Sobral', latitude: SOBRAL_UFC[0], longitude: SOBRAL_UFC[1],
    capacidade: 120, preco: null, tags: ['programação', 'universitário'], status: 'draft', comunidade: 'tech',
    visualizacoes: 0, tema: 'programming contest', figurantes: 0,
  },
];

const COMENTARIOS = [
  'Muito bem organizado, já quero o próximo!',
  null,
  'Conteúdo ótimo, só faltou mais tempo para perguntas.',
  null,
  'Lugar lindo e equipe super atenciosa.',
  null,
  'Valeu cada centavo.',
];

// ── Execução ─────────────────────────────────────────────────────────────────

async function main() {
  const senhaHash = await bcrypt.hash(SENHA, 10);

  // Recomeça do zero (apaga também o seed antigo, de demo@nectone.com).
  const emailsSeed = [CRIADOR.email, CLIENTE.email, ...FIGURANTES.map(emailDe)];
  const antigos = [
    'demo@nectone.com', 'participante@nectone.com', 'ana.lima@nectone.com', 'bruno.sousa@nectone.com',
    'carla.mendes@nectone.com', 'diego.alves@nectone.com', 'elisa.rocha@nectone.com',
  ];
  await prisma.user.deleteMany({ where: { email: { in: [...emailsSeed, ...antigos] } } });

  const criador = await prisma.user.create({
    data: { ...CRIADOR, password: senhaHash, role: 'organizador', createdAt: new Date(Date.now() - 120 * DIA) },
  });
  const cliente = await prisma.user.create({
    data: { ...CLIENTE, password: senhaHash, role: 'participante', createdAt: new Date(Date.now() - 60 * DIA) },
  });
  const figurantes = [];
  for (const [i, name] of FIGURANTES.entries()) {
    figurantes.push(
      await prisma.user.create({
        data: { name, email: emailDe(name), password: senhaHash, role: 'participante', createdAt: new Date(Date.now() - (90 - i * 3) * DIA) },
      }),
    );
  }

  console.log('Baixando capas das comunidades...');
  const comunidades = {
    tech: await prisma.comunidade.create({
      data: {
        nome: 'Dev Sobral',
        descricao:
          'Comunidade de desenvolvedores de Sobral e região: meetups mensais, oficinas, hackathons e muito café. Aberta a todos os níveis.',
        imagem: await capa('software developers community', 101),
        organizadorId: criador.id,
      },
    }),
    cultura: await prisma.comunidade.create({
      data: {
        nome: 'Sobral Cultural',
        descricao:
          'Agenda cultural da cidade: shows, saraus, exposições e oficinas de arte. Siga para saber primeiro dos próximos eventos.',
        imagem: await capa('street art culture', 102),
        organizadorId: criador.id,
      },
    }),
  };

  for (const [i, f] of figurantes.entries()) {
    if (i % 3 !== 2) await prisma.comunidadeSeguidor.create({ data: { comunidadeId: comunidades.tech.id, usuarioId: f.id } });
    if (i % 2 === 0) await prisma.comunidadeSeguidor.create({ data: { comunidadeId: comunidades.cultura.id, usuarioId: f.id } });
  }
  await prisma.comunidadeSeguidor.create({ data: { comunidadeId: comunidades.tech.id, usuarioId: cliente.id } });
  await prisma.comunidadeSeguidor.create({ data: { comunidadeId: comunidades.cultura.id, usuarioId: cliente.id } });

  const agora = Date.now();
  const eventosCriados = new Map<string, { id: string; dataHora: Date }>();

  for (const [indice, dados] of EVENTOS.entries()) {
    console.log(`Criando "${dados.titulo}"...`);
    const passado = dados.dataHora.getTime() < agora;
    const evento = await prisma.evento.create({
      data: {
        titulo: dados.titulo,
        descricao: dados.descricao,
        categoria: dados.categoria,
        dataHora: dados.dataHora,
        local: dados.local,
        endereco: dados.endereco,
        latitude: dados.latitude,
        longitude: dados.longitude,
        capacidade: dados.capacidade,
        gratuito: dados.preco === null,
        preco: dados.preco,
        tags: dados.tags,
        status: dados.status ?? 'published',
        contadorVisualizacoes: dados.visualizacoes,
        imagemCapa: await capa(dados.tema, indice + 1),
        organizadorId: criador.id,
        comunidadeId: dados.comunidade ? comunidades[dados.comunidade].id : null,
        // Publicado semanas antes do evento (ou há pouco, se ainda falta muito).
        createdAt: new Date(Math.min(agora - 2 * DIA, dados.dataHora.getTime() - 30 * DIA)),
      },
    });
    eventosCriados.set(dados.titulo, evento);

    const inscricoes: InscricaoSeed[] = [
      ...Array.from({ length: dados.figurantes }, (_, i): InscricaoSeed => ({
        quem: i,
        checkin: i < (dados.checkins ?? 0),
        nota: dados.notas?.[i],
        comentario: COMENTARIOS[i] ?? undefined,
      })),
      ...(dados.extras ?? []),
    ];

    // Inscrições espalhadas nos dias antes do evento, para o gráfico do dashboard.
    const fimJanela = Math.min(agora - HORA, dados.dataHora.getTime() - HORA);
    for (const [ordem, ins] of inscricoes.entries()) {
      const usuario = ins.quem === 'cliente' ? cliente : figurantes[ins.quem];
      const status = ins.status ?? 'CONFIRMADA';
      const createdAt = new Date(fimJanela - ((inscricoes.length - ordem) * 19 * HORA) % (25 * DIA));
      const pago = status === 'CONFIRMADA' && dados.preco !== null;

      await prisma.inscricao.create({
        data: {
          eventoId: evento.id,
          usuarioId: usuario.id,
          status,
          codigoCheckin: gerarCodigoCheckin(),
          createdAt,
          entrouNaFilaEm: status === 'LISTA_ESPERA' ? new Date(agora - (3 - ordem / 100) * DIA) : null,
          checkinEm: passado && ins.checkin ? new Date(dados.dataHora.getTime() + (ordem + 1) * 3 * 60 * 1000) : null,
          valorPago: pago ? dados.preco : null,
          pagoEm: pago ? new Date(createdAt.getTime() + 5 * 60 * 1000) : null,
          // Lembrete e pedido de avaliação já "enviados": o agendador não dispara para a demo.
          lembreteEnviadoEm: passado ? dados.dataHora : null,
          avaliacaoSolicitadaEm: passado ? new Date(dados.dataHora.getTime() + 12 * HORA) : null,
        },
      });

      if (passado && ins.nota) {
        await prisma.avaliacao.create({
          data: {
            eventoId: evento.id,
            usuarioId: usuario.id,
            nota: ins.nota,
            comentario: ins.comentario ?? null,
            createdAt: new Date(dados.dataHora.getTime() + (ordem + 14) * HORA),
          },
        });
      }
    }
  }

  // ── Notificações do cliente (sino do topo) ─────────────────────────────────
  const id = (titulo: string) => eventosCriados.get(titulo)!.id;
  const notificacoes = [
    { tipo: 'avaliar_evento', titulo: 'Como foi o evento?', mensagem: 'Conte o que achou de Meetup Dev Sobral #12: IA no dia a dia.', link: `/pages/eventos/${id('Meetup Dev Sobral #12: IA no dia a dia')}`, horas: 160, lida: false },
    { tipo: 'novo_evento_comunidade', titulo: 'Novo evento em Dev Sobral', mensagem: 'Oficina de Git e GitHub acabou de ser publicado.', link: `/pages/eventos/${id('Oficina de Git e GitHub')}`, horas: 30, lida: false },
    { tipo: 'inscricao', titulo: 'Inscrição confirmada', mensagem: 'Sua vaga em Festival de Verão Sobral está garantida. O ingresso fica em Minhas inscrições.', link: '/pages/minhas-inscricoes', horas: 50, lida: true },
    { tipo: 'inscricao', titulo: 'Inscrição confirmada', mensagem: 'Sua vaga em Hackathon NectOne 2026 está garantida. O ingresso fica em Minhas inscrições.', link: '/pages/minhas-inscricoes', horas: 70, lida: true },
    { tipo: 'checkin', titulo: 'Presença confirmada', mensagem: 'Seu check-in em Workshop de Fotografia Urbana foi registrado. Aproveite o evento!', link: `/pages/eventos/${id('Workshop de Fotografia Urbana')}`, horas: 460, lida: true },
  ];
  for (const n of notificacoes) {
    await prisma.notificacao.create({
      data: {
        usuarioId: cliente.id,
        tipo: n.tipo,
        titulo: n.titulo,
        mensagem: n.mensagem,
        link: n.link,
        createdAt: new Date(agora - n.horas * HORA),
        lidaEm: n.lida ? new Date(agora - (n.horas - 1) * HORA) : null,
      },
    });
  }

  console.log('\nSeed concluída.');
  console.log(`Criador (organizador): ${CRIADOR.email} / ${SENHA}`);
  console.log(`Cliente (participante): ${CLIENTE.email} / ${SENHA}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
