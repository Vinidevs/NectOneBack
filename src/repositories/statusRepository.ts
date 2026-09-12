import { prisma } from '../config/prisma'

export const statusRepository = {
  async checkDatabaseConnection(): Promise<boolean> {
    await prisma.$queryRaw`SELECT 1`
    return true
  },
}
