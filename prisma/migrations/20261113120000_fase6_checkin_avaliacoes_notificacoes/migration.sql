-- AlterTable
ALTER TABLE "inscricoes" ADD COLUMN     "avaliacao_solicitada_em" TIMESTAMP(3),
ADD COLUMN     "checkin_em" TIMESTAMP(3),
ADD COLUMN     "codigo_checkin" TEXT,
ADD COLUMN     "lembrete_enviado_em" TIMESTAMP(3);

-- Inscrições que já existiam ganham um código de ingresso antes da coluna
-- virar obrigatória (as novas recebem o código pela aplicação).
UPDATE "inscricoes" SET "codigo_checkin" = upper(substr(md5(random()::text || "id"), 1, 8));
ALTER TABLE "inscricoes" ALTER COLUMN "codigo_checkin" SET NOT NULL;

-- CreateTable
CREATE TABLE "avaliacoes" (
    "id" TEXT NOT NULL,
    "evento_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "nota" INTEGER NOT NULL,
    "comentario" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "avaliacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificacoes" (
    "id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "mensagem" TEXT NOT NULL,
    "link" TEXT,
    "lida_em" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "avaliacoes_evento_id_usuario_id_key" ON "avaliacoes"("evento_id", "usuario_id");

-- CreateIndex
CREATE INDEX "notificacoes_usuario_id_created_at_idx" ON "notificacoes"("usuario_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "inscricoes_codigo_checkin_key" ON "inscricoes"("codigo_checkin");

-- AddForeignKey
ALTER TABLE "avaliacoes" ADD CONSTRAINT "avaliacoes_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "eventos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "avaliacoes" ADD CONSTRAINT "avaliacoes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

