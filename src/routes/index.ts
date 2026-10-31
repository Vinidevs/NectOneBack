import { Router } from 'express'

import { statusRoutes } from './statusRoutes'
import { userRoutes } from './userRoutes'
import eventRoutes from './event.routes'
import comunidadeRoutes from './comunidade.routes' // <-- Adicionado

export const routes = Router()

routes.use(statusRoutes)
routes.use(userRoutes)
routes.use(eventRoutes)
routes.use(comunidadeRoutes) 