# Testes unitários: Inscrições (cancelamento, listagens e soft delete)

Ferramenta: **Jest** (com `ts-jest` para TypeScript).
Arquivo: `tests/unit/inscricao.unit.spec.ts`.

Os testes são unitários: o banco (Prisma), o e-mail, a Asaas e os services vizinhos
são substituídos por mocks do Jest. O `InscricaoService` e o `InscricaoRepository`
rodam com o código real, sem precisar de Postgres, `.env` ou internet.

## Casos testados

| # | Caso | Método |
|---|---|---|
| 1 | Cancela a inscrição CONFIRMADA do usuário logado | `cancelar` |
| 2 | Retorna 404 ao cancelar inscrição inexistente | `cancelar` |
| 3 | Retorna 404 ao cancelar inscrição já cancelada | `cancelar` |
| 4 | Mantém o registro no banco após o cancelamento (soft delete) | `cancelar` |
| 5 | Muda o status para CANCELADA após o cancelamento | `cancelar` |
| 6 | Lista os participantes de um evento com paginação | `listarParticipantes` |
| 7 | Lista "minhas inscrições" do usuário autenticado | `listarMinhasInscricoes` |
| 8 | Filtra minhas inscrições por status | `listarMinhasInscricoes` |
| 9 | Respeita `page` e `pageSize` na listagem | `listarMinhasInscricoes` + validador |
| 10 | Oculta dados sensíveis do usuário na listagem de participantes | `listarParticipantes` |

## Como rodar

### Pré-requisitos
- Node.js 24+
- Git

### Passo a passo
1. Clone o repositório e entre na pasta:
   ```bash
   git clone https://github.com/Vinidevs/NectOneBack.git
   cd NectOneBack
   ```
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Gere o Prisma Client (os tipos do Prisma são usados pelo código testado):
   ```bash
   npx prisma generate
   ```
   Se o comando reclamar da falta de `DATABASE_URL`, rode com um valor qualquer, porque nenhum banco é acessado:
   ```bash
   DATABASE_URL=postgresql://x:x@localhost:5432/x npx prisma generate
   ```
4. Rode só os testes unitários:
   ```bash
   npm run test:unit
   ```
   O resultado esperado é `Tests: 10 passed, 10 total`.

Para ver o nome de cada teste, rode `npx jest tests/unit --verbose`.

## Rodando com a aplicação

Para subir a API e testar as mesmas rotas na prática (`DELETE /events/:id/register`,
`GET /events/:id/participants`, `GET /users/me/registrations`), siga a seção
"Como rodar localmente" do `README.md` da raiz do repositório: configure o `.env`, aplique
as migrations, rode `npm run prisma:seed` e `npm run dev`.

`npm test` roda a suíte inteira, com os testes de integração. Eles usam o Postgres do `.env`.
