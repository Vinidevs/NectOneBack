-- AlterEnum
ALTER TYPE "StatusInscricao" ADD VALUE 'PENDENTE_PAGAMENTO';

-- AlterTable
ALTER TABLE "User" ADD COLUMN "cpf" TEXT,
ADD COLUMN "asaasCustomerId" TEXT;

-- AlterTable
ALTER TABLE "inscricoes" ADD COLUMN "asaas_payment_id" TEXT,
ADD COLUMN "checkout_url" TEXT,
ADD COLUMN "valor_pago" DECIMAL(10,2),
ADD COLUMN "pago_em" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "inscricoes_asaas_payment_id_key" ON "inscricoes"("asaas_payment_id");

-- CreateTable
CREATE TABLE "pagamento_eventos" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'asaas',
    "tipo" TEXT NOT NULL,
    "payment_id" TEXT,
    "payload" JSONB NOT NULL,
    "processado" BOOLEAN NOT NULL DEFAULT false,
    "erro" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagamento_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pagamento_eventos_payment_id_idx" ON "pagamento_eventos"("payment_id");
