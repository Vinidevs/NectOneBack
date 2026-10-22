import { z } from 'zod';

export const eventoIdParamSchema = z.object({
  id: z.string().uuid({ message: 'O ID do evento deve ser um UUID válido.' }),
});

const paginacao = {
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(100).optional().default(10),
};

export const participantesQuerySchema = z.object(paginacao);

export const minhasInscricoesQuerySchema = z.object({
  ...paginacao,
  // Aceita "confirmada"/"cancelada" em qualquer caixa; o enum do banco é maiúsculo.
  status: z
    .string()
    .transform((valor) => valor.toUpperCase())
    .pipe(z.enum(['CONFIRMADA', 'CANCELADA']))
    .optional(),
  periodo: z.enum(['futuros', 'passados']).optional(),
});
