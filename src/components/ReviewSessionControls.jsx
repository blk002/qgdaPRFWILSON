import React from 'react';
import { BrainCircuit, Play, Pause, Square, Clock } from 'lucide-react';
import { formatStopwatchHMS } from '../lib/reviewSessionTimer';

export function ReviewSessionStartGate({
  dueCount = 0,
  subjectSummary = [],
  todayTotalSec = 0,
  onStart,
}) {
  return (
    <div
      data-testid="review-start-gate"
      className="my-auto rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/60 p-6 sm:p-7 text-center space-y-5"
    >
      <div className="w-12 h-12 rounded-2xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center mx-auto">
        <BrainCircuit className="w-6 h-6 text-sky-500 dark:text-sky-400" />
      </div>

      <div className="space-y-1.5">
        <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
          Revisão pronta para começar
        </h3>
        <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
          {dueCount === 1
            ? '1 questão agendada para revisar hoje. As questões ficam ocultas até você iniciar o cronômetro.'
            : `${dueCount} questões agendadas para revisar hoje. As questões ficam ocultas até você iniciar o cronômetro.`}
        </p>
      </div>

      {Array.isArray(subjectSummary) && subjectSummary.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-md mx-auto">
          {subjectSummary.map((item) => (
            <span
              key={item.name}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
            >
              <span>{item.name}</span>
              <span className="font-mono text-sky-600 dark:text-sky-400 tabular-nums">
                {item.count}
              </span>
            </span>
          ))}
        </div>
      )}

      {todayTotalSec > 0 && (
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Tempo revisado hoje:</span>
          <strong className="font-mono font-bold tabular-nums">
            {formatStopwatchHMS(todayTotalSec)}
          </strong>
        </div>
      )}

      <div className="pt-1">
        <button
          type="button"
          data-testid="btn-start-review-session"
          onClick={onStart}
          className="w-full sm:w-auto min-w-[220px] h-11 px-6 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
        >
          <Play className="w-4 h-4 fill-current shrink-0" />
          <span>Começar revisão</span>
        </button>
      </div>
    </div>
  );
}

export function ReviewSessionTimerBar({
  status,
  sessionElapsedSec = 0,
  todayTotalSec = 0,
  completedInSession = 0,
  onPause,
  onResume,
  onStop,
}) {
  const isRunning = status === 'running';

  return (
    <div
      data-testid="review-timer-bar"
      className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2.5 flex-wrap min-w-0">
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
            isRunning
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
            }`}
          />
          <span>{isRunning ? 'Cronômetro ativo' : 'Pausado'}</span>
        </span>

        <span className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
          <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0" />
          <span>{formatStopwatchHMS(sessionElapsedSec)}</span>
        </span>

        {completedInSession > 0 && (
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            · Concluídas: <strong className="font-mono text-slate-800 dark:text-slate-200">{completedInSession}</strong>
          </span>
        )}

        {todayTotalSec > sessionElapsedSec && (
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            · Hoje: <strong className="font-mono text-slate-700 dark:text-slate-300">{formatStopwatchHMS(todayTotalSec)}</strong>
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {isRunning ? (
          <button
            type="button"
            onClick={onPause}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5 shrink-0" />
            <span>Pausar</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onResume}
            className="h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-xs font-semibold text-white dark:text-slate-950 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>Retomar</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onStop?.()}
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          title="Encerrar e ocultar questão"
        >
          <Square className="w-3 h-3 fill-current shrink-0" />
          <span>Encerrar</span>
        </button>
      </div>
    </div>
  );
}

export function ReviewSessionPausedOverlay({ sessionElapsedSec = 0, onResume, onStop }) {
  return (
    <div
      data-testid="review-paused-overlay"
      className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] dark:bg-slate-950/75 p-6 sm:p-7 text-center space-y-4"
    >
      <div className="w-11 h-11 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center mx-auto">
        <Pause className="w-5 h-5 text-amber-500" />
      </div>
      <div className="space-y-1">
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Revisão pausada
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Questão oculta para não contar tempo parado ({formatStopwatchHMS(sessionElapsedSec)} decorridos).
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        <button
          type="button"
          onClick={onResume}
          className="h-10 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current shrink-0" />
          <span>Retomar revisão</span>
        </button>
        <button
          type="button"
          onClick={() => onStop?.()}
          className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Square className="w-3 h-3 fill-current shrink-0" />
          <span>Encerrar</span>
        </button>
      </div>
    </div>
  );
}
