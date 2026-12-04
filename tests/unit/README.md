# Testes unitários — Módulo de Eventos (CRUD)

**Aluna:** Maria Eduarda de Paula Nascimento
**Disciplina:** Engenharia de Software — Lista de Avaliação 3
**Projeto:** NectOne — API (backend)
**Ferramenta:** Jest + ts-jest (TypeScript)
**Arquivo dos testes:** `tests/unit/evento.unit.spec.ts`

## O que é testado

Os testes verificam o módulo de Eventos de forma **unitária**: o `EventService`, o validador do Zod (`event.validator.ts`) e os middlewares de permissão (`ownershipMiddleware` e `organizerMiddleware`) são testados isolados.

Os repositórios, os serviços auxiliares (notificações e lista de espera) e o Prisma são substituídos por **mocks do Jest**. Por isso, os testes **não precisam de banco de dados**, servidor ou internet.

| # | Teste | O que verifica |
|---|-------|----------------|
| 1 | Deve criar evento com dados válidos | O service monta e grava o evento (status `published` por padrão, sem preço quando é gratuito, ligado ao organizador). |
| 2 | Deve listar somente eventos publicados | A listagem filtra por `status: 'published'` e calcula inscritos e vagas restantes. |
| 3 | Deve buscar evento por ID existente | Retorna o detalhe do evento com inscritos, vagas, média das avaliações, e conta a visualização. |
| 4 | Deve retornar 404 ao buscar evento inexistente | Lança erro 404 "Evento não encontrado" e não conta visualização. |
| 5 | Deve atualizar evento pelo organizador dono | O middleware deixa o dono passar e o service grava só o campo alterado. |
| 6 | Deve impedir atualização por quem não é o organizador | O middleware bloqueia com erro 403. |
| 7 | Deve deletar evento pelo organizador dono | O evento é excluído e os inscritos recebem o aviso de cancelamento. |
| 8 | Deve impedir deleção por usuário não autenticado | O middleware bloqueia com erro 401 sem consultar o banco. |
| 9 | Deve validar campos obrigatórios na criação | O Zod aponta os campos obrigatórios e o service recusa com erro 400. |
| 10 | Deve rejeitar dataHora em formato inválido | O Zod recusa data fora do padrão ISO 8601 (ex.: `10/12/2099 19:00`). |
| 11 | (extra) Deve impedir criação por participante | O middleware de organizador bloqueia com erro 403. |
| 12 | (extra) Deve recusar evento gratuito com preço | O Zod recusa evento gratuito com preço maior que zero. |

## Passo a passo para rodar os testes

### 1. Pré-requisitos

- **Node.js** 22 ou mais recente ([nodejs.org](https://nodejs.org)).
- **Git**.

Para conferir se estão instalados, rode no terminal:

```bash
node -v
git --version
```

### 2. Baixar o projeto

```bash
git clone https://github.com/Vinidevs/NectOneBack.git
cd NectOneBack
```

### 3. Instalar as dependências

```bash
npm install
```

### 4. Criar o arquivo de configuração `.env`

O projeto lê as configurações do arquivo `.env`. Basta copiar o exemplo que já vem no repositório:

- **Windows (PowerShell):** `Copy-Item .env.example .env`
- **Linux / macOS:** `cp .env.example .env`

> Os testes unitários não usam o banco de dados, então não é preciso alterar nada nesse arquivo.

### 5. Gerar o cliente do Prisma

```bash
npx prisma generate
```

### 6. Rodar os testes unitários

```bash
npx jest tests/unit --verbose
```

Resultado esperado:

```
PASS tests/unit/evento.unit.spec.ts
  Módulo de Eventos (CRUD) - testes unitários
    √ deve criar evento com dados válidos
    √ deve listar somente eventos publicados, com inscritos e vagas restantes
    √ deve buscar evento por ID existente e contar a visualização
    √ deve retornar 404 ao buscar evento inexistente
    √ deve atualizar evento pelo organizador dono
    √ deve impedir atualização por quem não é o organizador do evento (403)
    √ deve deletar evento pelo organizador dono e avisar os inscritos
    √ deve impedir deleção por usuário não autenticado (401)
    √ deve validar campos obrigatórios na criação
    √ deve rejeitar dataHora em formato inválido
    √ deve impedir criação de evento por usuário com perfil participante (403)
    √ deve recusar evento gratuito com preço maior que zero

Tests: 12 passed, 12 total
```

## Rodar a aplicação (opcional)

Para subir a API e usar os endpoints de eventos de verdade, é preciso um PostgreSQL rodando, com o endereço dele no `DATABASE_URL` do `.env`. Depois:

```bash
npx prisma migrate deploy   # cria as tabelas no banco
npm run dev                 # sobe a API em http://localhost:3333
```

> O comando `npm test` roda **todos** os testes do projeto, incluindo os de integração, que precisam do banco. Para rodar só os testes unitários deste trabalho, use `npx jest tests/unit`.
