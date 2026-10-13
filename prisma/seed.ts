import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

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

  console.log('Seed concluída.');
  console.log(`Login: ${email}`);
  console.log(`Senha: ${senha}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
