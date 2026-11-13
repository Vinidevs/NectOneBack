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

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
