import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/prisma';
import { AppError } from '../errors/AppError';

export const comunidadeOwnershipMiddleware = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const id = req.params.id as string;
    const usuarioId = req.user?.id || (req as any).userId;

    if (!usuarioId) {
      throw new AppError('Utilizador não autenticado.', 401);
    }

    const comunidade = await prisma.comunidade.findUnique({
      where: { id },
      select: { organizadorId: true },
    });

    if (!comunidade) {
      throw new AppError('Comunidade não encontrada.', 404);
    }

    if (comunidade.organizadorId !== usuarioId) {
      throw new AppError('Ação negada: não és o organizador desta comunidade.', 403);
    }

    next();
  } catch (error) {
    next(error); // Repassa o erro para o errorHandler
  }
};