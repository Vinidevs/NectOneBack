import { Router } from 'express'

import { statusRoutes } from './statusRoutes'
import { userRoutes } from './userRoutes'

export const routes = Router()

routes.use(statusRoutes)
routes.use(userRoutes)
