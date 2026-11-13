import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';

const DIA = 24 * 60 * 60 * 1000;

describe('Listagem de eventos: período e cidades', () => {
  const sufixo = Date.now();
  const cidade = `Cidade Filtro ${sufixo}, CE`;
  let organizadorId: string;

  beforeAll(async () => {
    const org = await prisma.user.create({
      data: { name: 'Org Filtros', email: `filtros-${sufixo}@email.com`, password: 'hashed', role: 'organizador' },
    });
    organizadorId = org.id;

    const base = { descricao: 'Evento da suíte de filtros.', categoria: 'Tecnologia', local: cidade, organizadorId };
    await prisma.evento.createMany({
      data: [
        { ...base, titulo: 'Filtro passado antigo', dataHora: new Date(Date.now() - 10 * DIA) },
        { ...base, titulo: 'Filtro passado recente', dataHora: new Date(Date.now() - 1 * DIA) },
        { ...base, titulo: 'Filtro futuro distante', dataHora: new Date(Date.now() + 10 * DIA) },
        { ...base, titulo: 'Filtro futuro proximo', dataHora: new Date(Date.now() + 1 * DIA) },
        { ...base, titulo: 'Filtro rascunho', dataHora: new Date(Date.now() + 2 * DIA), status: 'draft', local: `Rascunho ${sufixo}` },
      ],
    });
  });

  afterAll(async () => {
    await prisma.evento.deleteMany({ where: { organizadorId } });
    await prisma.user.delete({ where: { id: organizadorId } });
  });

  const titulos = (body: { data: { titulo: string }[] }) => body.data.map((e) => e.titulo);

  it('periodo=futuros traz só os que ainda vão acontecer, o mais próximo primeiro', async () => {
    const res = await request(app).get('/events').query({ local: cidade, periodo: 'futuros' });
    expect(titulos(res.body)).toEqual(['Filtro futuro proximo', 'Filtro futuro distante']);
  });

  it('periodo=passados traz os realizados, o mais recente primeiro', async () => {
    const res = await request(app).get('/events').query({ local: cidade, periodo: 'passados' });
    expect(titulos(res.body)).toEqual(['Filtro passado recente', 'Filtro passado antigo']);
  });

  it('sem período (ou com valor inválido) mantém todos, em ordem de data', async () => {
    const res = await request(app).get('/events').query({ local: cidade, periodo: 'qualquer' });
    expect(res.body.total).toBe(4);
    expect(titulos(res.body)[0]).toBe('Filtro passado antigo');
  });

  it('cards da listagem trazem inscritos e avaliação', async () => {
    const res = await request(app).get('/events').query({ local: cidade });
    expect(res.body.data[0]).toMatchObject({ inscritos: 0, avaliacaoMedia: null, totalAvaliacoes: 0 });
  });

  it('GET /events/locations lista as cidades com evento publicado, sem repetir', async () => {
    const res = await request(app).get('/events/locations');
    expect(res.status).toBe(200);
    expect(res.body.filter((local: string) => local === cidade)).toHaveLength(1);
    expect(res.body).not.toContain(`Rascunho ${sufixo}`);
  });
});
