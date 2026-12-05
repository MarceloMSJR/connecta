import { createContext, useCallback, useEffect, useState, type ReactNode } from 'react';
import { authService } from '@/services/auth.service';
import { connectSocket, disconnectSocket } from '@/services/socket';
import type { LoginDTO, RegisterDTO, User } from '@/types/auth.types';

interface AuthContextData {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (data: LoginDTO) => Promise<User>;
  register: (data: RegisterDTO) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextData>({} as AuthContextData);

const TOKEN_KEY = '@connecta:token';
const USER_KEY = '@connecta:user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  });
  const [isLoading, setIsLoading] = useState(true);

  const saveSession = (t: string, u: User) => {
    localStorage.setItem(TOKEN_KEY, t);
    localStorage.setItem(USER_KEY, JSON.stringify(u));
    setToken(t);
    setUser(u);
    connectSocket(t);
  };

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
    disconnectSocket();
  }, []);

  const refreshUser = useCallback(async () => {
    const fresh = await authService.me();
    localStorage.setItem(USER_KEY, JSON.stringify(fresh));
    setUser(fresh);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('connecta:unauthorized', onUnauthorized);
    (async () => {
      if (token) {
        try {
          await refreshUser();
          connectSocket(token);
        } catch {
          logout();
        }
      }
      setIsLoading(false);
    })();
    return () => window.removeEventListener('connecta:unauthorized', onUnauthorized);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (data: LoginDTO) => {
    const res = await authService.login(data);
    saveSession(res.token, res.user);
    return res.user;
  };

  const register = async (data: RegisterDTO) => {
    const res = await authService.register(data);
    saveSession(res.token, res.user);
    return res.user;
  };

  return (
    <AuthContext.Provider value={{ user, token, isAuthenticated: !!token && !!user, isLoading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
