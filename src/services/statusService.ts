import { statusRepository } from '../repositories/statusRepository'

export const statusService = {
  async getHealth() {
    let database: 'up' | 'down' = 'down'

    try {
      await statusRepository.checkDatabaseConnection()
      database = 'up'
    } catch {
      database = 'down'
    }

    return {
      status: 'ok',
      database,
      timestamp: new Date().toISOString(),
    }
  },
}
