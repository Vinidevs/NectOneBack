-- DropForeignKey
ALTER TABLE "inscricoes" DROP CONSTRAINT "inscricoes_usuarioId_fkey";

-- AddForeignKey
ALTER TABLE "inscricoes" ADD CONSTRAINT "inscricoes_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
