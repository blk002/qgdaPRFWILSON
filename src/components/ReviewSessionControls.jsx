import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { BrainCircuit, Play, Pause, Square, Clock, Maximize2, Minimize2, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatStopwatchHMS } from '../lib/reviewSessionTimer';

export function ReviewSessionStartGate({
  dueCount = 0,
  progressiveCount = 0,
  fsrsCount = 0,
  deferredProgressiveCount = 0,
  maxDailyProgressive = 3,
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
          {progressiveCount > 0 && fsrsCount > 0
            ? `${dueCount} questões na fila (${progressiveCount} ${progressiveCount === 1 ? 'revisão' : 'revisões'} de aula + ${fsrsCount} FSRS). As questões ficam ocultas até você iniciar o cronômetro.`
            : progressiveCount > 0
              ? `${dueCount} questões de ${progressiveCount} ${progressiveCount === 1 ? 'revisão' : 'revisões'} de aula agendada(s). As questões ficam ocultas até você iniciar o cronômetro.`
              : dueCount === 1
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

      {deferredProgressiveCount > 0 && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          +{deferredProgressiveCount}{' '}
          {deferredProgressiveCount === 1
            ? 'revisão de aula distribuída para os próximos dias'
            : 'revisões de aula distribuídas para os próximos dias'}{' '}
          (limite diário de {maxDailyProgressive} blocos).
        </p>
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
  isFullscreen = false,
  onToggleFullscreen = null,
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

        {typeof onToggleFullscreen === 'function' && (
          <button
            type="button"
            data-testid="btn-toggle-review-fullscreen"
            onClick={onToggleFullscreen}
            className="h-8 px-2.5 rounded-lg border border-sky-500/30 bg-sky-500/[0.08] hover:bg-sky-500/15 text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            title={isFullscreen ? 'Sair do Modo Prova (Esc)' : 'Expandir para Modo Prova (tela cheia)'}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Sair tela cheia</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                <span>Modo Prova</span>
              </>
            )}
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

export function ReviewExamFullscreenModal({
  isOpen,
  onCloseFullscreen,
  currentIndex = 0,
  totalCount = 0,
  onPrev = null,
  onNext = null,
  timerBarProps = {},
  children,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        // Se houver lightbox de imagem aberta, deixa ela tratar o Escape primeiro
        if (document.querySelector('[aria-label="Fechar imagem ampliada"]')) return;
        e.preventDefault();
        onCloseFullscreen?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onCloseFullscreen]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="review-exam-fullscreen"
      role="dialog"
      aria-modal="true"
      aria-label="Modo Prova — Revisão FSRS"
      className="fixed inset-0 z-[135] bg-slate-50 dark:bg-slate-950 flex flex-col overflow-hidden font-sans"
    >
      <header className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm shrink-0">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              <BrainCircuit className="w-4 h-4 shrink-0" />
              <span>Modo Prova · Revisão FSRS</span>
            </span>
            {totalCount > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentIndex <= 0}
                  onClick={onPrev}
                  aria-label="Questão anterior"
                  className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono font-semibold tabular-nums px-1.5 text-slate-700 dark:text-slate-200">
                  {currentIndex + 1}/{totalCount}
                </span>
                <button
                  type="button"
                  disabled={currentIndex >= totalCount - 1}
                  onClick={onNext}
                  aria-label="Próxima questão"
                  className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onCloseFullscreen}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Sair (Esc)</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-5 sm:py-6 space-y-4">
          <ReviewSessionTimerBar
            {...timerBarProps}
            isFullscreen={true}
            onToggleFullscreen={onCloseFullscreen}
          />
          {children}
        </div>
      </div>
    </div>,
    document.body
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
