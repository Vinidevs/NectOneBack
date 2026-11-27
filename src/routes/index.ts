import { Router } from 'express'

import { statusRoutes } from './statusRoutes'
import { userRoutes } from './userRoutes'
import eventRoutes from './event.routes'
import comunidadeRoutes from './comunidade.routes'
import uploadRoutes from './upload.routes'
import notificacaoRoutes from './notificacao.routes'
import dashboardRoutes from './dashboard.routes'
import webhookRoutes from './webhook.routes'

export const routes = Router()

routes.use(statusRoutes)
routes.use(userRoutes)
routes.use(eventRoutes)
routes.use(comunidadeRoutes)
routes.use(uploadRoutes)
routes.use(notificacaoRoutes)
routes.use(dashboardRoutes)
routes.use(webhookRoutes)
