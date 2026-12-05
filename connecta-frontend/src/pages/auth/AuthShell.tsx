import type { ReactNode } from 'react';
import { Heart } from 'lucide-react';

export default function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-gradient-connecta p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2 text-2xl font-extrabold"><Heart fill="white" /> CONNECTA</div>
        <div>
          <h2 className="text-5xl font-extrabold leading-tight">Conexões reais começam com interesses em comum.</h2>
          <p className="mt-4 max-w-md text-lg text-white/80">Descubra pessoas, crie matches e converse em tempo real com segurança.</p>
        </div>
        <p className="text-sm text-white/60">Projeto acadêmico — Análise e Desenvolvimento de Sistemas</p>
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10" />
      </aside>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <h1 className="text-3xl font-extrabold text-slate-900">{title}</h1>
          <p className="mb-8 mt-2 text-slate-500">{subtitle}</p>
          {children}
        </div>
      </section>
    </div>
  );
}
