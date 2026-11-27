import fs from 'node:fs/promises'
import path from 'node:path'
import { Client } from 'minio'

import { env } from './env'
import { UPLOADS_DIR } from './uploads'

const CONTENT_TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

let cliente: Client | null = null
let bucketPronto: Promise<void> | null = null

function minio(): Client | null {
  if (!env.S3_ENDPOINT) return null
  cliente ??= new Client({
    endPoint: env.S3_ENDPOINT,
    port: env.S3_PORT,
    useSSL: env.S3_USE_SSL,
    accessKey: env.S3_ACCESS_KEY,
    secretKey: env.S3_SECRET_KEY,
  })
  return cliente
}

/** Cria o bucket com leitura pública (as capas abrem direto no navegador), uma vez por processo. */
function garantirBucket(client: Client) {
  bucketPronto ??= (async () => {
    if (!(await client.bucketExists(env.S3_BUCKET))) await client.makeBucket(env.S3_BUCKET)
    await client.setBucketPolicy(
      env.S3_BUCKET,
      JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { AWS: ['*'] },
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${env.S3_BUCKET}/*`],
          },
        ],
      }),
    )
  })().catch((error) => {
    bucketPronto = null
    throw error
  })
  return bucketPronto
}

/**
 * Salva a imagem e devolve a URL pública. Com MinIO configurado, vai para o
 * bucket (persistente entre deploys); sem ele, cai na pasta local `uploads/`.
 * `baseLocal` é o endereço da API, usado só no modo local.
 */
export async function salvarImagem(nome: string, buffer: Buffer, extensao: string, baseLocal: string): Promise<string> {
  const client = minio()
  if (client) {
    await garantirBucket(client)
    await client.putObject(env.S3_BUCKET, nome, buffer, buffer.length, {
      'Content-Type': CONTENT_TYPES[extensao] ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=2592000, immutable',
    })
    const publico = (env.S3_PUBLIC_URL ?? `http${env.S3_USE_SSL ? 's' : ''}://${env.S3_ENDPOINT}:${env.S3_PORT}`).replace(/\/$/, '')
    return `${publico}/${env.S3_BUCKET}/${nome}`
  }

  await fs.writeFile(path.join(UPLOADS_DIR, nome), buffer)
  return `${baseLocal.replace(/\/$/, '')}/uploads/${nome}`
}
