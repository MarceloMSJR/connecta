import { useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import type { Interest } from '@/types/auth.types';

const GOALS = ['Relacionamento sério', 'Amizade e novas conexões', 'Algo casual', 'Ainda descobrindo'];

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [catalog, setCatalog] = useState<Interest[]>([]);
  const [form, setForm] = useState({
    name: user?.name ?? '', bio: user?.bio ?? '', profession: user?.profession ?? '',
    city: user?.city ?? '', state: user?.state ?? '', relationship_goal: user?.relationship_goal ?? 'Ainda descobrindo',
  });
  const [selected, setSelected] = useState<number[]>(user?.interests?.map((i) => i.id) ?? []);
  const [photoUrl, setPhotoUrl] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/interests').then((r) => setCatalog(r.data.interests ?? r.data));
  }, []);

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/profiles/me', { ...form, interest_ids: selected });
      await refreshUser();
      setMsg('Perfil atualizado!');
    } catch (err) {
      setMsg(getErrorMessage(err));
    }
  };

  const addPhoto = async () => {
    if (!photoUrl) return;
    try {
      await api.post('/photos', { photo_url: photoUrl, is_primary: !user?.photos?.length });
      setPhotoUrl('');
      await refreshUser();
    } catch (err) {
      setMsg(getErrorMessage(err));
    }
  };

  const removePhoto = async (id: number) => { await api.delete(`/photos/${id}`); await refreshUser(); };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <form onSubmit={save} className="card space-y-4">
        <h1 className="text-2xl font-extrabold">Meu perfil</h1>
        <div><label className="label">Nome</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div><label className="label">Bio</label><textarea maxLength={500} rows={4} className="input" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></div>
        <div><label className="label">Profissão</label><input className="input" value={form.profession} onChange={(e) => setForm({ ...form, profession: e.target.value })} /></div>
        <div className="grid grid-cols-[1fr_100px] gap-3">
          <div><label className="label">Cidade</label><input className="input" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
          <div><label className="label">UF</label><input className="input uppercase" maxLength={2} required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })} /></div>
        </div>
        <div><label className="label">Objetivo</label>
          <select className="input" value={form.relationship_goal} onChange={(e) => setForm({ ...form, relationship_goal: e.target.value })}>
            {GOALS.map((g) => <option key={g}>{g}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Interesses</label>
          <div className="flex flex-wrap gap-2">
            {catalog.map((i) => (
              <button type="button" key={i.id} onClick={() => toggle(i.id)}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${selected.includes(i.id) ? 'bg-gradient-connecta text-white' : 'bg-slate-100 text-slate-600'}`}>
                {i.name}
              </button>
            ))}
          </div>
        </div>
        {msg && <p className="text-sm font-medium text-connecta-purple-700">{msg}</p>}
        <button className="btn-primary">Salvar alterações</button>
      </form>
      <aside className="card space-y-4">
        <h2 className="font-bold">Fotos</h2>
        <div className="grid grid-cols-2 gap-2">
          {user?.photos?.map((p) => (
            <div key={p.id} className="relative">
              <img src={p.photo_url} alt="" className="aspect-square w-full rounded-2xl object-cover" />
              {!!p.is_primary && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 text-[10px] font-bold text-connecta-purple-700">Principal</span>}
              <button onClick={() => removePhoto(p.id)} className="absolute right-2 top-2 rounded-full bg-white/90 p-1 text-connecta-rose-600"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <input className="input" placeholder="URL da foto (https://...)" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} />
        <button type="button" className="btn-ghost w-full" onClick={addPhoto}>Adicionar foto</button>
      </aside>
    </div>
  );
}
