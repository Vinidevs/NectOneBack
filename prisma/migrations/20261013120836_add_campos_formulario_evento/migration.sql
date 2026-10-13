-- AlterTable
ALTER TABLE "eventos" ADD COLUMN     "endereco" TEXT,
ADD COLUMN     "gratuito" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "preco" DECIMAL(10,2),
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'published',
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
