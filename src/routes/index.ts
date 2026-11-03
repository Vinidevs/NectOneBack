import { Router } from 'express'

import { statusRoutes } from './statusRoutes'
import { userRoutes } from './userRoutes'
import eventRoutes from './event.routes'
import comunidadeRoutes from './comunidade.routes'
import uploadRoutes from './upload.routes'

export const routes = Router()

routes.use(statusRoutes)
routes.use(userRoutes)
routes.use(eventRoutes)
routes.use(comunidadeRoutes)
routes.use(uploadRoutes)
