import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/services/api';
import Loading from '@/components/common/Loading';
import type { MatchItem } from '@/types/auth.types';

export default function MatchesPage() {
  const [matches, setMatches] = useState<MatchItem[] | null>(null);

  useEffect(() => {
    api.get('/matches').then((r) => setMatches(r.data.matches ?? r.data)).catch(() => setMatches([]));
  }, []);

  if (!matches) return <Loading />;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-6 text-2xl font-extrabold">Suas conexões</h1>
      {matches.length === 0 ? (
        <div className="card text-center text-slate-500">Nenhum match ainda. Continue descobrindo!</div>
      ) : (
        <ul className="space-y-3">
          {matches.map((m) => (
            <li key={m.match_id}>
              <Link to={`/chat/${m.match_id}`} className="card flex items-center gap-4 p-4 transition hover:shadow-connecta-md">
                <img src={m.photo_url || ''} alt={m.partner_name} className="h-14 w-14 rounded-full bg-connecta-purple-100 object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{m.partner_name}, {m.age}</p>
                  <p className="truncate text-sm text-slate-500">{m.last_message || 'Diga olá! 👋'}</p>
                </div>
                {Number(m.unread_count) > 0 && <span className="rounded-full bg-connecta-pink-500 px-2.5 py-0.5 text-xs font-bold text-white">{m.unread_count}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
