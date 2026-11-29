import React, { useState } from 'react';
import { Link2, CheckCircle2, ChevronDown, ChevronUp, Lightbulb } from 'lucide-react';

// #17 — "Detetive de Precedentes" (100% Local, Sem IA)
// Mostra outra questão do mesmo artigo/lei/subtópico que o usuário JÁ ACERTOU.
export default function FsrsPrecedentCard({ precedents = [], currentHit = false }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [isOpen, setIsOpen] = useState(!currentHit);

  if (!Array.isArray(precedents) || precedents.length === 0) return null;

  const safeIdx = selectedIdx < precedents.length ? selectedIdx : 0;
  const active = precedents[safeIdx];

  return (
    <div
      data-testid="fsrs-precedent-card"
      className="mt-3 rounded-xl border border-indigo-500/35 bg-indigo-500/10 text-xs overflow-hidden"
    >
      <div className="px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex items-center gap-2 text-left font-bold text-indigo-200 hover:text-white cursor-pointer min-w-0 flex-1"
        >
          <Link2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span className="truncate">
            Detetive de Precedentes · Você já acertou esta regra na{' '}
            <strong className="font-mono text-emerald-300">{active.id}</strong>
          </span>
          {isOpen ? (
            <ChevronUp className="w-3.5 h-3.5 shrink-0 opacity-75" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" />
          )}
        </button>

        {precedents.length > 1 && (
          <div className="flex items-center gap-1 shrink-0">
            {precedents.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedIdx(idx);
                  setIsOpen(true);
                }}
                className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold border transition-colors cursor-pointer ${
                  idx === safeIdx
                    ? 'bg-indigo-500 text-white border-indigo-400'
                    : 'bg-black/25 text-indigo-200 border-indigo-500/30 hover:border-indigo-400'
                }`}
              >
                {p.id}
              </button>
            ))}
          </div>
        )}
      </div>

      {isOpen && (
        <div className="px-3 pb-3 pt-1 border-t border-indigo-500/20 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-indigo-200/90">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
              <CheckCircle2 className="w-3 h-3" />
              {active.matchReason}
            </span>
            <span className="font-mono opacity-80">
              {active.banca ? `${active.banca} ` : ''}
              {active.ano ? `(${active.ano}) ` : ''}· Gab {active.correctChoice}
            </span>
          </div>

          <p className="text-[11px] text-slate-200 leading-relaxed bg-black/25 rounded-lg p-2.5 border border-white/5">
            {active.content.length > 260
              ? `${active.content.slice(0, 260)}...`
              : active.content}
          </p>

          {active.userNote ? (
            <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-100 flex items-start gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
              <span>
                <strong>Seu bizu na {active.id}:</strong> {active.userNote}
              </span>
            </div>
          ) : active.teacherComment ? (
            <p className="text-[11px] text-indigo-100/80 italic line-clamp-2">
              Comentário lá: {active.teacherComment}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
