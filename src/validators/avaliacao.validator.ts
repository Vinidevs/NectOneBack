import { z } from 'zod';

export const avaliacaoSchema = z.object({
  nota: z
    .number({ message: 'Escolha uma nota de 1 a 5.' })
    .int('A nota deve ser um número inteiro.')
    .min(1, 'A nota mínima é 1.')
    .max(5, 'A nota máxima é 5.'),
  comentario: z.string().max(1000, 'O comentário pode ter no máximo 1000 caracteres.').nullable().optional(),
});

export const avaliacoesQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(50).optional().default(10),
});
