import { useEffect, useState } from 'react';
import { api, getErrorMessage } from '@/services/api';
import Loading from '@/components/common/Loading';

type Status = 'PENDING' | 'REVIEWED' | 'DISMISSED' | 'RESOLVED';
interface Report {
  id: number; reason: string; description: string | null; status: Status; created_at: string;
  reporter_name: string; reporter_email: string; reported_id: number; reported_name: string;
  reported_email: string; reported_is_active: number; reported_photo: string | null;
}
interface Metrics { total: number; pending_count: number; resolved_count: number; dismissed_count: number; }

const STATUS_LABEL: Record<Status, string> = { PENDING: 'Pendente', REVIEWED: 'Em análise', DISMISSED: 'Arquivada', RESOLVED: 'Resolvida' };

export default function AdminDashboardPage() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [filter, setFilter] = useState<Status | ''>('PENDING');
  const [error, setError] = useState('');

  const load = () =>
    api.get('/admin/reports', { params: filter ? { status: filter } : {} })
      .then((r) => { setReports(r.data.reports); setMetrics(r.data.metrics); })
      .catch((err) => setError(getErrorMessage(err)));

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [filter]);

  const update = async (id: number, status: Status, ban_user = false) => {
    if (ban_user && !confirm('Banir este usuário da plataforma?')) return;
    await api.patch(`/admin/reports/${id}/status`, { status, ban_user });
    load();
  };

  if (!reports) return error ? <p className="text-connecta-rose-600">{error}</p> : <Loading />;

  const cards = [
    ['Total', metrics?.total], ['Pendentes', metrics?.pending_count],
    ['Resolvidas', metrics?.resolved_count], ['Arquivadas', metrics?.dismissed_count],
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Painel de moderação</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map(([label, v]) => (
          <div key={label as string} className="card">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="bg-gradient-connecta bg-clip-text text-3xl font-extrabold text-transparent">{Number(v ?? 0)}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {(['', 'PENDING', 'REVIEWED', 'RESOLVED', 'DISMISSED'] as const).map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${filter === s ? 'bg-gradient-connecta text-white' : 'bg-white text-slate-600 shadow-connecta-sm'}`}>
            {s ? STATUS_LABEL[s] : 'Todas'}
          </button>
        ))}
      </div>
      {reports.length === 0 ? <div className="card text-center text-slate-500">Nenhuma denúncia neste filtro.</div> : (
        <div className="space-y-3">
          {reports.map((r) => (
            <div key={r.id} className="card flex flex-col gap-4 md:flex-row md:items-center">
              <img src={r.reported_photo || ''} alt="" className="h-14 w-14 rounded-full bg-slate-100 object-cover" />
              <div className="flex-1">
                <p className="font-bold">{r.reported_name} <span className="text-sm font-normal text-slate-400">{r.reported_email}</span>
                  {!r.reported_is_active && <span className="ml-2 rounded-full bg-slate-900 px-2 py-0.5 text-xs text-white">Banido</span>}
                </p>
                <p className="text-sm"><span className="font-semibold">{r.reason}</span>{r.description ? ` — ${r.description}` : ''}</p>
                <p className="text-xs text-slate-400">Denunciado por {r.reporter_name} · {new Date(r.created_at).toLocaleString('pt-BR')} · {STATUS_LABEL[r.status]}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => update(r.id, 'REVIEWED')}>Em análise</button>
                <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => update(r.id, 'DISMISSED')}>Arquivar</button>
                <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => update(r.id, 'RESOLVED', true)}>Resolver e banir</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
