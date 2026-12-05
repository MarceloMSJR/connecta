export default function Loading({ label = 'Carregando...' }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4">
      <div className="h-14 w-14 animate-pulse rounded-full bg-gradient-connecta p-1">
        <div className="h-full w-full animate-spin rounded-full border-4 border-white/40 border-t-white" />
      </div>
      <p className="text-sm font-medium text-slate-500">{label}</p>
    </div>
  );
}
