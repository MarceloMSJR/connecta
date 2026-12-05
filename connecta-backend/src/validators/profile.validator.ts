import { z } from 'zod';

export const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  bio: z.string().max(500, 'A biografia pode ter no máximo 500 caracteres').optional(),
  profession: z.string().max(100).optional(),
  city: z.string().min(2, 'Cidade obrigatória').max(100),
  state: z.string().length(2, 'Informe a UF do estado com 2 letras (ex: SP, RJ)').toUpperCase(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  relationship_goal: z.enum([
    'Relacionamento sério',
    'Amizade e novas conexões',
    'Algo casual',
    'Ainda descobrindo',
    'Suporte'
  ], {
    errorMap: () => ({ message: 'Objetivo de relacionamento inválido' })
  }).optional(),
  interest_ids: z.array(z.number().int().positive()).optional()
});

export const addPhotoSchema = z.object({
  photo_url: z.string().url('URL da foto inválida').max(255),
  is_primary: z.boolean().optional().default(false)
});

export const likeSchema = z.object({
  receiver_id: z.number().int().positive('ID de usuário destinatário inválido'),
  action: z.enum(['LIKE', 'PASS'], {
    errorMap: () => ({ message: 'Ação deve ser LIKE ou PASS' })
  })
});

export const discoverQuerySchema = z.object({
  min_age: z.coerce.number().int().min(18).max(100).optional(),
  max_age: z.coerce.number().int().min(18).max(100).optional(),
  city: z.string().optional(),
  interest_id: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20)
});
