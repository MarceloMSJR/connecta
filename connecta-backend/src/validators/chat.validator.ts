import { z } from 'zod';

export const sendMessageSchema = z.object({
  message: z.string({ message: 'A mensagem é obrigatória' })
    .trim()
    .min(1, 'A mensagem não pode ser vazia')
    .max(2000, 'A mensagem pode ter no máximo 2000 caracteres')
});

export const messageHistorySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});
