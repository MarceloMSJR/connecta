import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Bell, Compass, Heart, LogOut, MessageCircle, Shield, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/services/api';
import { getSocket } from '@/services/socket';

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
    isActive ? 'bg-connecta-purple-50 text-connecta-purple-700' : 'text-slate-600 hover:text-connecta-purple-700'
  }`;

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    api.get('/notifications').then((r) => setUnread(Number(r.data.unread_count) || 0)).catch(() => {});
    const s = getSocket();
    const onNew = () => setUnread((n) => n + 1);
    s?.on('new_notification', onNew);
    return () => { s?.off('new_notification', onNew); };
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link to="/discover" className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-connecta text-white"><Heart size={18} fill="white" /></span>
          <span className="text-xl font-extrabold tracking-tight text-slate-900">CONNECTA</span>
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          <NavLink to="/discover" className={linkCls}><Compass size={16} /> Descobrir</NavLink>
          <NavLink to="/matches" className={linkCls}><MessageCircle size={16} /> Conexões</NavLink>
          <NavLink to="/notifications" className={linkCls} onClick={() => setUnread(0)}>
            <Bell size={16} /> Notificações
            {unread > 0 && <span className="rounded-full bg-connecta-pink-500 px-2 text-xs text-white">{unread}</span>}
          </NavLink>
          <NavLink to="/profile" className={linkCls}><UserIcon size={16} /> Perfil</NavLink>
          {user?.role === 'ADMIN' && <NavLink to="/admin" className={linkCls}><Shield size={16} /> Admin</NavLink>}
        </nav>
        <div className="flex items-center gap-3">
          {user?.primary_photo ? (
            <img src={user.primary_photo} alt={user.name} className="h-9 w-9 rounded-full object-cover ring-2 ring-connecta-pink-100" />
          ) : (
            <span className="grid h-9 w-9 place-items-center rounded-full bg-connecta-purple-100 font-bold text-connecta-purple-700">{user?.name?.[0]}</span>
          )}
          <button onClick={() => { logout(); navigate('/login'); }} className="text-slate-500 hover:text-connecta-pink-600" title="Sair">
            <LogOut size={18} />
          </button>
        </div>
      </div>
      <nav className="flex justify-around border-t border-slate-100 py-2 md:hidden">
        <NavLink to="/discover" className={linkCls}><Compass size={18} /></NavLink>
        <NavLink to="/matches" className={linkCls}><MessageCircle size={18} /></NavLink>
        <NavLink to="/notifications" className={linkCls}><Bell size={18} /></NavLink>
        <NavLink to="/profile" className={linkCls}><UserIcon size={18} /></NavLink>
        {user?.role === 'ADMIN' && <NavLink to="/admin" className={linkCls}><Shield size={18} /></NavLink>}
      </nav>
    </header>
  );
}
