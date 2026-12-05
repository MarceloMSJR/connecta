import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MessageCircle, Trash2, Info } from 'lucide-react';
import { api } from '@/services/api';
import { getSocket } from '@/services/socket';
import Loading from '@/components/common/Loading';
import type { NotificationItem } from '@/types/auth.types';

const ICONS: Record<string, JSX.Element> = {
  MATCH: <Heart size={18} className="text-connecta-pink-500" />,
  MESSAGE: <MessageCircle size={18} className="text-connecta-purple-600" />,
};

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[] | null>(null);

  const load = () => api.get('/notifications').then((r) => setItems(r.data.notifications));

  useEffect(() => {
    load();
    const s = getSocket();
    const onNew = () => load();
    s?.on('new_notification', onNew);
    return () => { s?.off('new_notification', onNew); };
  }, []);

  const readAll = async () => { await api.patch('/notifications/read-all'); load(); };
  const remove = async (id: number) => { await api.delete(`/notifications/${id}`); setItems((i) => i?.filter((n) => n.id !== id) ?? null); };

  if (!items) return <Loading />;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Notificações</h1>
        <button className="btn-ghost text-sm" onClick={readAll}>Marcar todas como lidas</button>
      </div>
      {items.length === 0 ? (
        <div className="card text-center text-slate-500">Nada por aqui ainda.</div>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.id} className={`card flex items-center gap-4 p-4 ${!n.is_read ? 'ring-2 ring-connecta-purple-100' : ''}`}>
              <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-50">{ICONS[n.type] ?? <Info size={18} />}</span>
              <div className="flex-1">
                {n.reference_id && (n.type === 'MATCH' || n.type === 'MESSAGE')
                  ? <Link to={`/chat/${n.reference_id}`} className="font-medium hover:text-connecta-purple-700">{n.content}</Link>
                  : <p className="font-medium">{n.content}</p>}
                <p className="text-xs text-slate-400">{new Date(n.created_at).toLocaleString('pt-BR')}</p>
              </div>
              <button onClick={() => remove(n.id)} className="text-slate-300 hover:text-connecta-rose-500" title="Excluir"><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
