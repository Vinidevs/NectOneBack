import type { NextFunction, Request, Response } from 'express';

import { AppError } from '../errors/AppError';

/**
 * Garante que só um organizador autenticado passe adiante.
 *
 * O papel vem do token (generateToken grava { id, role } no login), mas um
 * token antigo ou emitido sem role chegaria aqui com undefined — por isso a
 * comparação é explícita com 'organizador' em vez de "diferente de participante".
 *
 * Usar sempre depois do authMiddleware.
 */
export function organizerMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const user = req.user;

  if (!user) {
    next(new AppError('Utilizador não autenticado', 401));
    return;
  }

  if (user.role !== 'organizador') {
    next(new AppError('Somente organizadores podem realizar esta ação', 403));
    return;
  }

  next();
}
