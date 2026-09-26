import type { NextFunction, Request, Response } from 'express';

import { AppError } from '../errors/AppError';
import { prisma } from '../config/prisma';

export async function ownershipMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user?.id;
    if (!userId) {
      throw new AppError('Utilizador não autenticado', 401);
    }

    const { id } = req.params;
    const eventId = Array.isArray(id) ? id[0] : id;

    const event = await prisma.evento.findUnique({
      where: { id: eventId },
      select: { organizadorId: true },
    });

    if (!event) {
      throw new AppError('Evento não encontrado', 404);
    }

    if (event.organizadorId !== userId) {
      throw new AppError('Sem permissão para modificar este evento', 403);
    }

    next();
  } catch (error) {
    next(error);
  }
}