import fs from 'node:fs'
import path from 'node:path'

/**
 * Pasta local das imagens enviadas (capas de evento e de comunidade), servida
 * em /uploads. Em produção com disco efêmero (ex: Render free) os arquivos somem
 * a cada deploy; quando isso importar, trocar o `salvarImagem` por um bucket
 * (S3/R2) mantendo o mesmo contrato de resposta `{ url }`.
 */
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads')

fs.mkdirSync(UPLOADS_DIR, { recursive: true })

export const TAMANHO_MAXIMO_IMAGEM = 5 * 1024 * 1024
