import { z } from 'zod';

export const createEventSchema = z.object({
  titulo: z.string().min(3, 'O título deve ter pelo menos 3 caracteres.'),
  descricao: z.string().min(10, 'A descrição deve ter pelo menos 10 caracteres.'),
  categoria: z.string().min(2, 'A categoria é obrigatória.'),
  dataHora: z.string().datetime('A data e hora devem estar num formato válido (ISO 8601).'),
  local: z.string().min(3, 'O local é obrigatório.'),
  capacidade: z.number().int().positive().optional(),
  imagemCapa: z.string().url('A imagem de capa deve ser um URL válido.').optional(),
});

export const updateEventSchema = createEventSchema.partial();