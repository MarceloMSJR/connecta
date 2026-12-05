import { api } from './api';
import type { AuthResponse, LoginDTO, RegisterDTO, User } from '@/types/auth.types';

export const authService = {
  login: (data: LoginDTO) => api.post<AuthResponse>('/auth/login', data).then((r) => r.data),
  register: (data: RegisterDTO) => api.post<AuthResponse>('/auth/register', data).then((r) => r.data),
  me: () => api.get<{ user: User }>('/auth/me').then((r) => r.data.user),
};
