import React, { useMemo } from 'react';
import { Crosshair, CalendarClock, Trash2, Trophy, Clock, Zap } from 'lucide-react';
import { CAVEIRA_DIFFICULTY_LEVELS } from '../lib/caveiraDifficulty';
import { usePrefetchBatchStatus } from '../lib/curatedBatchPrefetch';
import { computeAdaptiveReviewQuestionCount } from '../lib/reviewPriorityEngine';

const STEP_BAR_COLORS = {
  emerald: 'bg-emerald-500',
  sky: 'bg-sky-500',
  amber: 'bg-amber-500',
  orange: 'bg-orange-500',
  rose: 'bg-rose-500',
};

const STEP_TEXT_COLORS = {
  emerald: 'text-emerald-600 dark:text-emerald-400',
  sky: 'text-sky-600 dark:text-sky-400',
  amber: 'text-amber-600 dark:text-amber-400',
  orange: 'text-orange-600 dark:text-orange-400',
  rose: 'text-rose-600 dark:text-rose-400',
};

export default function ProgressiveReviewCard({
  review,
  subjectColor = 'bg-sky-500 text-white',
  todayStr = '',
  compact = false,
  onStartMission,
  onAdvanceToToday,
  onDelete,
}) {
  const currentId = Number(review?.currentDifficultyId) || 3;
  const currentLevel =
    CAVEIRA_DIFFICULTY_LEVELS.find((l) => l.id === currentId) || CAVEIRA_DIFFICULTY_LEVELS[1];
  const targetQuestions = computeAdaptiveReviewQuestionCount(
    review?.lastPerformance ?? review?.fixationAccuracy ?? 1,
    { hasSimuladoWeakness: review?.source === 'simulado_weakness' }
  );
  const reviewMissionConfig = useMemo(() => {
    if (!review) return null;
    return {
      subjectName: review.subjectName || '',
      topicName: review.topicName || '',
      title: review.title || review.topicName || '',
      lessonNames: Array.isArray(review.lessonNames) ? review.lessonNames : [],
      baseDifficultyId: currentId,
      difficultyIds: [currentId],
      curatedBeginnerMode: currentId === 2,
    };
  }, [review, currentId]);
  const prefetchStatus = usePrefetchBatchStatus(reviewMissionConfig);

  if (!review) return null;
  const dotClass = String(subjectColor || '').split(' ')[0] || 'bg-sky-500';
  const lastAttempt =
    Array.isArray(review.history) && review.history.length > 0
      ? review.history[review.history.length - 1]
      : null;
  const isFuture = Boolean(todayStr && review.nextDateStr && review.nextDateStr > todayStr);

  const handleStart = () => {
    onStartMission?.({
      type: 'progressive_review',
      reviewId: review.id,
      subjectId: review.subjectId || '',
      subjectName: review.subjectName || '',
      topicName: review.topicName || '',
      title: review.title || review.topicName || 'Revisão de Aula',
      lessonNames: Array.isArray(review.lessonNames) ? review.lessonNames : [],
      subtopics: Array.isArray(review.subtopics) ? review.subtopics : [],
      rawIndexText: review.rawIndexText || '',
      baseDifficultyId: currentId,
      difficultyIds: [currentId],
      targetCount: targetQuestions,
    });
  };

  return (
    <div
      className={`rounded-xl border border-slate-200/85 dark:border-slate-800 ${
        compact
          ? 'bg-slate-50/75 dark:bg-slate-850/55 p-3.5 space-y-3'
          : 'bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3.5'
      }`}
    >
      {/* Linha 1: Identidade + Nível atual */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-500 dark:text-slate-400">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
            <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
              {review.subjectName || 'Disciplina'}
            </span>
            {review.topicName && review.topicName !== review.title && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{review.topicName}</span>
              </>
            )}
          </div>
          <h3 className={`${compact ? 'text-sm' : 'text-base'} font-semibold text-slate-900 dark:text-white leading-snug`}>
            {review.title || review.topicName}
          </h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {review.mastered ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              <Trophy className="w-3.5 h-3.5" />
              <span>Blindado</span>
            </span>
          ) : (
            <span
              className={`text-xs font-semibold whitespace-nowrap ${
                STEP_TEXT_COLORS[currentLevel.tone] || STEP_TEXT_COLORS.sky
              }`}
            >
              {currentLevel.label}
            </span>
          )}
        </div>
      </div>

      {/* Linha 2: Escada de Maestria em barra segmentada limpa (5 níveis oficiais do Caveira) */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-5 gap-1.5" aria-label="Progresso de dificuldade">
          {CAVEIRA_DIFFICULTY_LEVELS.map((lvl) => {
            const isDone = review.mastered || lvl.id < currentId;
            const isCurrent = !review.mastered && lvl.id === currentId;
            return (
              <div key={lvl.id} title={`${lvl.label} (${lvl.rateLabel})`} className="space-y-1">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    isDone
                      ? 'bg-emerald-500'
                      : isCurrent
                        ? STEP_BAR_COLORS[lvl.tone] || 'bg-sky-500'
                        : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
                <span
                  className={`block text-[10px] leading-none truncate ${
                    isCurrent
                      ? `font-semibold ${STEP_TEXT_COLORS[lvl.tone] || STEP_TEXT_COLORS.sky}`
                      : isDone
                        ? 'font-medium text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {lvl.shortLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Linha 3: Metadados limpos + Ações */}
      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-x-2 gap-y-1 flex-wrap tabular-nums">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {targetQuestions} questões inéditas
          </span>
          <span aria-hidden="true">·</span>
          <span>{targetQuestions <= 4 ? '100% para subir' : '≥ 80% para subir (4/5)'}</span>
          {lastAttempt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                Última {lastAttempt.hits}/{lastAttempt.total}
              </span>
            </>
          )}
          {review.nextDateStr && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="w-3 h-3 text-slate-400" />
                {review.nextDateStr.split('-').reverse().slice(0, 2).join('/')}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isFuture && typeof onAdvanceToToday === 'function' && (
            <button
              type="button"
              onClick={() => onAdvanceToToday(review.id)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              title="Adiantar revisão para hoje"
            >
              <CalendarClock className="w-3.5 h-3.5 text-sky-500" />
              <span>Adiantar</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleStart}
            className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>
              Iniciar ({targetQuestions}q · {currentLevel.shortLabel})
            </span>
            {prefetchStatus === 'ready' && (
              <Zap className="w-3 h-3 shrink-0 opacity-90" title="Questões prontas para abertura instantânea" />
            )}
          </button>
          {typeof onDelete === 'function' && (
            <button
              type="button"
              onClick={() => onDelete(review.id)}
              aria-label="Remover revisão de aula"
              title="Remover revisão de aula"
              className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
