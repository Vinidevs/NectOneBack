import { z } from 'zod';

const paginacao = {
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(100).optional().default(10),
};

export const comunidadeIdParamSchema = z.object({
  id: z.string().uuid({ message: 'O ID da comunidade deve ser um UUID válido.' }),
});

export const paginacaoQuerySchema = z.object(paginacao);

export const createComunidadeSchema = z.object({
  nome: z.string().min(3, 'O nome deve ter pelo menos 3 caracteres.'),
  descricao: z.string().optional(),
});