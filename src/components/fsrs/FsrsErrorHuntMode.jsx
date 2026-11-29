import React from 'react';
import { Crosshair, CheckCircle2, AlertTriangle, Info } from 'lucide-react';

// #8 — Modo "Caça ao Erro" (Clique no Trecho Falso · visual leve)
export default function FsrsErrorHuntMode({
  clauses = [],
  selectedClauseIndex = null,
  onSelectClause,
  hasSubmitted = false,
  evaluation = null,
}) {
  if (!Array.isArray(clauses) || clauses.length === 0) return null;

  return (
    <div data-testid="fsrs-error-hunt-mode" className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500 dark:text-amber-400 flex items-center gap-1.5">
          <Crosshair className="w-3.5 h-3.5" />
          {hasSubmitted
            ? 'Resultado da Caça ao Erro'
            : 'Clique no trecho em que a banca mentiu:'}
        </span>
        {!hasSubmitted && selectedClauseIndex !== null && (
          <span className="text-[11px] font-semibold text-purple-400">
            Trecho #{selectedClauseIndex + 1} selecionado
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {clauses.map((clause) => {
          const isPicked = Number(selectedClauseIndex) === clause.index;
          const isTarget = Boolean(
            hasSubmitted && evaluation && !evaluation.isCorrectItem && evaluation.targetIndex === clause.index
          );

          let styleClass =
            'bg-white/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 hover:border-amber-400/60';

          if (!hasSubmitted && isPicked) {
            styleClass =
              'bg-amber-500/15 border-amber-400 text-amber-900 dark:text-amber-100';
          } else if (hasSubmitted && evaluation) {
            if (evaluation.isCorrectItem) {
              styleClass = isPicked
                ? 'bg-sky-500/15 border-sky-400/60 text-sky-900 dark:text-sky-100'
                : 'bg-transparent border-slate-200/70 dark:border-slate-800 text-slate-400 opacity-75';
            } else if (isTarget && isPicked) {
              styleClass =
                'bg-emerald-500/15 border-emerald-400 text-emerald-900 dark:text-emerald-100';
            } else if (isTarget) {
              styleClass =
                'bg-red-500/15 border-red-400 text-red-900 dark:text-red-100';
            } else if (isPicked) {
              styleClass =
                'bg-amber-500/15 border-amber-500/50 text-amber-900 dark:text-amber-100';
            } else {
              styleClass =
                'bg-transparent border-slate-200/70 dark:border-slate-800 text-slate-400 opacity-75';
            }
          }

          return (
            <button
              key={clause.index}
              type="button"
              disabled={hasSubmitted}
              data-testid={`error-hunt-clause-${clause.index}`}
              onClick={() => onSelectClause?.(clause.index)}
              className={`text-left px-3 py-2 rounded-xl border text-xs sm:text-sm leading-relaxed transition-colors ${
                hasSubmitted ? 'cursor-default' : 'cursor-pointer'
              } ${styleClass}`}
            >
              <span className="font-mono text-[10px] font-bold opacity-60 mr-1.5">
                [{clause.index + 1}]
              </span>
              <span>{clause.text}</span>
            </button>
          );
        })}
      </div>

      {hasSubmitted && evaluation && (
        <div
          data-testid="error-hunt-feedback"
          className={`border-l-2 pl-3 py-0.5 text-xs leading-relaxed ${
            evaluation.isCorrectItem
              ? 'border-sky-400 text-sky-700 dark:text-sky-200'
              : evaluation.hit
                ? 'border-emerald-400 text-emerald-700 dark:text-emerald-200'
                : 'border-amber-400 text-amber-700 dark:text-amber-200'
          }`}
        >
          {evaluation.isCorrectItem ? (
            <p className="font-semibold flex items-center gap-1.5">
              <Info className="w-4 h-4 shrink-0" />
              <span>O item era CERTO — não havia trecho falso neste enunciado.</span>
            </p>
          ) : evaluation.hit ? (
            <div className="space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>Na mosca! Você apontou o trecho exato onde a banca mentiu.</span>
              </p>
              {evaluation.correctedSentence && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  <strong>Frase corrigida:</strong> {evaluation.correctedSentence}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  Quase! Você marcou o trecho [{evaluation.clickedIndex + 1}], mas o erro estava no trecho [{evaluation.targetIndex + 1}].
                </span>
              </p>
              {evaluation.correctedSentence && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  <strong>Frase corrigida:</strong> {evaluation.correctedSentence}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
