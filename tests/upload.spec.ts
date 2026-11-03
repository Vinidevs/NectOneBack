import fs from 'node:fs'
import path from 'node:path'
import request from 'supertest'
import { app } from '../src/app'
import { UPLOADS_DIR } from '../src/config/uploads'
import { generateToken } from '../src/utils/jwt'

// PNG 1x1 válido.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

describe('POST /uploads/images', () => {
  // Não precisa de usuário no banco: as rotas só leem id e role do token.
  const orgToken = generateToken({ id: 'org-upload-test', role: 'organizador' })
  const partToken = generateToken({ id: 'part-upload-test', role: 'participante' })
  const criados: string[] = []

  afterAll(() => {
    for (const nome of criados) fs.rmSync(path.join(UPLOADS_DIR, nome), { force: true })
  })

  it('salva a imagem e devolve um URL que abre de outra origem', async () => {
    const res = await request(app)
      .post('/uploads/images')
      .set('Authorization', `Bearer ${orgToken}`)
      .attach('imagem', PNG, { filename: 'capa.png', contentType: 'image/png' })

    expect(res.status).toBe(201)
    expect(res.body.url).toMatch(/\/uploads\/[0-9a-f-]{36}\.png$/)

    const caminho = new URL(res.body.url).pathname
    criados.push(path.basename(caminho))

    const imagem = await request(app).get(caminho)
    expect(imagem.status).toBe(200)
    expect(imagem.headers['content-type']).toBe('image/png')
    expect(imagem.headers['cross-origin-resource-policy']).toBe('cross-origin')
  })

  it('recusa arquivo que diz ser imagem mas não é (400)', async () => {
    const res = await request(app)
      .post('/uploads/images')
      .set('Authorization', `Bearer ${orgToken}`)
      .attach('imagem', Buffer.from('<script>alert(1)</script>'), { filename: 'x.png', contentType: 'image/png' })

    expect(res.status).toBe(400)
  })

  it('recusa tipo fora da lista (400)', async () => {
    const res = await request(app)
      .post('/uploads/images')
      .set('Authorization', `Bearer ${orgToken}`)
      .attach('imagem', Buffer.from('GIF89a'), { filename: 'x.gif', contentType: 'image/gif' })

    expect(res.status).toBe(400)
  })

  it('400 sem arquivo', async () => {
    const res = await request(app).post('/uploads/images').set('Authorization', `Bearer ${orgToken}`)
    expect(res.status).toBe(400)
  })

  it('413 acima de 5 MB', async () => {
    const grande = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)])
    const res = await request(app)
      .post('/uploads/images')
      .set('Authorization', `Bearer ${orgToken}`)
      .attach('imagem', grande, { filename: 'grande.png', contentType: 'image/png' })

    expect(res.status).toBe(413)
  })

  it('403 para participante e 401 sem token', async () => {
    const part = await request(app)
      .post('/uploads/images')
      .set('Authorization', `Bearer ${partToken}`)
      .attach('imagem', PNG, { filename: 'capa.png', contentType: 'image/png' })
    expect(part.status).toBe(403)

    const anonimo = await request(app).post('/uploads/images').attach('imagem', PNG, 'capa.png')
    expect(anonimo.status).toBe(401)
  })
})
