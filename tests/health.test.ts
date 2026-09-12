import request from 'supertest'

import { app } from '../src/app'

describe('GET /health', () => {
  it('retorna o status da API e do banco de dados', async () => {
    const response = await request(app).get('/health')

    expect([200, 503]).toContain(response.status)
    expect(response.body).toHaveProperty('status', 'ok')
    expect(response.body).toHaveProperty('database')
  })
})
