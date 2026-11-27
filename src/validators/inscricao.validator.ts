import { z } from 'zod';

export const eventoIdParamSchema = z.object({
  id: z.string().uuid({ message: 'O ID do evento deve ser um UUID válido.' }),
});

const paginacao = {
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(100).optional().default(10),
};

export const participantesQuerySchema = z.object({
  ...paginacao,
  busca: z.string().trim().max(100).optional(),
});

/** Check-in pelo código do ingresso (QR ou digitado) ou, na lista, pelo id da inscrição. */
export const checkinSchema = z
  .object({
    codigo: z.string().trim().min(4, 'Código inválido.').max(64, 'Código inválido.').optional(),
    inscricaoId: z.string().uuid('ID da inscrição inválido.').optional(),
  })
  .refine((data) => Boolean(data.codigo) !== Boolean(data.inscricaoId), {
    message: 'Informe o código do ingresso ou a inscrição.',
    path: ['codigo'],
  });

export const desfazerCheckinParamsSchema = z.object({
  id: z.string().uuid({ message: 'O ID do evento deve ser um UUID válido.' }),
  inscricaoId: z.string().uuid({ message: 'O ID da inscrição deve ser um UUID válido.' }),
});

export const minhasInscricoesQuerySchema = z.object({
  ...paginacao,
  // Aceita "confirmada", "cancelada", "lista_espera" em qualquer caixa, ou vários
  // separados por vírgula ("confirmada,lista_espera"); o enum do banco é maiúsculo.
  status: z
    .string()
    .transform((valor) => valor.toUpperCase().split(',').map((s) => s.trim()))
    .pipe(z.array(z.enum(['CONFIRMADA', 'CANCELADA', 'LISTA_ESPERA', 'PENDENTE_PAGAMENTO'])).min(1))
    .optional(),
  periodo: z.enum(['futuros', 'passados']).optional(),
});

/** Corpo opcional da inscrição: o CPF só é pedido em evento pago, na primeira compra. */
export const inscricaoBodySchema = z.object({
  cpf: z.string().trim().max(20).optional(),
});
