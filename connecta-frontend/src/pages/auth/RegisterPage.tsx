import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getErrorMessage } from '@/services/api';
import AuthShell from './AuthShell';

function isAdult(date: string) {
  const d = new Date(date);
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 18);
  return d <= limit;
}

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '', email: '', password: '', confirmPassword: '', birth_date: '',
    gender: 'Masculino', interested_in: 'Feminino', accept_terms: false,
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isAdult(form.birth_date)) return setError('É necessário ter no mínimo 18 anos para se cadastrar.');
    if (form.password !== form.confirmPassword) return setError('As senhas não conferem.');
    if (!form.accept_terms) return setError('Você deve aceitar os termos de uso.');
    setLoading(true);
    try {
      await register(form);
      navigate('/profile');
    } catch (err) {
      setError(getErrorMessage(err, 'Não foi possível concluir o cadastro.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Crie sua conta" subtitle="Leva menos de um minuto.">
      <form onSubmit={submit} className="space-y-4">
        <div><label className="label">Nome</label><input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} required /></div>
        <div><label className="label">E-mail</label><input type="email" className="input" value={form.email} onChange={(e) => set('email', e.target.value)} required /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Senha</label><input type="password" minLength={6} className="input" value={form.password} onChange={(e) => set('password', e.target.value)} required /></div>
          <div><label className="label">Confirmar</label><input type="password" minLength={6} className="input" value={form.confirmPassword} onChange={(e) => set('confirmPassword', e.target.value)} required /></div>
        </div>
        <div><label className="label">Data de nascimento</label><input type="date" className="input" value={form.birth_date} onChange={(e) => set('birth_date', e.target.value)} required /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Gênero</label>
            <select className="input" value={form.gender} onChange={(e) => set('gender', e.target.value)}>
              <option>Masculino</option><option>Feminino</option><option>Outro</option>
            </select>
          </div>
          <div><label className="label">Tenho interesse em</label>
            <select className="input" value={form.interested_in} onChange={(e) => set('interested_in', e.target.value)}>
              <option>Feminino</option><option>Masculino</option><option>Todos</option>
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={form.accept_terms} onChange={(e) => set('accept_terms', e.target.checked)} className="accent-connecta-purple-600" />
          Aceito os termos de uso e a política de privacidade
        </label>
        {error && <p className="rounded-2xl bg-connecta-pink-50 px-4 py-3 text-sm text-connecta-pink-700">{error}</p>}
        <button className="btn-primary w-full" disabled={loading}>{loading ? 'Criando...' : 'Criar conta'}</button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Já tem conta? <Link to="/login" className="font-semibold text-connecta-purple-700">Entrar</Link>
      </p>
    </AuthShell>
  );
}
