import type { NextFunction, Request, Response } from 'express'
import multer from 'multer'

import { TAMANHO_MAXIMO_IMAGEM } from '../config/uploads'
import { AppError } from '../errors/AppError'

const TIPOS_ACEITOS = ['image/jpeg', 'image/png', 'image/webp']

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: TAMANHO_MAXIMO_IMAGEM, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (TIPOS_ACEITOS.includes(file.mimetype)) callback(null, true)
    else callback(new AppError('Envie uma imagem JPG, PNG ou WebP.', 400))
  },
}).single('imagem')

/** Lê um único arquivo no campo `imagem` (multipart) e traduz os erros do multer. */
export function uploadImageMiddleware(req: Request, res: Response, next: NextFunction): void {
  upload(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      next(
        error.code === 'LIMIT_FILE_SIZE'
          ? new AppError('A imagem deve ter no máximo 5 MB.', 413)
          : new AppError('Envio de arquivo inválido.', 400),
      )
      return
    }
    next(error)
  })
}
