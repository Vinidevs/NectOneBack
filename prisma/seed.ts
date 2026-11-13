import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { gerarCodigoCheckin } from '../src/utils/codigoCheckin';

const prisma = new PrismaClient();

async function main() {
  const email = 'demo@nectone.com';
  const senha = 'Demo@123';
  const hashedPassword = await bcrypt.hash(senha, 10);

  const organizador = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      name: 'Organizador Demo',
      email,
      password: hashedPassword,
      role: 'organizador',
    },
  });

  const eventosDemo = [
    {
      titulo: 'Festival Aurora',
      descricao: 'Um festival de música eletrônica com line-up internacional.',
      categoria: 'Shows',
      dataHora: new Date('2026-11-12T18:00:00.000Z'),
      local: 'São Paulo, SP',
      endereco: 'Av. Pedro Álvares Cabral, s/n — Vila Mariana',
      capacidade: 1200,
      gratuito: false,
      preco: 79.9,
      tags: ['música', 'ar-livre', 'família'],
      status: 'published',
    },
    {
      titulo: 'Tech Summit 2026',
      descricao: 'Encontro de tecnologia com palestras e workshops.',
      categoria: 'Tecnologia',
      dataHora: new Date('2026-11-25T09:00:00.000Z'),
      local: 'São Paulo, SP',
      endereco: 'Rua Vergueiro, 3185 — Vila Mariana',
      capacidade: 400,
      gratuito: false,
      preco: 150,
      tags: ['tecnologia', 'carreira'],
      status: 'published',
    },
    {
      titulo: 'Feira Gastronômica',
      descricao: 'Feira com food trucks e chefs locais.',
      categoria: 'Gastronomia',
      dataHora: new Date('2026-11-27T11:00:00.000Z'),
      local: 'Fortaleza, CE',
      endereco: 'Av. Beira Mar, 3821 — Mucuripe',
      gratuito: true,
      tags: ['comida', 'ar-livre'],
      status: 'published',
    },
    {
      titulo: 'Noite de Jazz',
      descricao: 'Apresentação de jazz ao vivo em um bar intimista.',
      categoria: 'Cultura',
      dataHora: new Date('2026-11-05T20:30:00.000Z'),
      local: 'Rio de Janeiro, RJ',
      endereco: 'Rua Jardim Botânico, 971 — Jardim Botânico',
      capacidade: 80,
      gratuito: false,
      preco: 45,
      tags: ['jazz', 'intimista'],
      status: 'published',
    },
    {
      titulo: 'Maratona de Programação UFC',
      descricao: 'Rascunho de evento, ainda não publicado — só o organizador enxerga.',
      categoria: 'Tecnologia',
      dataHora: new Date('2026-12-10T13:00:00.000Z'),
      local: 'Sobral, CE',
      endereco: 'Campus Mucambinho — UFC Sobral',
      capacidade: 120,
      gratuito: true,
      tags: ['programação', 'universitário'],
      status: 'draft',
    },
  ];

  for (const evento of eventosDemo) {
    const existente = await prisma.evento.findFirst({
      where: { titulo: evento.titulo, organizadorId: organizador.id },
    });

    if (!existente) {
      await prisma.evento.create({
        data: { ...evento, organizadorId: organizador.id },
      });
    }
  }

  await seedParticipacao(organizador.id, hashedPassword);
  await seedDescoberta(organizador.id);
  await aplicarCoordenadas(organizador.id);

  console.log('Seed concluída.');
  console.log(`Organizador: ${email} / ${senha}`);
  console.log(`Participante: participante@nectone.com / ${senha}`);
}

const DIA = 24 * 60 * 60 * 1000;

/** Data relativa a hoje, às `hora`h (UTC-3), para a demo sempre ter eventos futuros e passados. */
function emDias(dias: number, hora: number) {
  const data = new Date(Date.now() + dias * DIA);
  data.setUTCHours(hora + 3, 0, 0, 0);
  return data;
}

/**
 * Participantes, comunidade, inscrições, check-ins e avaliações de exemplo,
 * para o dashboard, o check-in e as avaliações terem o que mostrar na demo.
 * Idempotente: rodar de novo não duplica nada.
 */
async function seedParticipacao(organizadorId: string, senhaHash: string) {
  const pessoas = [
    { email: 'participante@nectone.com', name: 'Participante Demo' },
    { email: 'ana.lima@nectone.com', name: 'Ana Lima' },
    { email: 'bruno.sousa@nectone.com', name: 'Bruno Sousa' },
    { email: 'carla.mendes@nectone.com', name: 'Carla Mendes' },
    { email: 'diego.alves@nectone.com', name: 'Diego Alves' },
    { email: 'elisa.rocha@nectone.com', name: 'Elisa Rocha' },
  ];
  const participantes = [];
  for (const pessoa of pessoas) {
    participantes.push(
      await prisma.user.upsert({
        where: { email: pessoa.email },
        update: {},
        create: { ...pessoa, password: senhaHash, role: 'participante' },
      }),
    );
  }

  let comunidade = await prisma.comunidade.findFirst({ where: { nome: 'Dev Sobral', organizadorId } });
  if (!comunidade) {
    comunidade = await prisma.comunidade.create({
      data: {
        nome: 'Dev Sobral',
        descricao: 'Comunidade de desenvolvedores de Sobral e região: meetups, oficinas e maratonas de programação.',
        organizadorId,
      },
    });
  }
  for (const p of participantes.slice(0, 5)) {
    await prisma.comunidadeSeguidor.upsert({
      where: { comunidadeId_usuarioId: { comunidadeId: comunidade.id, usuarioId: p.id } },
      update: {},
      create: { comunidadeId: comunidade.id, usuarioId: p.id },
    });
  }

  const eventos = [
    {
      titulo: 'Meetup Dev Sobral: IA no dia a dia',
      descricao: 'Palestras curtas e bate-papo sobre como usar IA no desenvolvimento, com coffee break no final.',
      dataHora: emDias(-6, 19),
      capacidade: 60,
      visualizacoes: 184,
      inscritos: 6,
      checkins: 5,
      notas: [5, 5, 4, 5, 3],
    },
    {
      titulo: 'Oficina de Git e GitHub',
      descricao: 'Oficina prática para quem está começando: commits, branches, pull requests e resolução de conflitos.',
      dataHora: emDias(-2, 14),
      capacidade: 30,
      visualizacoes: 97,
      inscritos: 4,
      checkins: 3,
      notas: [4, 5],
    },
    {
      titulo: 'Hackathon UFC Sobral',
      descricao: '24 horas para tirar uma ideia do papel em equipe. Mentoria, premiação e muita pizza.',
      dataHora: emDias(5, 9),
      capacidade: 80,
      visualizacoes: 236,
      inscritos: 5,
      checkins: 0,
      notas: [],
    },
    {
      titulo: 'Café com Código',
      descricao: 'Encontro informal para conversar sobre carreira, projetos pessoais e trocar experiências.',
      dataHora: emDias(1, 8),
      capacidade: null,
      visualizacoes: 58,
      inscritos: 3,
      checkins: 0,
      notas: [],
    },
  ];

  for (const dados of eventos) {
    let evento = await prisma.evento.findFirst({ where: { titulo: dados.titulo, organizadorId } });
    if (!evento) {
      evento = await prisma.evento.create({
        data: {
          titulo: dados.titulo,
          descricao: dados.descricao,
          categoria: 'Tecnologia',
          dataHora: dados.dataHora,
          local: 'Sobral, CE',
          endereco: 'Campus Mucambinho, UFC Sobral',
          capacidade: dados.capacidade,
          gratuito: true,
          tags: ['tecnologia', 'comunidade'],
          contadorVisualizacoes: dados.visualizacoes,
          organizadorId,
          comunidadeId: comunidade.id,
        },
      });
    }

    for (const [i, p] of participantes.slice(0, dados.inscritos).entries()) {
      await prisma.inscricao.upsert({
        where: { eventoId_usuarioId: { eventoId: evento.id, usuarioId: p.id } },
        update: {},
        create: {
          eventoId: evento.id,
          usuarioId: p.id,
          codigoCheckin: gerarCodigoCheckin(),
          checkinEm: i < dados.checkins ? new Date(dados.dataHora.getTime() + (i + 1) * 4 * 60 * 1000) : null,
          // Inscrições espalhadas pelos dias anteriores, para o gráfico do dashboard.
          createdAt: new Date(Math.min(Date.now(), dados.dataHora.getTime()) - (i * 2 + 1) * DIA),
        },
      });
    }

    for (const [i, nota] of dados.notas.entries()) {
      await prisma.avaliacao.upsert({
        where: { eventoId_usuarioId: { eventoId: evento.id, usuarioId: participantes[i].id } },
        update: {},
        create: {
          eventoId: evento.id,
          usuarioId: participantes[i].id,
          nota,
          comentario: i === 0 ? 'Muito bem organizado, já quero o próximo!' : i === 2 ? 'Conteúdo ótimo, só faltou mais tempo para perguntas.' : null,
        },
      });
    }
  }
}

/** Pontos reais dos locais, para o mapa e o filtro "perto de mim". */
const COORDENADAS: Record<string, [number, number]> = {
  'Festival Aurora': [-23.5874, -46.6576],
  'Tech Summit 2026': [-23.5899, -46.6346],
  'Feira Gastronômica': [-3.7253, -38.4914],
  'Noite de Jazz': [-22.9668, -43.2244],
  'Maratona de Programação UFC': [-3.6935, -40.3545],
  'Meetup Dev Sobral: IA no dia a dia': [-3.6935, -40.3545],
  'Oficina de Git e GitHub': [-3.6935, -40.3545],
  'Hackathon UFC Sobral': [-3.6935, -40.3545],
  'Café com Código': [-3.6889, -40.3489],
};

/** Preenche as coordenadas de eventos do seed criados antes delas existirem. */
async function aplicarCoordenadas(organizadorId: string) {
  for (const [titulo, [latitude, longitude]] of Object.entries(COORDENADAS)) {
    await prisma.evento.updateMany({
      where: { titulo, organizadorId, latitude: null },
      data: { latitude, longitude },
    });
  }
}

/**
 * Eventos espalhados por Sobral e Fortaleza, com lotação variada, para a
 * vitrine mostrar o mapa, os selos ("em alta", "últimas vagas", "esgotado")
 * e a lista de espera. `inscritos` são índices dos participantes do seed
 * (0 = participante@nectone.com fica de fora de propósito no "Show na Concha",
 * para poder testar a fila).
 */
async function seedDescoberta(organizadorId: string) {
  const participantes = await prisma.user.findMany({
    where: { email: { in: ['participante@nectone.com', 'ana.lima@nectone.com', 'bruno.sousa@nectone.com', 'carla.mendes@nectone.com', 'diego.alves@nectone.com', 'elisa.rocha@nectone.com'] } },
  });
  const porEmail = new Map(participantes.map((p) => [p.email, p]));
  const ordem = ['participante@nectone.com', 'ana.lima@nectone.com', 'bruno.sousa@nectone.com', 'carla.mendes@nectone.com', 'diego.alves@nectone.com', 'elisa.rocha@nectone.com'];
  const pessoa = (i: number) => porEmail.get(ordem[i])!;

  const eventos = [
    {
      titulo: 'Show na Concha Acústica',
      descricao: 'Bandas autorais de Sobral num fim de tarde à beira do rio Acaraú.',
      categoria: 'Shows', local: 'Sobral, CE', endereco: 'Margem Esquerda do Rio Acaraú',
      latitude: -3.6858, longitude: -40.3438, dataHora: emDias(3, 18), capacidade: 5, gratuito: false, preco: 40,
      tags: ['música', 'ar-livre'], inscritos: [1, 2, 3, 4, 5], visualizacoes: 310,
    },
    {
      titulo: 'Corrida Noturna do Acaraú',
      descricao: 'Percurso de 5 km e 10 km iluminado pela margem do rio. Kit com camiseta e medalha.',
      categoria: 'Esportes', local: 'Sobral, CE', endereco: 'Av. Pericentro, Margem Esquerda',
      latitude: -3.6829, longitude: -40.3462, dataHora: emDias(6, 19), capacidade: 6, gratuito: false, preco: 30,
      tags: ['corrida', 'saúde', 'ar-livre'], inscritos: [1, 2, 3, 4], visualizacoes: 142,
    },
    {
      titulo: 'Sarau no Theatro São João',
      descricao: 'Poesia, música e microfone aberto no teatro mais charmoso de Sobral.',
      categoria: 'Cultura', local: 'Sobral, CE', endereco: 'Praça Dr. José Sabóia, Centro',
      latitude: -3.6889, longitude: -40.3497, dataHora: emDias(2, 19), capacidade: null, gratuito: true,
      tags: ['poesia', 'música'], inscritos: [2, 3], visualizacoes: 64,
    },
    {
      titulo: 'Festival de Food Trucks',
      descricao: 'Mais de 15 food trucks, música ao vivo e espaço kids no Parque da Cidade.',
      categoria: 'Gastronomia', local: 'Sobral, CE', endereco: 'Parque da Cidade, Derby',
      latitude: -3.6981, longitude: -40.3428, dataHora: emDias(9, 17), capacidade: null, gratuito: true,
      tags: ['comida', 'família', 'ar-livre'], inscritos: [1, 4, 5], visualizacoes: 88,
    },
    {
      titulo: 'Workshop de UX Writing',
      descricao: 'Como escrever interfaces claras: microtextos, mensagens de erro e onboarding.',
      categoria: 'Tecnologia', local: 'Fortaleza, CE', endereco: 'Av. Washington Soares, 85, Edson Queiroz',
      latitude: -3.7552, longitude: -38.4889, dataHora: emDias(8, 9), capacidade: 40, gratuito: false, preco: 60,
      tags: ['design', 'carreira'], inscritos: [2], visualizacoes: 51,
    },
    {
      titulo: 'Pedal na Beira-Mar',
      descricao: 'Passeio ciclístico de 12 km pela orla. Leve capacete e água.',
      categoria: 'Esportes', local: 'Fortaleza, CE', endereco: 'Av. Beira Mar, Meireles',
      latitude: -3.7253, longitude: -38.4914, dataHora: emDias(4, 6), capacidade: null, gratuito: true,
      tags: ['bike', 'ar-livre', 'saúde'], inscritos: [3, 5], visualizacoes: 73,
    },
  ];

  for (const { inscritos, visualizacoes, ...dados } of eventos) {
    let evento = await prisma.evento.findFirst({ where: { titulo: dados.titulo, organizadorId } });
    if (!evento) {
      evento = await prisma.evento.create({
        data: { ...dados, contadorVisualizacoes: visualizacoes, organizadorId },
      });
    }
    for (const [ordemInscricao, i] of inscritos.entries()) {
      const usuario = pessoa(i);
      await prisma.inscricao.upsert({
        where: { eventoId_usuarioId: { eventoId: evento.id, usuarioId: usuario.id } },
        update: {},
        create: {
          eventoId: evento.id,
          usuarioId: usuario.id,
          codigoCheckin: gerarCodigoCheckin(),
          // Todas nesta semana: deixa os eventos mais procurados com o selo "em alta".
          createdAt: new Date(Date.now() - (ordemInscricao + 1) * 6 * 60 * 60 * 1000),
        },
      });
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
