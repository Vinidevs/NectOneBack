# NectOne — Back

API REST da plataforma NectOne (organização e descoberta de eventos e comunidades).

> Este repositório contém apenas a **configuração inicial** do projeto (arquitetura, tooling, banco de dados, autenticação e e-mail). As funcionalidades do produto (Autenticação, Eventos, Inscrições, Comunidades, Dashboard) ainda serão implementadas nos próximos sprints.

## Stack e versões

| Camada | Tecnologia | Versão |
|---|---|---|
| Runtime | Node.js | v24.18.0 |
| Linguagem | TypeScript | ^5.9 |
| Framework HTTP | Express | ^5.2 |
| ORM | Prisma | ^6.19 |
| Banco de dados | PostgreSQL | 16 (via Docker) |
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
  schema.prisma   # modelos do banco (ainda vazio — só o generator/datasource)
tests/
  *.test.ts       # Jest + Supertest
```

O único fluxo já implementado ponta a ponta é `GET /health`, que existe só para provar que a stack inteira (Express → Prisma → Postgres) está funcionando.

## Como rodar localmente

### Pré-requisitos
- Node.js 24+
- Docker Desktop (para Postgres e MailDev locais)

### 1. Instalar dependências
```bash
npm install
```

### 2. Configurar variáveis de ambiente
```bash
cp .env.example .env
```
O `.env.example` já vem pronto para o ambiente local (Postgres do Docker na porta **5433** — a 5432 é usada pelo Postgres nativo desta máquina; e-mails indo para o MailDev local).

### 3. Subir Postgres e MailDev
```bash
docker compose up -d
```
- Postgres: `localhost:5433`
- MailDev (visualizar e-mails enviados): http://localhost:1080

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
