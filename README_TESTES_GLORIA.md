# Testes Unitários — Validators/Zod + Middlewares e erros

|                |                                      |
| -------------- | ------------------------------------ |
| **Aluna**      | Glória Maria Mesquita Furtado        |
| **Disciplina** | Engenharia de Software               |
| **Projeto**    | NectOne (back-end — `NectOneBack`)   |
| **Atividade**  | Lista de Avaliação 3                 |
| **Módulo**     | Validators/Zod + Middlewares e erros |
| **Branch**     | `testes-gloria`                      |

## 1. Objetivo

Verificar, de forma isolada, as peças da API que validam os dados de entrada e padronizam as respostas de erro:

- os **schemas Zod** de `src/validators/` (usuário, evento e parâmetro de inscrição);
- os utilitários `validar()` e `usuarioLogado()` de `src/utils/validar.ts`;
- os middlewares `authMiddleware` e `optionalAuthMiddleware` de `src/middlewares/authMiddleware.ts`;
- a classe `AppError` (`src/errors/AppError.ts`) e o middleware `errorHandler` (`src/middlewares/errorHandler.ts`).

Os testes são **unitários**: chamam diretamente as funções, schemas e middlewares, sem subir o servidor HTTP, sem banco de dados e sem serviços externos.

## 2. Ferramentas

| Ferramenta   | Versão (package-lock) | Uso                                                               |
| ------------ | --------------------- | ----------------------------------------------------------------- |
| Jest         | 30.5.2                | Execução dos testes e mocks                                       |
| ts-jest      | 29.4.12               | Execução de TypeScript no Jest (preset já configurado no projeto) |
| TypeScript   | 5.9.x                 | Linguagem dos testes                                              |
| Zod          | 4.6.7                 | Biblioteca de validação testada                                   |
| jsonwebtoken | 9.x                   | Geração de tokens fictícios para os testes de autenticação        |

Nenhuma dependência nova foi adicionada; `package.json` e `package-lock.json` não foram alterados.

## 3. Pré-requisitos

- **Git**
- **Node.js 22 ou superior** (mesma versão do CI do projeto; a execução registrada abaixo usou Node.js 24.21.0)
- **npm 10 ou superior** (a execução registrada usou npm 11.19.0)

**Não** é necessário: PostgreSQL, arquivo `.env`, Docker, servidor SMTP, MinIO ou chave da Asaas.

## 4. Arquivos criados

```
tests/unit/validacao-middlewares.unit.spec.ts   ← código dos testes
README_TESTES_GLORIA.md                         ← este documento
```

O nome e a pasta seguem a convenção usada pela equipe (`tests/unit/<módulo>.unit.spec.ts`). Nenhum arquivo da aplicação foi modificado.

## 5. Passo a passo para executar

### 5.1 Clonar o repositório e acessar a branch

```bash
git clone https://github.com/Vinidevs/NectOneBack.git
cd NectOneBack
git checkout testes-gloria
```

Se o repositório já estiver clonado:

```bash
git fetch origin
git checkout testes-gloria
```

### 5.2 Instalar as dependências

```bash
npm ci
```

`npm ci` instala exatamente as versões do `package-lock.json`. Durante a instalação o Prisma pode exibir um aviso por falta de `DATABASE_URL`; esse aviso não afeta estes testes, que não usam o Prisma.

### 5.3 Executar somente os testes desta atividade

```bash
npx jest tests/unit/validacao-middlewares.unit.spec.ts --runInBand --verbose
```

> **Importante:** não use `npm test` para esta atividade. Esse comando executa toda a suíte do projeto, incluindo testes de integração que precisam de um PostgreSQL configurado e que criam e apagam registros no banco. O comando acima executa apenas o arquivo deste módulo.

O aviso `ts-jest[config] (WARN) ... TS151002` que aparece no início vem da configuração já existente do projeto (`tsconfig.json` com `module: Node16`) e não interfere no resultado.

## 6. Testes implementados

São **14 testes**: os **10 definidos pela equipe** para este módulo (numerados de 1 a 10) e **4 complementares** (sem número), escolhidos para cobrir valores-limite, autenticação opcional, tokens expirados e padronização de erros.

### Validators (Zod) — schemas de entrada

| #   | Teste                                                                | Unidade               | Comportamento esperado                                                                                                                           |
| --- | -------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | deve aceitar payload válido de criação de usuário                    | `registerSchema`      | Nome, e-mail, senha com 8+ caracteres e `role: 'participante'` são aceitos e os dados retornados são idênticos aos enviados.                     |
| 2   | deve rejeitar payload de evento sem título                           | `createEventSchema`   | Com todos os outros campos válidos e sem `titulo`, a validação falha e **somente** o campo `titulo` aparece nos erros.                           |
| 3   | deve rejeitar payload de evento com capacidade negativa              | `createEventSchema`   | `capacidade: -10` com o restante válido falha e **somente** `capacidade` aparece nos erros.                                                      |
| —   | deve tratar a capacidade no limite: rejeitar 0 e aceitar 1           | `createEventSchema`   | A regra é `positive()`: `0` é rejeitado e `1` (menor valor válido) é aceito.                                                                     |
| 4   | deve rejeitar inscrição sem o ID do evento (parâmetro `:id` da rota) | `eventoIdParamSchema` | Sem `id`: falha apenas no campo `id`. Com `id` fora do formato UUID: mensagem `O ID do evento deve ser um UUID válido.` Com UUID válido: aceito. |

### Utilitários de validação — `validar()` e `usuarioLogado()`

| #   | Teste                                                                      | Comportamento esperado                                                                                                                                                                                                         |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 5   | deve padronizar os erros do Zod em AppError 400 com as mensagens por campo | `validar()` converte a falha do Zod em `AppError` com `message: 'Erro de validação'`, `statusCode: 400` e `issues` contendo exatamente `email: ['E-mail inválido']` e `password: ['A senha deve ter no mínimo 8 caracteres']`. |
| —   | deve lançar AppError 401 em `usuarioLogado()` quando `req.user` não existe | Lança `AppError` com `message: 'Utilizador não autenticado'` e `statusCode: 401`.                                                                                                                                              |

### `authMiddleware` — rotas protegidas

| #   | Teste                                                           | Comportamento esperado                                                                                                                                                                       |
| --- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6   | deve retornar 401 quando o header Authorization estiver ausente | O middleware lança `AppError`, não chama `next()`, e o `errorHandler` transforma esse erro em `status(401)` com `{ message: 'Token de autenticação ausente' }`.                              |
| 7   | deve retornar 401 quando o token for malformado                 | Com `Bearer token.malformado`, lança `AppError`, não chama `next()`, não preenche `req.user`, e o `errorHandler` responde `status(401)` com `{ message: 'Token de autenticação inválido' }`. |
| 8   | deve anexar `req.user` corretamente com token válido            | Com um token HS256 assinado com o segredo fictício, `next()` é chamado uma única vez **sem argumentos** e `req.user` contém o `id` e o `role` do token.                                      |

### `optionalAuthMiddleware` — autenticação opcional

| #   | Teste                                                                       | Comportamento esperado                                                                                                          |
| --- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| —   | deve seguir como visitante, sem lançar 401, quando o token estiver expirado | Não lança erro, chama `next()` sem argumentos e deixa `req.user` indefinido (usado em rotas públicas como o detalhe de evento). |

### `AppError` e `errorHandler` — padronização das respostas de erro

| #   | Teste                                                                                | Comportamento esperado                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9   | deve formatar AppError com statusCode e message corretos                             | `AppError` é um `Error` com `name: 'AppError'` e status padrão 400; o `errorHandler` responde `status(404)` com `{ message: 'Evento não encontrado' }` para `new AppError('Evento não encontrado', 404)`.       |
| —   | deve responder 422 com "Dados inválidos" e erros por campo para ZodError não tratado | Um `ZodError` que chegue ao `errorHandler` gera `status(422)`, `message: 'Dados inválidos'` e `issues` apenas no campo inválido (`role`).                                                                       |
| 10  | deve retornar 500 para erro inesperado no errorHandler                               | Um `Error` comum gera `status(500)` com `{ message: 'Erro interno do servidor' }`, sem expor a mensagem interna nem o `stack` (fora do ambiente de desenvolvimento), e o erro é registrado com `console.error`. |

## 7. Adaptações em relação à divisão da equipe

- **Teste 4 — "payload de inscrição sem eventoId":** no código real, a inscrição é feita em `POST /events/:id/register`. O ID do evento vem do **parâmetro da rota** e é validado por `eventoIdParamSchema` (campo `id`) no `InscricaoController`; o corpo da requisição (`inscricaoBodySchema`) contém apenas o `cpf` opcional. Por isso, o teste valida a ausência e o formato do `id` no schema de parâmetros. O objetivo original (impedir inscrição sem identificação do evento) foi mantido.
- **Teste 5 — "mensagens de erro padronizadas do Zod":** a aplicação padroniza os erros do Zod pela função `validar()`, usada pelos controllers, que lança `AppError` 400 com `message: 'Erro de validação'` e os erros por campo em `issues`. O teste verifica esse formato. O outro caminho de padronização (`ZodError` tratado diretamente pelo `errorHandler` com status 422) foi coberto em um teste complementar.
- **Testes 6 e 7 — "retornar 401":** o `authMiddleware` não escreve a resposta HTTP. Ele **lança** um `AppError`, que o Express 5 encaminha ao `errorHandler`, responsável por definir o status e o corpo da resposta. Por isso, esses testes verificam as duas etapas: o erro lançado pelo middleware e a resposta 401 gerada pelo `errorHandler` a partir desse erro.

## 8. Isolamento e uso de mocks

- **Variáveis de ambiente:** `src/config/env.ts` exige `DATABASE_URL`, `SMTP_HOST` etc. O teste substitui esse módulo com `jest.mock('../../src/config/env', ...)` por um objeto com valores fictícios (`NODE_ENV: 'test'` e um `JWT_SECRET` de teste). Não é necessário criar ou fornecer um arquivo `.env` para executar esta suíte. O setup do Jest do projeto (`tests/setup.ts`) importa `dotenv/config` e, por isso, pode carregar um `.env` se ele existir. Mesmo assim, as unidades testadas usam apenas o módulo `env` mockado, e os testes não dependem de credenciais reais, banco de dados ou serviços externos.
- **Banco de dados e serviços externos:** nenhuma das unidades testadas importa o Prisma, o mailer, o storage ou a Asaas. Por isso, não há conexão com banco de dados, envio de e-mail ou chamada de rede.
- **Express:** `req` e `res` são objetos falsos. `res.status` e `res.json` são `jest.fn()`, e `next` é um `jest.fn()` usado para verificar se o middleware liberou a requisição.
- **Tokens:** são gerados no próprio teste com `jsonwebtoken`, usando o segredo fictício, inclusive o token expirado.
- **`console.error`:** no teste 10, ele é espionado com `jest.spyOn` para evitar poluir a saída e para verificar que o erro é registrado. O `afterEach` com `jest.restoreAllMocks()` restaura o comportamento original. A configuração do projeto também usa `clearMocks: true`.
- **Independência:** cada teste cria seus próprios dados. A suíte foi executada em ordem aleatória (`--randomize`, com as sementes 1, 42 e 2026) e com testes isolados (`-t`), sempre com aprovação.

## 9. Resultado obtido

Comando executado:

```bash
npx jest tests/unit/validacao-middlewares.unit.spec.ts --runInBand --verbose
```

Resultado:

```
Test Suites: 1 passed, 1 total
Tests:       14 passed, 14 total
Snapshots:   0 total
```

| Teste                                                                                | Resultado |
| ------------------------------------------------------------------------------------ | --------- |
| 1. deve aceitar payload válido de criação de usuário                                 | ✅ passou |
| 2. deve rejeitar payload de evento sem título                                        | ✅ passou |
| 3. deve rejeitar payload de evento com capacidade negativa                           | ✅ passou |
| deve tratar a capacidade no limite: rejeitar 0 e aceitar 1                           | ✅ passou |
| 4. deve rejeitar inscrição sem o ID do evento (parâmetro :id da rota)                | ✅ passou |
| 5. deve padronizar os erros do Zod em AppError 400 com as mensagens por campo        | ✅ passou |
| deve lançar AppError 401 em usuarioLogado() quando req.user não existe               | ✅ passou |
| 6. deve retornar 401 quando o header Authorization estiver ausente                   | ✅ passou |
| 7. deve retornar 401 quando o token for malformado                                   | ✅ passou |
| 8. deve anexar req.user corretamente com token válido                                | ✅ passou |
| deve seguir como visitante, sem lançar 401, quando o token estiver expirado          | ✅ passou |
| 9. deve formatar AppError com statusCode e message corretos                          | ✅ passou |
| deve responder 422 com "Dados inválidos" e erros por campo para ZodError não tratado | ✅ passou |
| 10. deve retornar 500 para erro inesperado no errorHandler                           | ✅ passou |

**Verificação complementar contra falsos positivos (testes de mutação):** durante o desenvolvimento, em uma cópia temporária e isolada do código, foram introduzidos 14 defeitos propositais, um de cada vez. Essa verificação não faz parte da suíte entregue nem do comando de execução acima. Entre eles: trocar o status 401 por 403, permitir capacidade negativa ou zero, tornar o título opcional, expor a mensagem interna no erro 500 e alterar o status padrão do `AppError`. Todos os 14 defeitos foram detectados por pelo menos um teste, e cada um dos 14 testes detectou pelo menos um defeito. O código original do projeto não foi alterado.
