# CONNECTA — Configuração do Front-end (React + Vite + Tailwind + Auth)

Documentação técnica da inicialização do front-end do projeto **CONNECTA**, trabalho de graduação acadêmica em Análise e Desenvolvimento de Sistemas (ADS).

---

## 1. Visão Geral da Arquitetura Front-end

O front-end do CONNECTA foi desenvolvido em **React 18** com **TypeScript** e **Vite**, adotando o **Tailwind CSS** para estilização com a paleta oficial da identidade visual (roxo, rosa e branco) e a **Context API** para gerenciamento centralizado do estado de autenticação e sessão.

```
connecta-frontend/
├── public/
│   └── favicon.svg                  # Ícone vetorial oficial CONNECTA
├── src/
│   ├── assets/                      # Recursos estáticos
│   ├── components/
│   │   └── common/
│   │       ├── Loading.tsx          # Componente de carregamento com anel pulsante
│   │       └── Navbar.tsx           # Barra superior com logo, rotas, avatar e logout
│   ├── contexts/
│   │   └── AuthContext.tsx          # Provedor global de autenticação (JWT)
│   ├── hooks/
│   │   └── useAuth.ts               # Hook de consumo simplificado do contexto
│   ├── pages/
│   │   ├── auth/
│   │   │   ├── LoginPage.tsx        # Login com toggle de senha e atalhos de teste
│   │   │   └── RegisterPage.tsx     # Cadastro com validação de maioridade (18+)
│   │   ├── app/
│   │   │   └── DiscoverPage.tsx     # Painel inicial de Descoberta (Swipe)
│   │   └── admin/
│   │       └── AdminDashboardPage.tsx # Painel administrativo (Role: ADMIN)
│   ├── routes/
│   │   └── ProtectedRoute.tsx       # Guarda de rota (Auth e Role Check)
│   ├── services/
│   │   ├── api.ts                   # Cliente Axios com interceptores de JWT e 401
│   │   └── auth.service.ts          # Chamadas REST de autenticação (/login, /register, /me)
│   ├── types/
│   │   └── auth.types.ts            # Interfaces TypeScript de usuário, perfil e DTOs
│   ├── App.tsx                      # Roteamento central com React Router v6
│   ├── index.css                    # Diretivas Tailwind e classes utilitárias
│   ├── main.tsx                     # Ponto de entrada da aplicação
│   └── vite-env.d.ts                # Tipagens das variáveis de ambiente Vite
├── .env.example                     # Exemplo de configuração de variáveis
├── index.html                       # HTML base com fonte Plus Jakarta Sans
├── package.json                     # Dependências do projeto
├── postcss.config.js                # Processador PostCSS para Tailwind
├── tailwind.config.js               # Configuração da paleta CONNECTA
├── tsconfig.json                    # Configuração do compilador TypeScript
└── vite.config.ts                   # Configuração Vite com alias `@/` e proxy
```

---

## 2. Identidade Visual e Tema Tailwind

Conforme o requisito de identidade visual do CONNECTA:
- **Cores Principais:** Roxo (`#7C3AED`), Rosa/Pink (`#EC4899`) e Branco (`#FFFFFF`).
- **Fundo Predominantemente Claro:** Tons de ardósia suave (`#F8FAFC`).
- **Gradiente Assinatura:** `linear-gradient(135deg, #7C3AED 0%, #EC4899 100%)`.
- **Bordas Arredondadas:** `rounded-2xl`, `rounded-3xl` e `rounded-full`.
- **Sombras Suaves:** `shadow-connecta-sm`, `shadow-connecta-md` e brilho suave.

### `tailwind.config.js`
```javascript
/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        connecta: {
          purple: {
            50: '#F5F3FF',
            100: '#EDE9FE',
            500: '#8B5CF6',
            600: '#7C3AED',
            700: '#6D28D9',
            900: '#4C1D95',
          },
          pink: {
            50: '#FDF2F8',
            100: '#FCE7F3',
            500: '#EC4899',
            600: '#DB2777',
            700: '#BE185D',
          },
          rose: {
            500: '#F43F5E',
            600: '#E11D48',
          },
        },
      },
      backgroundImage: {
        'gradient-connecta': 'linear-gradient(135deg, #7C3AED 0%, #EC4899 100%)',
        'gradient-connecta-hover': 'linear-gradient(135deg, #6D28D9 0%, #DB2777 100%)',
      },
      boxShadow: {
        'connecta-sm': '0 2px 8px -1px rgba(124, 58, 237, 0.08), 0 1px 4px -1px rgba(236, 72, 153, 0.06)',
        'connecta-md': '0 8px 24px -4px rgba(124, 58, 237, 0.12), 0 4px 12px -2px rgba(236, 72, 153, 0.08)',
      },
    },
  },
  plugins: [],
};
```

---

## 3. Camada de Comunicação com a API (`api.ts`)

O cliente HTTP Axios gerencia tokens de autenticação sem expor senhas:
- **Injeção de Bearer Token:** Interceptor de requisição lê `@connecta:token` do `localStorage` e anexa ao cabeçalho `Authorization: Bearer <token>`.
- **Tratamento de Sessão Expirada (401):** Interceptor de resposta detecta token inválido ou expirado, limpa o armazenamento local e dispara evento para deslogar o usuário em segurança.

```typescript
// src/services/api.ts
import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('@connecta:token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const isAuthRoute = error.config?.url?.includes('/auth/login') || error.config?.url?.includes('/auth/register');
      if (!isAuthRoute) {
        localStorage.removeItem('@connecta:token');
        localStorage.removeItem('@connecta:user');
        window.dispatchEvent(new Event('connecta:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);
```

---

## 4. Contexto de Autenticação (`AuthContext.tsx`)

Gerencia o ciclo de vida completo do usuário na aplicação:
- `user`: Dados do usuário logado (nome, e-mail, foto principal, bio, cidade, etc.).
- `token`: Token JWT da sessão.
- `isAuthenticated`: Booleano calculado.
- `isLoading`: Estado de verificação inicial (validação da sessão via `GET /api/auth/me`).
- `login()`: Executa autenticação contra o backend.
- `register()`: Executa cadastro e salva sessão.
- `logout()`: Encerra a sessão localmente.
- `refreshUser()`: Sincroniza dados atualizados do banco via `/me`.

---

## 5. Proteção de Rotas (`ProtectedRoute.tsx`)

Impede que visitantes não autenticados acessem áreas privadas da aplicação e assegura que apenas usuários com `role: 'ADMIN'` acessem o painel administrativo:

```tsx
export const ProtectedRoute: React.FC<{ children: React.ReactNode; adminOnly?: boolean }> = ({ 
  children, 
  adminOnly = false 
}) => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <Loading text="Validando sua sessão..." />;
  if (!isAuthenticated || !user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (adminOnly && user.role !== 'ADMIN') return <Navigate to="/app" replace />;

  return <>{children}</>;
};
```

---

## 6. Telas de Autenticação

### 6.1. Tela de Login (`LoginPage.tsx`)
- Campos de E-mail e Senha com alternância de visualização (ícones de olho aberto/fechado).
- Botão estilizado com gradiente CONNECTA e estados de loading.
- **Botões de Acesso Rápido para Avaliação:**
  - **Ana Silva:** `ana.silva@email.com` / `connecta123`
  - **Carlos Eduardo:** `carlos.eduardo@email.com` / `connecta123`
  - **Administrador:** `admin@connecta.com` / `connecta123`

### 6.2. Tela de Cadastro (`RegisterPage.tsx`)
- Validação automática de maioridade (mínimo de 18 anos completos).
- Campos: Nome, E-mail, Data de Nascimento, Gênero (Mulher, Homem, Outro), Interesse (Homens, Mulheres, Todos), Senha e Confirmação de Senha.
- Feedback de erros detalhado e transição para o app após sucesso.

---

## 7. Como Executar o Front-end

1. Acesse o diretório do front-end:
   ```bash
   cd connecta-frontend
   ```

2. Instale as dependências:
   ```bash
   npm install
   ```

3. Crie o arquivo `.env` a partir do modelo:
   ```bash
   cp .env.example .env
   ```

4. Execute o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
   A aplicação estará disponível em `http://localhost:3000`.

5. Para validar a integridade dos tipos e compilar:
   ```bash
   npm run typecheck
   npm run build
   ```
