import React from 'react';
import { Activity, SlidersHorizontal, RotateCcw } from 'lucide-react';
import { FSRS5_FACTOR, FSRS5_DECAY } from '../../lib/fsrsEngine';
import FsrsRetentionDashboard from '../FsrsRetentionDashboard';

export default function RevisoesFsrsTab({
  calibrationSummary,
  setFsrsTargetRetention,
  toggleFsrsAutoCalibration,
  setFsrsSubjectManualMultiplier,
  resetFsrsCalibration,
  reviews = [],
  reviewStats = {},
  avgStabilityDays = 3.5,
  todayStr = '',
}) {
  const targetPct = calibrationSummary?.targetRetentionPct || 90;
  const safeAvgStab = Math.max(0.5, Number(avgStabilityDays) || 3.5);

  const forgettingCurvePoints = [0, 1, 3, 7, 14, 30].map((daysElapsed) => {
    const retention = Math.round(
      Math.pow(1 + (FSRS5_FACTOR * daysElapsed) / safeAvgStab, FSRS5_DECAY) * 100
    );
    return {
      daysElapsed,
      label: daysElapsed === 0 ? 'Hoje (0d)' : `+${daysElapsed}d`,
      retention: Math.max(10, Math.min(100, retention)),
    };
  });

  return (
    <div className="space-y-5" data-testid="revisoes-fsrs-view">
      {/* Mini-Dashboard Interativo: Retenção-Alvo FSRS-5 & Projeção de Carga */}
      <FsrsRetentionDashboard
        targetRetention={calibrationSummary.targetRetention}
        onChangeRetention={setFsrsTargetRetention}
        reviews={reviews}
        todayStr={todayStr}
      />

      {/* Curva de Retenção Real FSRS-5 */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              <span>Curva média de retenção (FSRS-5)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Decaimento real da sua memória com base na estabilidade média atual (gatilho configurado em {targetPct}%).
            </p>
          </div>
          <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
            Estabilidade média: {safeAvgStab.toFixed(1)}d
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {forgettingCurvePoints.map((pt) => {
            const isAboveTarget = pt.retention >= targetPct;
            const isWarning = pt.retention >= Math.max(60, targetPct - 15) && pt.retention < targetPct;
            return (
              <div
                key={pt.daysElapsed}
                className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 p-3 space-y-2"
              >
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600 dark:text-slate-300 font-mono font-semibold tabular-nums">
                    {pt.label}
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      isAboveTarget
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : isWarning
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {pt.retention}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden relative">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isAboveTarget ? 'bg-emerald-500' : isWarning ? 'bg-amber-500' : 'bg-red-500'
                    }`}
                    style={{ width: `${pt.retention}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-slate-900/50 dark:bg-white/60"
                    style={{ left: `${targetPct}%` }}
                    title={`Meta: ${targetPct}%`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Auto-Calibração FSRS por Disciplina */}
      <section
        data-testid="fsrs-calibration-panel"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-purple-500" />
              <span>Auto-Calibração FSRS por Disciplina</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Ajusta automaticamente o espaçamento de cada matéria pela sua retenção real nas revisões (meta: {targetPct}%).
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {Number(reviewStats?.luckyHits) > 0 && (
              <span
                data-testid="lucky-hits-counter-pill"
                className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 tabular-nums"
              >
                🧨 {reviewStats.luckyHits}{' '}
                {reviewStats.luckyHits === 1 ? 'acerto por sorte detectado' : 'acertos por sorte detectados'}
              </span>
            )}
            <button
              type="button"
              data-testid="toggle-fsrs-calibration"
              onClick={() => toggleFsrsAutoCalibration?.()}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                calibrationSummary.enabled
                  ? 'bg-purple-600 text-white border-purple-600 dark:bg-purple-500 dark:text-slate-950 dark:border-purple-500'
                  : 'bg-slate-100 dark:bg-slate-850 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {calibrationSummary.enabled ? 'Auto-calibração Ativa' : 'Auto-calibração Pausada'}
            </button>
            {calibrationSummary.subjects.length > 0 && (
              <button
                type="button"
                data-testid="reset-fsrs-calibration"
                onClick={() => resetFsrsCalibration?.()}
                title="Limpar estatísticas de calibração"
                className="h-8 px-2.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Resetar</span>
              </button>
            )}
          </div>
        </div>

        {calibrationSummary.subjects.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            Conclua pelo menos {calibrationSummary.minReviews} revisões em uma disciplina para o FSRS calibrar automaticamente o ritmo dela (mais curto se houver esquecimento, mais longo se a retenção superar {targetPct}%).
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {calibrationSummary.subjects.map((sub) => {
              const statusTone =
                sub.status === 'shorter'
                  ? 'text-amber-600 dark:text-amber-300 bg-amber-500/10 border-amber-500/30'
                  : sub.status === 'longer'
                    ? 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
                    : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-850 border-slate-200 dark:border-slate-700';
              const statusLabel =
                sub.mode === 'paused'
                  ? 'Pausada'
                  : sub.mode === 'collecting'
                    ? `Coletando (${sub.sampleCount}/${sub.minReviews})`
                    : sub.status === 'shorter'
                      ? 'Mais curto'
                      : sub.status === 'longer'
                        ? 'Mais espaçado'
                        : 'Equilibrado';
              const stepMultiplier = (delta) => {
                const next = Math.round(((sub.manualMultiplier ?? sub.multiplier) + delta) * 100) / 100;
                setFsrsSubjectManualMultiplier?.(sub.key, sub.label, next);
              };

              return (
                <div
                  key={sub.key}
                  data-testid={`calibration-subject-${sub.key}`}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850/80 border border-slate-200/80 dark:border-slate-800 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{sub.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {sub.sampleCount} {sub.sampleCount === 1 ? 'revisão' : 'revisões'} · Retenção{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {sub.observedRetention !== null ? `${sub.observedRetention}%` : '—'}
                        </strong>
                        {sub.luckyHits > 0 && ` · 🧨 ${sub.luckyHits} sorte`}
                      </p>
                    </div>
                    <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border shrink-0 tabular-nums ${statusTone}`}>
                      {sub.multiplier.toFixed(2)}x · {statusLabel}
                    </span>
                  </div>

                  <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden relative">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        sub.status === 'shorter'
                          ? 'bg-amber-500'
                          : sub.status === 'longer'
                            ? 'bg-emerald-500'
                            : 'bg-sky-500'
                      }`}
                      style={{ width: `${Math.max(6, Math.min(100, sub.observedRetention ?? 0))}%` }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900/45 dark:bg-white/60"
                      style={{ left: `${targetPct}%` }}
                      title={`Meta: ${targetPct}%`}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">
                      {sub.mode === 'manual' ? 'Ajuste manual' : 'Ajuste automático'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => stepMultiplier(-0.1)}
                        className="h-6 w-6 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold cursor-pointer"
                        title="Encurtar intervalos (-0.10x)"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => setFsrsSubjectManualMultiplier?.(sub.key, sub.label, null)}
                        className={`h-6 px-2 rounded border font-semibold cursor-pointer ${
                          sub.manualMultiplier === null
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                        title="Voltar ao cálculo automático"
                      >
                        Auto
                      </button>
                      <button
                        type="button"
                        onClick={() => stepMultiplier(0.1)}
                        className="h-6 w-6 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold cursor-pointer"
                        title="Espaçar intervalos (+0.10x)"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
