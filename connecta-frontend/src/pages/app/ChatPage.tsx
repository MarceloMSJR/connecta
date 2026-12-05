import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Flag, Send, ShieldOff } from 'lucide-react';
import { api, getErrorMessage } from '@/services/api';
import { getSocket } from '@/services/socket';
import { useAuth } from '@/hooks/useAuth';
import Loading from '@/components/common/Loading';
import type { ChatMessage } from '@/types/auth.types';

interface Partner { id: number; name: string; photo_url?: string | null; }

export default function ChatPage() {
  const { matchId } = useParams();
  const id = Number(matchId);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [partner, setPartner] = useState<Partner | null>(null);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimeout = useRef<number>();

  useEffect(() => {
    api.get(`/matches/${id}/messages`)
      .then((r) => { setMessages(r.data.messages); setPartner(r.data.partner); })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));

    const s = getSocket();
    if (!s) return;
    s.emit('join_match', id);
    s.emit('mark_as_read', { matchId: id });
    const onMsg = (m: ChatMessage) => {
      if (Number(m.match_id) !== id) return;
      setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]));
      if (m.sender_id !== user?.id) s.emit('mark_as_read', { matchId: id });
    };
    const onTyping = (d: { user_id?: number; is_typing?: boolean }) => setTyping(d.user_id !== user?.id && !!d.is_typing);
    s.on('new_message', onMsg);
    s.on('user_typing', onTyping);
    return () => {
      s.emit('leave_match', id);
      s.off('new_message', onMsg);
      s.off('user_typing', onTyping);
    };
  }, [id, user?.id]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, typing]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    setText('');
    const s = getSocket();
    if (s?.connected) {
      s.emit('send_message', { matchId: id, message: msg }, (res: { error?: string }) => res?.error && setError(res.error));
      s.emit('stop_typing', { matchId: id });
    } else {
      try {
        const { data } = await api.post(`/matches/${id}/messages`, { message: msg });
        setMessages((prev) => [...prev, data.data]);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    }
  };

  const onType = (v: string) => {
    setText(v);
    const s = getSocket();
    s?.emit('typing', { matchId: id });
    window.clearTimeout(typingTimeout.current);
    typingTimeout.current = window.setTimeout(() => s?.emit('stop_typing', { matchId: id }), 1500);
  };

  const block = async () => {
    if (!partner || !confirm(`Bloquear ${partner.name}? A conversa será encerrada.`)) return;
    await api.post('/blocks', { blocked_id: partner.id });
    navigate('/matches');
  };

  const report = async () => {
    if (!partner) return;
    const reason = prompt('Motivo da denúncia:');
    if (!reason || reason.trim().length < 3) return;
    await api.post('/reports', { reported_user_id: partner.id, reason, block_user: true });
    alert('Denúncia enviada. Obrigado por ajudar a manter o CONNECTA seguro.');
    navigate('/matches');
  };

  if (loading) return <Loading />;

  return (
    <div className="mx-auto flex h-[calc(100vh-9rem)] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-connecta-md">
      <header className="flex items-center gap-3 border-b border-slate-100 p-4">
        <Link to="/matches" className="text-slate-500"><ArrowLeft size={20} /></Link>
        {partner?.photo_url && <img src={partner.photo_url} alt="" className="h-10 w-10 rounded-full object-cover" />}
        <div className="flex-1">
          <p className="font-bold">{partner?.name}</p>
          {typing && <p className="text-xs text-connecta-pink-600">digitando...</p>}
        </div>
        <button onClick={block} title="Bloquear" className="text-slate-400 hover:text-slate-700"><ShieldOff size={18} /></button>
        <button onClick={report} title="Denunciar" className="text-slate-400 hover:text-connecta-rose-600"><Flag size={18} /></button>
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50 p-4">
        {messages.map((m) => {
          const mine = m.sender_id === user?.id;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] rounded-3xl px-4 py-2.5 text-sm ${mine ? 'rounded-br-md bg-gradient-connecta text-white' : 'rounded-bl-md bg-white text-slate-800 shadow-connecta-sm'}`}>
                {m.message}
                <p className={`mt-1 text-[10px] ${mine ? 'text-white/70' : 'text-slate-400'}`}>
                  {new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
      {error && <p className="bg-connecta-pink-50 px-4 py-2 text-sm text-connecta-pink-700">{error}</p>}
      <form onSubmit={send} className="flex gap-2 border-t border-slate-100 p-3">
        <input className="input" placeholder="Escreva uma mensagem..." value={text} onChange={(e) => onType(e.target.value)} />
        <button className="btn-primary px-4" aria-label="Enviar"><Send size={18} /></button>
      </form>
    </div>
  );
}
