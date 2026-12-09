import React, { useMemo, useState } from 'react';
import { Zap, CalendarDays, ChevronLeft, ChevronRight, Target } from 'lucide-react';
import ProgressiveReviewCard from '../ProgressiveReviewCard';

const MESES_NOMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function RevisoesAgendaTab({
  next7DaysForecast = [],
  maxForecastCount = 5,
  totalNext7Days = 0,
  advanceFutureReviews,
  reviewCalendarDate,
  setReviewCalendarDate,
  reviews = [],
  progressiveReviews = [],
  subjects = {},
  todayStr = '',
  getLocalDateStr,
  getReviewSubjectMeta,
  startPracticeMission,
  advanceProgressiveReviewToToday,
  deleteProgressiveReview,
}) {
  const [trailFilter, setTrailFilter] = useState('ALL');
  const [showAllTrail, setShowAllTrail] = useState(false);

  const rawRevDate = reviewCalendarDate ? new Date(reviewCalendarDate) : new Date();
  const safeRevDate = Number.isNaN(rawRevDate.getTime()) ? new Date() : rawRevDate;
  const rYear = safeRevDate.getFullYear();
  const rMonth = safeRevDate.getMonth();
  const rDaysInMonth = new Date(rYear, rMonth + 1, 0).getDate();
  const rFirstDayIndex = new Date(rYear, rMonth, 1).getDay();

  const rBlanks = Array(rFirstDayIndex).fill(null);
  const rDays = Array.from({ length: rDaysInMonth }, (_, i) => i + 1);

  const filteredProgressive = useMemo(() => {
    const list = Array.isArray(progressiveReviews) ? progressiveReviews.filter(Boolean) : [];
    return list.filter((r) => {
      if (trailFilter === 'DUE') return !r.mastered && r.nextDateStr && r.nextDateStr <= todayStr;
      if (trailFilter === 'ACTIVE') return !r.mastered;
      if (trailFilter === 'MASTERED') return Boolean(r.mastered);
      return true;
    });
  }, [progressiveReviews, trailFilter, todayStr]);

  const displayedTrail = showAllTrail ? filteredProgressive : filteredProgressive.slice(0, 6);

  return (
    <div className="space-y-5" data-testid="revisoes-agenda-view">
      {/* Previsão dos próximos 7 dias */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-sky-500" />
              <span>Previsão dos próximos 7 dias</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {totalNext7Days} {totalNext7Days === 1 ? 'revisão programada' : 'revisões programadas'} · Adiante dias futuros quando tiver folga na rotina.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-sky-500" />
              Normal
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Pesado (10+)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5 items-end">
          {next7DaysForecast.map((day) => {
            const barHeightPct =
              day.total > 0 ? Math.max(18, Math.round((day.total / maxForecastCount) * 100)) : 6;
            const isHeavy = day.total >= 10;
            return (
              <div
                key={day.dateStr}
                className="min-w-0 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 p-2.5 flex flex-col items-center gap-2"
              >
                <div className="text-center w-full">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 block truncate">
                    {day.label}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">{day.shortDate}</span>
                </div>

                <div className="w-full h-16 bg-white dark:bg-slate-900 rounded-lg border border-slate-200/60 dark:border-slate-800 flex flex-col justify-end p-1 relative overflow-hidden">
                  <div
                    className={`w-full rounded-sm transition-all duration-300 ${
                      day.total === 0
                        ? 'bg-slate-200 dark:bg-slate-800'
                        : isHeavy
                          ? 'bg-amber-500'
                          : 'bg-sky-500'
                    }`}
                    style={{ height: `${barHeightPct}%` }}
                  />
                  <span className="absolute inset-x-0 top-1 text-center font-mono font-bold text-xs tabular-nums text-slate-800 dark:text-slate-100">
                    {day.total}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={day.total === 0}
                  onClick={() => advanceFutureReviews(day.dateStr)}
                  title={
                    day.total > 0
                      ? `Adiantar ${day.total} revisões de ${day.shortDate} para hoje`
                      : 'Sem revisões agendadas'
                  }
                  className="w-full h-7 rounded-md text-[11px] font-semibold bg-white hover:bg-sky-600 text-slate-700 hover:text-white border border-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-sky-500 dark:text-slate-300 dark:hover:text-slate-950 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  Adiantar
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Calendário Mensal de Revisões */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-sky-500" />
              <span>Calendário mensal de revisões</span>
            </h2>
            <div className="hidden sm:flex items-center gap-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-500" /> Hoje
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Moderado (5–8)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-red-500" /> Intenso (9+)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {MESES_NOMES[rMonth]} {rYear}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setReviewCalendarDate(new Date(rYear, rMonth - 1, 1))}
                aria-label="Mês anterior"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-850 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setReviewCalendarDate(new Date())}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-850 transition-colors cursor-pointer"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => setReviewCalendarDate(new Date(rYear, rMonth + 1, 1))}
                aria-label="Próximo mês"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-850 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-4">
          <div className="grid grid-cols-7 gap-1.5 mb-2">
            {DIAS_SEMANA.map((dia) => (
              <div key={dia} className="text-center text-xs font-medium text-slate-400 dark:text-slate-500">
                {dia}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {rBlanks.map((_, i) => (
              <div
                key={`blank-${i}`}
                className="min-h-[3.75rem] sm:min-h-[4.5rem] bg-slate-50/50 dark:bg-slate-950/30 rounded-lg"
              />
            ))}
            {rDays.map((day) => {
              const d = new Date(rYear, rMonth, day);
              const dateStr = getLocalDateStr(d);
              const dayRevs = [
                ...(reviews || []).filter((r) => r && r.nextDateStr === dateStr),
                ...(progressiveReviews || [])
                  .filter((r) => r && r.nextDateStr === dateStr)
                  .map((r) => ({ ...r, isProgressiveReview: true })),
              ];
              const isTodayStr = dateStr === todayStr;
              const isPast = dateStr < todayStr;

              let cellClass = 'bg-slate-50/70 dark:bg-slate-850/40 border-slate-200/70 dark:border-slate-800';
              if (isTodayStr) {
                cellClass = 'bg-sky-50 dark:bg-sky-950/30 border-sky-500/60 ring-1 ring-sky-500/30';
              } else if (isPast) {
                cellClass = 'bg-slate-50/40 dark:bg-slate-950/30 border-slate-200/50 dark:border-slate-800/60 opacity-60';
              } else if (dayRevs.length > 8) {
                cellClass = 'bg-red-50/70 dark:bg-red-950/20 border-red-200 dark:border-red-900/50';
              } else if (dayRevs.length > 4) {
                cellClass = 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/50';
              }

              const subjectCounts = {};
              dayRevs.forEach((r) => {
                const meta = getReviewSubjectMeta(r);
                if (!subjectCounts[meta.id]) {
                  subjectCounts[meta.id] = { name: meta.name, color: meta.color, count: 0 };
                }
                subjectCounts[meta.id].count += 1;
              });
              const items = Object.values(subjectCounts);

              return (
                <div
                  key={day}
                  className={`min-h-[3.75rem] sm:min-h-[4.5rem] p-1.5 rounded-lg flex flex-col border transition-colors ${cellClass}`}
                >
                  <div className="flex justify-between items-center mb-1 gap-1">
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isTodayStr
                          ? 'text-sky-600 dark:text-sky-400'
                          : isPast
                            ? 'text-slate-400 dark:text-slate-600'
                            : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {day}
                    </span>
                    {dayRevs.length > 0 && (
                      <span
                        className={`font-mono text-[11px] font-bold tabular-nums ${
                          isPast
                            ? 'text-slate-400'
                            : dayRevs.length > 8
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-sky-600 dark:text-sky-400'
                        }`}
                      >
                        {dayRevs.length}
                      </span>
                    )}
                  </div>

                  {items.length > 0 && (
                    <div className="flex-1 flex flex-col gap-0.5 mt-auto overflow-hidden">
                      {items.slice(0, 2).map((item, idx) => (
                        <div
                          key={idx}
                          className={`flex items-center justify-between text-[10px] font-medium px-1.5 py-0.5 rounded leading-tight ${item.color}`}
                          title={`${item.name} (${item.count})`}
                        >
                          <span className="truncate flex-1">{item.name}</span>
                          <span className="shrink-0 ml-1 font-mono opacity-80">{item.count}</span>
                        </div>
                      ))}
                      {items.length > 2 && (
                        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 px-1">
                          +{items.length - 2}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Trilha de Maestria das Aulas */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-amber-500" />
              <span>Trilha de Maestria das Aulas (5 níveis · 3–5q · ≥ 80%)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {(progressiveReviews || []).length > 0
                ? `${(progressiveReviews || []).length} ${(progressiveReviews || []).length === 1 ? 'aula monitorada' : 'aulas monitoradas'} · Suba de nível ao atingir a meta (3/3 em 3q ou ≥ 80% em 5q) nas questões inéditas.`
                : 'Nenhuma aula monitorada ainda · Conclua a fixação inicial de 10 questões (Muito fácil) ao assistir uma aula para iniciar a trilha.'}
            </p>
          </div>

          {(progressiveReviews || []).length > 0 && (
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800">
              {[
                { id: 'ALL', label: 'Todas' },
                { id: 'DUE', label: 'Vencidas' },
                { id: 'ACTIVE', label: 'Em trilha' },
                { id: 'MASTERED', label: 'Blindadas' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setTrailFilter(tab.id);
                    setShowAllTrail(false);
                  }}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    trailFilter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {displayedTrail.length > 0 ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {displayedTrail.map((progRev) => (
                <ProgressiveReviewCard
                  key={progRev.id}
                  review={progRev}
                  subjectColor={subjects?.[progRev.subjectId]?.color}
                  todayStr={todayStr}
                  compact
                  onStartMission={startPracticeMission}
                  onAdvanceToToday={advanceProgressiveReviewToToday}
                  onDelete={deleteProgressiveReview}
                />
              ))}
            </div>
            {filteredProgressive.length > 6 && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setShowAllTrail((v) => !v)}
                  className="h-8 px-4 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-850 cursor-pointer"
                >
                  {showAllTrail
                    ? 'Mostrar menos'
                    : `Ver todas as aulas (${filteredProgressive.length})`}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            {(progressiveReviews || []).length > 0
              ? 'Nenhuma aula encontrada neste filtro.'
              : 'Assim que você concluir a última parte de uma aula e finalizar as 10 questões de fixação, a primeira revisão adaptativa de 3 a 5 questões será agendada automaticamente aqui.'}
          </div>
        )}
      </section>
    </div>
  );
}
