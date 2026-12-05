import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().min(2, 'O nome deve ter no mínimo 2 caracteres').max(100),
  email: z.string().email('E-mail inválido').max(150),
  password: z.string().min(6, 'A senha deve ter no mínimo 6 caracteres'),
  confirmPassword: z.string().min(6),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de data inválido (AAAA-MM-DD)').refine((val) => {
    const birth = new Date(val);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age >= 18;
  }, {
    message: 'É necessário ter no mínimo 18 anos completos para se cadastrar na plataforma'
  }),
  gender: z.enum(['Masculino', 'Feminino', 'Outro'], {
    errorMap: () => ({ message: 'Gênero inválido' })
  }),
  interested_in: z.enum(['Masculino', 'Feminino', 'Todos'], {
    errorMap: () => ({ message: 'Interesse de preferência inválido' })
  }),
  accept_terms: z.boolean().refine(val => val === true, {
    message: 'Você deve aceitar os termos de uso para continuar'
  })
}).refine((data) => data.password === data.confirmPassword, {
  message: 'A confirmação de senha não confere com a senha informada',
  path: ['confirmPassword']
});

export const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  password: z.string().min(1, 'A senha é obrigatória')
});
