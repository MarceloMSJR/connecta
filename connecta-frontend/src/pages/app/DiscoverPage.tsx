import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MapPin, Sparkles, X } from 'lucide-react';
import { api, getErrorMessage } from '@/services/api';
import Loading from '@/components/common/Loading';
import type { DiscoverProfile } from '@/types/auth.types';

const FALLBACK = 'https://images.unsplash.com/photo-1511367461989-f85a21fda167?auto=format&fit=crop&w=800&q=80';

export default function DiscoverPage() {
  const [deck, setDeck] = useState<DiscoverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [match, setMatch] = useState<{ name: string; matchId: number } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/discover');
      setDeck(data.profiles);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const act = async (action: 'LIKE' | 'PASS') => {
    const current = deck[0];
    if (!current) return;
    setDeck((d) => d.slice(1));
    try {
      const { data } = await api.post('/likes', { receiver_id: current.id, action });
      if (data.is_match) setMatch({ name: current.name, matchId: data.match?.id ?? data.match?.match_id });
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (loading) return <Loading label="Buscando pessoas perto de você..." />;
  const p = deck[0];

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-6 flex items-center gap-2 text-2xl font-extrabold"><Sparkles className="text-connecta-pink-500" /> Descobrir</h1>
      {error && <p className="mb-4 rounded-2xl bg-connecta-pink-50 px-4 py-3 text-sm text-connecta-pink-700">{error}</p>}
      {!p ? (
        <div className="card text-center">
          <p className="text-lg font-semibold">Você viu todos os perfis por agora.</p>
          <p className="mt-1 text-slate-500">Volte mais tarde ou recarregue a lista.</p>
          <button className="btn-primary mt-6" onClick={load}>Recarregar</button>
        </div>
      ) : (
        <>
          <article className="overflow-hidden rounded-3xl bg-white shadow-connecta-md">
            <div className="relative aspect-[3/4]">
              <img src={p.primary_photo || FALLBACK} alt={p.name} className="h-full w-full object-cover" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-6 text-white">
                <h2 className="text-3xl font-extrabold">{p.name}, {p.age}</h2>
                <p className="flex items-center gap-1 text-sm text-white/80"><MapPin size={14} /> {p.city} - {p.state}{p.profession ? ` · ${p.profession}` : ''}</p>
              </div>
            </div>
            <div className="space-y-3 p-6">
              {p.bio && <p className="text-slate-600">{p.bio}</p>}
              {p.relationship_goal && <p className="text-sm font-semibold text-connecta-purple-700">🎯 {p.relationship_goal}</p>}
              <div className="flex flex-wrap gap-2">
                {p.interests?.map((i) => <span key={i.id} className="rounded-full bg-connecta-purple-50 px-3 py-1 text-xs font-semibold text-connecta-purple-700">{i.name}</span>)}
              </div>
            </div>
          </article>
          <div className="mt-6 flex justify-center gap-6">
            <button onClick={() => act('PASS')} className="grid h-16 w-16 place-items-center rounded-full bg-white text-slate-400 shadow-connecta-md transition hover:scale-105 hover:text-slate-700" title="Dispensar"><X size={28} /></button>
            <button onClick={() => act('LIKE')} className="grid h-16 w-16 place-items-center rounded-full bg-gradient-connecta text-white shadow-connecta-md transition hover:scale-105" title="Curtir"><Heart size={28} fill="white" /></button>
          </div>
        </>
      )}
      {match && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-connecta-purple-900/70 p-6">
          <div className="card max-w-sm text-center">
            <p className="bg-gradient-connecta bg-clip-text text-4xl font-extrabold text-transparent">É um Match!</p>
            <p className="mt-2 text-slate-600">Você e {match.name} curtiram um ao outro.</p>
            <div className="mt-6 flex justify-center gap-3">
              <button className="btn-ghost" onClick={() => setMatch(null)}>Continuar</button>
              {match.matchId && <Link className="btn-primary" to={`/chat/${match.matchId}`}>Conversar</Link>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
