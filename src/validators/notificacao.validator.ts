import { z } from 'zod';

export const notificacaoIdParamSchema = z.object({
  id: z.string().uuid({ message: 'O ID da notificação deve ser um UUID válido.' }),
});

export const listarNotificacoesQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(50).optional().default(20),
  // Query string só traz texto: "true"/"1" ligam o filtro, o resto desliga.
  naoLidas: z
    .string()
    .optional()
    .transform((valor) => valor === 'true' || valor === '1'),
});
