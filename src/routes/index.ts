import { Router } from 'express'

import { statusRoutes } from './statusRoutes'

export const routes = Router()

routes.use(statusRoutes)
