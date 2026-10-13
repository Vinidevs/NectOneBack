import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'

import { env } from '../config/env'
import { AppError } from '../errors/AppError'

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ message: error.message, issues: error.issues })
    return
  }

  if (error instanceof ZodError) {
    res.status(422).json({ message: 'Dados inválidos', issues: error.flatten().fieldErrors })
    return
  }

  console.error(error)
  res.status(500).json({
    message: 'Erro interno do servidor',
    stack: env.NODE_ENV === 'development' && error instanceof Error ? error.stack : undefined,
  })
}
