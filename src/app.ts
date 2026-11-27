import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import morgan from 'morgan'

import { env } from './config/env'
import { UPLOADS_DIR } from './config/uploads'
import { errorHandler } from './middlewares/errorHandler'
import { limiteGeral } from './middlewares/rateLimit'
import { routes } from './routes'

const app = express()

// Atrás de um proxy (Caddy): confia só no primeiro salto para ler o IP real
// do X-Forwarded-For, usado pelo rate limit.
app.set('trust proxy', 1)

app.use(helmet())
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }))
app.use(morgan(env.NODE_ENV === 'development' ? 'dev' : 'combined'))
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true, limit: '1mb' }))
app.use(limiteGeral)

// Capas enviadas pelos organizadores. O helmet marca tudo como same-origin;
// aqui a imagem precisa abrir no front, que roda em outra origem.
app.use(
  '/uploads',
  (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    next()
  },
  express.static(UPLOADS_DIR, { maxAge: '30d', immutable: true, index: false }),
)

app.use(routes)

// Error handler (SEMPRE por último)
app.use(errorHandler)

export { app }
