import { z } from 'zod';

export const EVENT_STATUS = ['published', 'draft'] as const;

const eventoBaseSchema = z.object({
  titulo: z.string().min(3, 'O título deve ter pelo menos 3 caracteres.'),
  descricao: z.string().min(10, 'A descrição deve ter pelo menos 10 caracteres.'),
  categoria: z.string().min(2, 'A categoria é obrigatória.'),
  dataHora: z.string().datetime('A data e hora devem estar num formato válido (ISO 8601).'),
  local: z.string().min(3, 'O local é obrigatório.'),
  endereco: z.string().min(3, 'O endereço deve ter pelo menos 3 caracteres.').optional(),
  capacidade: z.number().int().positive().optional(),
  imagemCapa: z.string().url('A imagem de capa deve ser um URL válido.').nullable().optional(),
  gratuito: z.boolean().optional(),
  preco: z.number().nonnegative('O preço não pode ser negativo.').optional(),
  tags: z.array(z.string().min(1)).max(10, 'No máximo 10 tags.').optional(),
  status: z.enum(EVENT_STATUS).optional(),
  comunidadeId: z.string().uuid('ID da comunidade inválido').nullable().optional(),
});

/** Evento gratuito não pode ter preço maior que zero. Vale na criação e na edição. */
const gratuitoSemPreco = (data: { gratuito?: boolean; preco?: number }) =>
  !data.gratuito || data.preco === undefined || data.preco === 0;

const ERRO_GRATUITO = {
  message: 'Um evento gratuito não pode ter preço.',
  path: ['preco'],
};

export const createEventSchema = eventoBaseSchema
  .refine(gratuitoSemPreco, ERRO_GRATUITO)
  // Na criação dá para exigir o par completo: quem marca "pago" tem que informar
  // o valor. Na edição não dá, porque o preço pode já estar salvo no registro.
  .refine((data) => data.gratuito !== false || data.preco !== undefined, {
    message: 'Informe o preço ou marque o evento como gratuito.',
    path: ['preco'],
  });

export const updateEventSchema = eventoBaseSchema.partial().refine(gratuitoSemPreco, ERRO_GRATUITO);
