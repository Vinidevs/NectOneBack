import { Router } from 'express'

import { statusController } from '../controllers/statusController'

export const statusRoutes = Router()

statusRoutes.get('/health', statusController.getHealth)
