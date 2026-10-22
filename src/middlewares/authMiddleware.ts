import type { NextFunction, Request, Response } from 'express'

import { AppError } from '../errors/AppError'
import { verifyToken } from '../utils/jwt'

export function authMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization

  if (!header?.startsWith('Bearer ')) {
    throw new AppError('Token de autenticação ausente', 401)
  }

  const token = header.replace('Bearer ', '')

  try {
    req.user = verifyToken(token)
    next()
  } catch {
    throw new AppError('Token de autenticação inválido', 401)
  }
}

/**
 * Para rotas públicas que mudam a resposta quando há alguém logado (ex: o
 * detalhe do evento diz se o usuário já está inscrito). Sem token, ou com token
 * inválido, segue como visitante em vez de responder 401.
 */
export function optionalAuthMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization

  if (header?.startsWith('Bearer ')) {
    try {
      req.user = verifyToken(header.replace('Bearer ', ''))
    } catch {
      req.user = undefined
    }
  }

  next()
}
