import { z } from 'zod';

export const createComunidadeSchema = z.object({
  nome: z.string().min(3, 'O nome deve ter pelo menos 3 caracteres.'),
  descricao: z.string().min(10, 'A descrição deve ter pelo menos 10 caracteres.'),
  imagem: z.string().url('A imagem deve ser um URL válido.').optional(),
});

export const updateComunidadeSchema = createComunidadeSchema.partial();