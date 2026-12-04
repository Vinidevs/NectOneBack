# NectOne — Back

API REST da plataforma NectOne (organização e descoberta de eventos e comunidades).

Funcionalidades implementadas: autenticação, eventos (com descoberta por geolocalização e recomendações), inscrições, lista de espera, check-in por QR Code, avaliações, comunidades, notificações, dashboard do organizador, upload de imagens (MinIO/S3) e pagamento de eventos pagos (Asaas).

## Stack e versões

| Camada | Tecnologia | Versão |
|---|---|---|
| Runtime | Node.js | v24.18.0 |
| Linguagem | TypeScript | ^5.9 |
| Framework HTTP | Express | ^5.2 |
| ORM | Prisma | ^6.19 |
| Banco de dados | PostgreSQL | instância local (gerenciada via pgAdmin4) |
| Autenticação | JWT (`jsonwebtoken`) + `bcryptjs` | — |
| Validação | Zod | ^4 |
| E-mail | Nodemailer (SMTP) | ^10 |
| Testes | Jest + Supertest | ^30 / ^7 |
| Dev runtime | tsx (watch mode) | ^4 |
| Segurança HTTP | Helmet + CORS | — |
| Logs de requisição | Morgan | — |

> **TypeScript e Prisma fixados em `^5` e `^6`**: instalar essas libs sem pin puxa as majors mais novas (TS 7 / Prisma 7), que mudam o formato de configuração e quebram o fluxo clássico usado aqui.

## Arquitetura

Camadas em `src/`, seguindo o padrão **route → controller → service → repository**:

```
src/
  config/         # env (validado com Zod), Prisma client, transporte de e-mail
  routes/         # definição de endpoints Express
  controllers/    # recebe request/response, chama o service
  services/       # regra de negócio
  repositories/   # acesso a dados (Prisma)
  middlewares/     # auth, tratamento de erros
  validators/     # schemas Zod de entrada (por feature)
  errors/         # classes de erro customizadas
  utils/          # jwt, hash de senha, helpers
  types/          # augmentações de tipos (ex: Request.user)
prisma/
  schema.prisma   # modelos do banco (User, Evento, Inscricao, Comunidade, Avaliacao, Notificacao, PagamentoEvento...)
  migrations/     # histórico de migrations
  seed.ts         # dados de demonstração
tests/
  *.test.ts       # Jest + Supertest
```

`GET /health` confirma que a stack inteira (Express → Prisma → Postgres) está de pé.

## Como rodar localmente

### Pré-requisitos
- Node.js 24+
- PostgreSQL instalado localmente, gerenciado pelo pgAdmin4
- Uma conta de e-mail com SMTP real para envio (ex: um domínio próprio, SendGrid, etc.)

### 1. Instalar dependências
```bash
npm install
```

### 2. Criar o banco de dados
No pgAdmin4, crie um banco chamado `nectone` (ou o nome que preferir) na sua instância local do Postgres.

### 3. Configurar variáveis de ambiente
```bash
cp .env.example .env
```
Ajuste `DATABASE_URL` com o usuário, senha, porta e nome do banco configurados no seu pgAdmin4, e preencha `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` e `SMTP_PASS` com as credenciais reais da conta de e-mail usada para envio.

Variáveis opcionais (ver `src/config/env.ts`):
- `S3_ENDPOINT`, `S3_PORT`, `S3_USE_SSL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_PUBLIC_URL`: storage MinIO/S3 das imagens. Sem `S3_ENDPOINT`, as imagens vão para a pasta local `uploads/`.
- `ASAAS_API_KEY`, `ASAAS_API_BASE_URL`, `ASAAS_WEBHOOK_TOKEN`: pagamento de eventos pagos. Sem a chave, a inscrição em evento pago responde 503.

### 4. Gerar o Prisma Client e aplicar migrations
```bash
npm run prisma:generate
npm run prisma:migrate
```

### 5. Rodar em desenvolvimento
```bash
npm run dev
```
API disponível em `http://localhost:3333`. Teste com `GET /health`.

### Outros comandos
```bash
npm run build          # compila para dist/
npm start              # roda o build de produção
npm test                # roda a suíte Jest
npm run format          # formata com Prettier
npm run prisma:studio   # abre o Prisma Studio
```

### Dados de demonstração
```bash
npm run prisma:seed
```
Cria um organizador (`criador@nectone.com`) com comunidades e eventos passados, futuros, esgotado e rascunho, e um participante (`cliente@nectone.com`) com inscrições, ingresso pago, presenças, avaliação e lista de espera. As duas contas usam a senha `Nect@2026`. Rodar de novo recria esses dados do zero (apaga só os usuários do seed). As capas são baixadas da internet e enviadas para o storage configurado; sem internet, os eventos ficam com o gradiente padrão.

> Os testes usam o mesmo banco do desenvolvimento e alguns apagam usuários; depois de `npm test`, rode o seed de novo se for usar as contas de demonstração.

### Rodando back e front juntos
1. Suba o Postgres e rode o back (`npm run dev`, porta 3333).
2. Em outro terminal, rode o front (ver `../front/README.md`, porta 3000). O `CORS_ORIGIN` do `.env` já vem apontando para `http://localhost:3000`.

## Docker

O `Dockerfile` gera a imagem de produção: compila o TypeScript e, ao subir, roda `prisma migrate deploy` antes de iniciar a API (porta 3333, usuário sem root).

```bash
docker build -t nectone-back .
docker run --env-file .env -p 3333:3333 nectone-back
```

Num container, `localhost` é o próprio container: aponte `DATABASE_URL` para um host acessível (ex: `host.docker.internal` para o Postgres da sua máquina).

Em produção, o back roda junto com front, Postgres, MinIO e Caddy (HTTPS) num Docker Compose. O `docker-compose.yml`, o `Caddyfile` e o `deploy.sh` ficam na pasta `deploy/` da raiz do projeto, fora deste repositório. Com o compose no ar, o seed roda com `docker compose exec -T back npx tsx prisma/seed.ts`.

## Endpoints

| Módulo | Método e rota | Quem pode |
|---|---|---|
| Autenticação | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/forgot-password`, `POST /auth/reset-password` | público / logado |
| Eventos | `GET /events` (filtros: `search`, `categoria`, `local`, `dataInicio`, `dataFim`, `periodo=futuros\|passados`, `gratuito`, `comVagas`, `lat`+`lng`+`raioKm`, `ordenar=data\|distancia\|populares`), `GET /events/locations`, `GET /events/recommended` (Para você, com o motivo), `GET /events/:id` | público |
| | `POST /events`, `GET /events/mine` | organizador |
| | `PUT /events/:id`, `DELETE /events/:id` | organizador dono |
| Inscrições | `POST /events/:id/register`, `DELETE /events/:id/register`, `GET /users/me/registrations` | logado |
| Lista de espera | `POST`/`DELETE /events/:id/waitlist` (promoção automática quando abre vaga) | logado |
| | `GET /events/:id/participants` (`busca` por nome/e-mail) | organizador dono |
| Check-in | `POST /events/:id/checkin` (`{ codigo }` do QR Code ou `{ inscricaoId }`), `DELETE /events/:id/checkin/:inscricaoId` | organizador dono |
| Avaliações | `GET /events/:id/reviews` | público |
| | `POST /events/:id/reviews` (cria ou atualiza), `DELETE /events/:id/reviews/me` | quem se inscreveu, depois do evento |
| Comunidades | `GET /communities`, `GET /communities/:id` | público |
| | `POST /communities`, `GET /communities/mine`, `PUT`/`DELETE /communities/:id`, `GET /communities/:id/followers` | organizador (dono) |
| | `POST`/`DELETE /communities/:id/follow`, `GET /users/me/following` | logado |
| Dashboard | `GET /organizers/me/dashboard?dias=7\|30\|90` | organizador |
| Notificações | `GET /users/me/notifications`, `GET /users/me/notifications/unread-count`, `PATCH /users/me/notifications/:id/read`, `PATCH /users/me/notifications/read-all`, `DELETE /users/me/notifications/:id` | logado |
| Uploads | `POST /uploads/images` | organizador |

Erros seguem `{ message, issues? }` (`issues` = erros por campo da validação). Listagens paginadas devolvem `{ data, page, pageSize, total, totalPages }`.

## Notificações e agendador

Avisos no app (sino do topo) saem na hora para: inscrição confirmada, check-in, mudança de data/local do evento, cancelamento, novo evento numa comunidade seguida e nova avaliação (para o organizador).

O agendador (`src/jobs/agendador.ts`) roda junto com a API a cada `JOBS_INTERVAL_MINUTES` (padrão 15; `0` desliga) e faz duas coisas, uma vez por inscrição:
- **Lembrete** por e-mail e no app para eventos das próximas 24 horas, com o código do ingresso;
- **Pedido de avaliação** para quem participou de evento que terminou entre 2 horas e 7 dias atrás (e ainda não avaliou).

## CI

`.github/workflows/ci.yml` roda a cada push em `main`/`dev` e em PRs: sobe um Postgres, aplica as migrations num banco limpo (pega migration duplicada), checa tipos, roda os testes e o build.

## Descoberta

- **Perto de mim**: eventos guardam `latitude`/`longitude` (marcadas no mapa pelo organizador). Com `lat`/`lng` na busca, cada evento volta com `distanciaKm` (Haversine); `raioKm` corta pelo raio, com pré-filtro por caixa no banco.
- **Para você** (`GET /events/recommended`): pontua os próximos eventos por comunidades seguidas, categorias e tags do histórico, distância, inscrições da semana e urgência, e devolve o motivo mais forte de cada um.
- **Ordenações em memória**: distância, popularidade, "com vagas" e raio avaliam até 500 candidatos já filtrados no banco e paginam depois.
