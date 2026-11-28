# Testes unitários — Módulo de Autenticação (User/Login)

**Lista de Avaliação 3 — Engenharia de Software**
Módulo escolhido: **Autenticação** (cadastro, login, JWT e proteção de rotas).
Ferramenta: **Jest** + **ts-jest** (TypeScript).
Arquivo dos testes: [`tests/unit/auth.unit.spec.ts`](../tests/unit/auth.unit.spec.ts)

## O que é testado

| # | Caso de teste | Unidade testada |
|---|---|---|
| 1 | Deve criar usuário com dados válidos (e salvar a senha com hash bcrypt) | `UserService.register` |
| 2 | Deve rejeitar criação com e-mail duplicado (409) | `UserService.register` |
| 3 | Deve rejeitar e-mail em formato inválido | `registerSchema` (Zod) |
| 4 | Deve rejeitar senha abaixo do mínimo (7 caracteres falha, 8 passa) | `registerSchema` (Zod) |
| 5 | Deve fazer login com credenciais corretas | `UserService.login` |
| 6 | Deve rejeitar login com senha incorreta (401) | `UserService.login` |
| 7 | Deve rejeitar login de usuário inexistente (401, mesma mensagem genérica) | `UserService.login` |
| 8 | Deve retornar token JWT válido no login (HS256, `id`/`role`, expiração) | `UserService.login` + `utils/jwt` |
| 9 | Deve rejeitar rota protegida sem token (sem header e sem `Bearer`) | `authMiddleware` |
| 10 | Deve rejeitar rota protegida com token inválido (malformado, outro segredo, expirado, `alg: none`) | `authMiddleware` |

### Por que são unitários

Cada unidade roda isolada do resto da aplicação:

- O **`UserRepository` é mockado** com `jest.mock`, então o "banco" é uma função falsa: os testes **não precisam de PostgreSQL**.
- As **variáveis de ambiente** (`config/env`) são fixadas no próprio teste: **não precisa de `.env`**.
- O **envio de e-mail** (`config/mailer`) é mockado: **não precisa de SMTP**.
- O `authMiddleware` recebe `req`, `res` e `next` falsos, sem subir o servidor Express.

Os testes de integração que já existiam (`tests/auth.test.ts`, com Supertest e banco) continuam no projeto; estes são complementares.

## Passo a passo para rodar

### Pré-requisitos
- **Node.js 22 ou superior** (`node -v` para conferir)
- **npm** (vem com o Node)
- Git

> Banco de dados, `.env` e SMTP **não** são necessários para estes testes.

### 1. Clonar o repositório
```bash
git clone https://github.com/Vinidevs/NectOneBack.git
cd NectOneBack
```

### 2. Instalar as dependências
```bash
npm install
```
Isso instala o Jest, o ts-jest e as demais dependências listadas no `package.json`.

### 3. Rodar os testes unitários de autenticação
```bash
npm run test:auth
```
(equivalente a `npx jest tests/unit/auth.unit.spec.ts --verbose`)

### 4. Resultado esperado
```
PASS tests/unit/auth.unit.spec.ts
  Auth (unitário) — cadastro de usuário
    ✓ 1. deve criar usuário com dados válidos
    ✓ 2. deve rejeitar criação com e-mail duplicado
  Auth (unitário) — validação do cadastro (registerSchema)
    ✓ 3. deve rejeitar e-mail em formato inválido
    ✓ 4. deve rejeitar senha abaixo do mínimo (8 caracteres)
  Auth (unitário) — login
    ✓ 5. deve fazer login com credenciais corretas
    ✓ 6. deve rejeitar login com senha incorreta
    ✓ 7. deve rejeitar login de usuário inexistente (mesma mensagem genérica)
    ✓ 8. deve retornar token JWT válido no login
  Auth (unitário) — rota protegida (authMiddleware)
    ✓ 9. deve rejeitar rota protegida sem token
    ✓ 10. deve rejeitar rota protegida com token inválido

Test Suites: 1 passed, 1 total
Tests:       10 passed, 10 total
```

### (Opcional) Rodar a suíte completa do projeto
A suíte completa inclui testes de integração, que precisam do PostgreSQL:

```bash
cp .env.example .env          # ajuste DATABASE_URL para o seu Postgres
npx prisma generate
npx prisma migrate deploy
npm test
```

### (Opcional) Ver a cobertura do módulo
```bash
npx jest tests/unit/auth.unit.spec.ts --coverage \
  --collectCoverageFrom='src/services/UserService.ts' \
  --collectCoverageFrom='src/middlewares/authMiddleware.ts' \
  --collectCoverageFrom='src/utils/jwt.ts' \
  --collectCoverageFrom='src/validators/userValidator.ts'
```

## Rodando a aplicação

Para subir a API localmente (fora dos testes), siga a seção **"Como rodar localmente"** do [README](../README.md): `npm install`, criar o banco, `cp .env.example .env`, `npm run prisma:generate`, `npm run prisma:migrate` e `npm run dev`. A API sobe em `http://localhost:3333`, e as rotas testadas aqui são `POST /auth/register`, `POST /auth/login` e as rotas protegidas por `authMiddleware` (ex.: `GET /auth/me`).
