import { z } from 'zod';

export const createBlockSchema = z.object({
  blocked_id: z.number({ message: 'O ID do usuário a ser bloqueado é obrigatório' })
    .int('ID de usuário inválido')
    .positive('ID de usuário inválido')
});

export const createReportSchema = z.object({
  reported_user_id: z.number({ message: 'O ID do usuário denunciado é obrigatório' })
    .int('ID de usuário inválido')
    .positive('ID de usuário inválido'),
  reason: z.string({ message: 'O motivo da denúncia é obrigatório' })
    .trim()
    .min(3, 'O motivo deve conter ao menos 3 caracteres')
    .max(100, 'O motivo deve ter no máximo 100 caracteres'),
  description: z.string().trim().max(1000, 'A descrição pode ter no máximo 1000 caracteres').optional(),
  block_user: z.boolean().optional().default(false)
});

export const updateReportStatusSchema = z.object({
  status: z.enum(['PENDING', 'REVIEWED', 'DISMISSED', 'RESOLVED'], {
    message: 'Status inválido. Escolha: PENDING, REVIEWED, DISMISSED ou RESOLVED'
  }),
  ban_user: z.boolean().optional().default(false)
});

export const reportQuerySchema = z.object({
  status: z.enum(['PENDING', 'REVIEWED', 'DISMISSED', 'RESOLVED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});
