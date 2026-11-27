import fs from 'node:fs/promises'
import path from 'node:path'
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

import { env } from './env'
import { UPLOADS_DIR } from './uploads'

const CONTENT_TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

let cliente: S3Client | null = null
let bucketPronto: Promise<void> | null = null

function s3(): S3Client | null {
  if (!env.S3_ENDPOINT) return null
  cliente ??= new S3Client({
    endpoint: `http${env.S3_USE_SSL ? 's' : ''}://${env.S3_ENDPOINT}:${env.S3_PORT}`,
    region: 'us-east-1',
    forcePathStyle: true, // MinIO usa bucket no caminho, não no subdomínio
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
  })
  return cliente
}

/**
 * Cria o bucket com leitura pública só de objetos (s3:GetObject): as capas
 * abrem direto no navegador, mas ninguém lista o conteúdo do bucket.
 */
function garantirBucket(client: S3Client) {
  bucketPronto ??= (async () => {
    const Bucket = env.S3_BUCKET
    const existe = await client.send(new HeadBucketCommand({ Bucket })).then(() => true, () => false)
    if (!existe) await client.send(new CreateBucketCommand({ Bucket }))
    await client.send(
      new PutBucketPolicyCommand({
        Bucket,
        Policy: JSON.stringify({
          Version: '2012-10-17',
          Statement: [
            { Effect: 'Allow', Principal: { AWS: ['*'] }, Action: ['s3:GetObject'], Resource: [`arn:aws:s3:::${Bucket}/*`] },
          ],
        }),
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
  const client = s3()
  if (client) {
    await garantirBucket(client)
    await client.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: nome,
        Body: buffer,
        ContentType: CONTENT_TYPES[extensao] ?? 'application/octet-stream',
        CacheControl: 'public, max-age=2592000, immutable',
      }),
    )
    const publico = (env.S3_PUBLIC_URL ?? `http${env.S3_USE_SSL ? 's' : ''}://${env.S3_ENDPOINT}:${env.S3_PORT}`).replace(/\/$/, '')
    return `${publico}/${env.S3_BUCKET}/${nome}`
  }

  await fs.writeFile(path.join(UPLOADS_DIR, nome), buffer)
  return `${baseLocal.replace(/\/$/, '')}/uploads/${nome}`
}
