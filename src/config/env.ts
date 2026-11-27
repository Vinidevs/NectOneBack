import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().default(3333),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ORIGIN: z.string().min(1),
  /** Endereço público da API, usado nos links das imagens enviadas. Sem ele, usa o host da requisição. */
  PUBLIC_URL: z.string().url().optional(),
  JWT_SECRET: z.string().min(1),
  JWT_EXPIRES_IN: z.string().default('7d'),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z.preprocess((v) => v === 'true' || v === true, z.boolean()).default(false),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  MAIL_FROM: z.string().min(1),
  /** Endereço do front, usado nos links dos e-mails. */
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  /** De quanto em quanto tempo o agendador procura lembretes e pedidos de avaliação. 0 desliga. */
  JOBS_INTERVAL_MINUTES: z.coerce.number().min(0).default(15),

  /** Storage S3/MinIO das imagens. Sem S3_ENDPOINT, as imagens vão para a pasta local `uploads/`. */
  S3_ENDPOINT: z.string().optional(),
  S3_PORT: z.coerce.number().default(9000),
  S3_USE_SSL: z.preprocess((v) => v === 'true' || v === true, z.boolean()).default(false),
  S3_ACCESS_KEY: z.string().optional().default(''),
  S3_SECRET_KEY: z.string().optional().default(''),
  S3_BUCKET: z.string().default('nectone'),
  /** Endereço público do bucket (ex: https://s3.exemplo.com). A URL da imagem fica `${S3_PUBLIC_URL}/${S3_BUCKET}/arquivo`. */
  S3_PUBLIC_URL: z.string().url().optional(),

  /** Asaas (pagamento de eventos pagos). Sem a chave, evento pago responde 503 na inscrição. */
  ASAAS_API_KEY: z.string().optional(),
  ASAAS_API_BASE_URL: z.string().url().default('https://api.asaas.com/v3'),
  /** Token que a Asaas manda no header `asaas-access-token` de cada webhook. */
  ASAAS_WEBHOOK_TOKEN: z.string().optional(),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Variáveis de ambiente inválidas:', parsed.error.flatten().fieldErrors)
  throw new Error('Falha ao carregar variáveis de ambiente')
}

export const env = parsed.data
