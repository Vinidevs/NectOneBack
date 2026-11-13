-- AlterEnum
ALTER TYPE "StatusInscricao" ADD VALUE 'LISTA_ESPERA';

-- AlterTable
ALTER TABLE "eventos" ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "inscricoes" ADD COLUMN     "entrou_na_fila_em" TIMESTAMP(3);

