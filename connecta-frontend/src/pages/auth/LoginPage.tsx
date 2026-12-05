import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getErrorMessage } from '@/services/api';
import AuthShell from './AuthShell';

const TEST_ACCOUNTS = [
  { label: 'Lucas (usuário)', email: 'lucas@exemplo.com' },
  { label: 'Juliana (usuária)', email: 'juliana@exemplo.com' },
  { label: 'Admin', email: 'admin@connecta.com' },
];

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) return <Navigate to="/discover" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login({ email, password });
      navigate(user.role === 'ADMIN' ? '/admin' : '/discover');
    } catch (err) {
      setError(getErrorMessage(err, 'Não foi possível entrar.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Bem-vindo de volta" subtitle="Entre para continuar suas conexões.">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">E-mail</label>
          <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="password">Senha</label>
          <div className="relative">
            <input id="password" type={show ? 'text' : 'password'} className="input pr-12" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400">
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
        {error && <p className="rounded-2xl bg-connecta-pink-50 px-4 py-3 text-sm text-connecta-pink-700">{error}</p>}
        <button className="btn-primary w-full" disabled={loading}>{loading ? 'Entrando...' : 'Entrar'}</button>
      </form>
      <div className="mt-6 rounded-2xl border border-dashed border-connecta-purple-100 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Contas de teste (senha: connecta123)</p>
        <div className="flex flex-wrap gap-2">
          {TEST_ACCOUNTS.map((a) => (
            <button key={a.email} type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => { setEmail(a.email); setPassword('connecta123'); }}>
              {a.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-6 text-center text-sm text-slate-500">
        Ainda não tem conta? <Link to="/register" className="font-semibold text-connecta-purple-700">Cadastre-se</Link>
      </p>
    </AuthShell>
  );
}
