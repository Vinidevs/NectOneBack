import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/AppError';

/** Valida params/query/body e devolve 400 com os erros por campo. */
export function validar<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new AppError('Erro de validação', 400, result.error.flatten().fieldErrors);
  }
  return result.data;
}

export function usuarioLogado(req: Request): string {
  const usuarioId = req.user?.id;
  if (!usuarioId) throw new AppError('Utilizador não autenticado', 401);
  return usuarioId;
}
