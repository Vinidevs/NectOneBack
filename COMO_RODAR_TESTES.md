* Os testes unitários do módulo de avaliações foram implementados com Jest em tests/unit/avaliacao.spec.ts na branch testes-marcilio. Como as dependências de banco (Prisma) e serviços externos foram mockadas, não é necessário subir o PostgreSQL ou o servidor para executá-los.

* Pré-requisitos
Node.js (v18 ou superior)
npm

* Execução
Acesse a pasta do projeto, mude para a branch dos testes, instale as dependências, gere os tipos do Prisma e execute a suíte no terminal:

* Bash
git checkout testes-marcilio
npm install
npx prisma generate
npx jest tests/unit/avaliacao.spec.ts


* O que está sendo testado
1- Criação de avaliação com nota válida (1 a 5) e envio de notificação ao organizador

2- Validação do schema Zod (rejeição de notas menores que 1, maiores que 5 ou decimais)

3- Bloqueio de avaliação para usuários sem inscrição confirmada no evento

4- Listagem paginada das avaliações junto com o resumo estatístico

5- Cálculo da média arredondada e distribuição das notas

6- Retorno 404 ao tentar avaliar evento inexistente

7- Retorno 401 quando a requisição não possui usuário autenticado

8- Bloqueio para o organizador não avaliar o próprio evento

9- Atualização de avaliação existente sem duplicar registro ou reenviar notificação

10- Exclusão da própria avaliação pelo participante