import type { Request, Response } from 'express'

import { statusService } from '../services/statusService'

export const statusController = {
  async getHealth(_req: Request, res: Response) {
    const health = await statusService.getHealth()
    res.status(health.database === 'up' ? 200 : 503).json(health)
  },
}
