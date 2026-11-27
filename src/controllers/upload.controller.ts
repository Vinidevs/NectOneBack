import { randomUUID } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'

import { env } from '../config/env'
import { salvarImagem } from '../config/storage'
import { AppError } from '../errors/AppError'

/**
 * Extensão pelo conteúdo do arquivo, não pelo mimetype que o cliente declarou:
 * um .html renomeado para .png não passa.
 */
function extensaoPelaAssinatura(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg'
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png'
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp'
  }
  return null
}

export class UploadController {
  /** POST /uploads/images → 201 { url } com o endereço público da imagem salva. */
  async image(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file) throw new AppError('Nenhuma imagem enviada.', 400, { imagem: ['Selecione uma imagem.'] })

      const extensao = extensaoPelaAssinatura(req.file.buffer)
      if (!extensao) throw new AppError('Envie uma imagem JPG, PNG ou WebP.', 400)

      const nome = `${randomUUID()}.${extensao}`
      const base = env.PUBLIC_URL ?? `${req.protocol}://${req.get('host')}`
      const url = await salvarImagem(nome, req.file.buffer, extensao, base)
      res.status(201).json({ url })
    } catch (error) {
      next(error)
    }
  }
}
