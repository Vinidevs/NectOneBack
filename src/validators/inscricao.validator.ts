import { z } from 'zod';

export const registerInscricaoSchema = z.object({
  id: z.string().uuid({ message: 'O ID do evento deve ser um UUID válido.' }),
});