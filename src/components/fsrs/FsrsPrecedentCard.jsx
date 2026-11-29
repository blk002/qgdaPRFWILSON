import React, { useState } from 'react';
import { Link2, CheckCircle2, ChevronDown, ChevronUp, Lightbulb } from 'lucide-react';

// #17 — "Detetive de Precedentes" (100% Local, Sem IA · design plano)
export default function FsrsPrecedentCard({ precedents = [], currentHit = false }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [isOpen, setIsOpen] = useState(!currentHit);

  if (!Array.isArray(precedents) || precedents.length === 0) return null;

  const safeIdx = selectedIdx < precedents.length ? selectedIdx : 0;
  const active = precedents[safeIdx];

  return (
    <div data-testid="fsrs-precedent-card" className="py-3 text-xs space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex items-center gap-1.5 text-left font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer min-w-0 flex-1"
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            Precedente acertado na{' '}
            <strong className="font-mono text-emerald-600 dark:text-emerald-300">{active.id}</strong>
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
                className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold transition-colors cursor-pointer ${
                  idx === safeIdx
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-white'
                }`}
              >
                {p.id}
              </button>
            ))}
          </div>
        )}
      </div>

      {isOpen && (
        <div className="border-l-2 border-indigo-400/60 pl-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="w-3 h-3" />
              {active.matchReason}
            </span>
            <span className="font-mono">
              {active.banca ? `${active.banca} ` : ''}
              {active.ano ? `(${active.ano}) ` : ''}· Gab {active.correctChoice}
            </span>
          </div>

          <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
            {active.content.length > 260
              ? `${active.content.slice(0, 260)}...`
              : active.content}
          </p>

          {active.userNote ? (
            <p className="text-[11px] text-amber-700 dark:text-amber-200 flex items-start gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Bizu na {active.id}:</strong> {active.userNote}
              </span>
            </p>
          ) : active.teacherComment ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 italic line-clamp-2">
              Comentário lá: {active.teacherComment}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
