import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Gauge, TrendingUp, Layers, Sparkles } from 'lucide-react';
import {
  DEFAULT_FSRS_RETENTION,
  clampFsrsRetention,
  estimateRecentNewCardsPerDay,
  simulateFsrsWorkloadProjection,
} from '../lib/fsrsEngine';

const RETENTION_PRESETS = [
  { pct: 85, label: 'Leve' },
  { pct: 90, label: 'Padrão' },
  { pct: 92, label: 'Concurso' },
  { pct: 95, label: 'Intensivo' },
];

const PACE_OPTIONS = [3, 5, 10, 15, 20];

function describeRetentionProfile(pct) {
  if (pct <= 86) return 'Carga leve · intervalos bem longos';
  if (pct <= 90) return 'Equilíbrio ideal (padrão Anki/FSRS-5)';
  if (pct <= 93) return 'Ritmo concurso · memória mais firme';
  return 'Alta intensidade · revisões frequentes';
}

function ProjectionTooltip({ active, payload, label, selectedPct }) {
  if (!active || !Array.isArray(payload) || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3 py-2 shadow-lg text-xs space-y-1">
      <p className="font-mono font-bold text-slate-900 dark:text-white">{label} (90 dias)</p>
      <p className="text-purple-600 dark:text-purple-400 font-semibold tabular-nums">
        Sua meta ({selectedPct}%): ~{point.selected} cartões/dia
      </p>
      {selectedPct !== 90 && (
        <p className="text-slate-500 dark:text-slate-400 tabular-nums">
          Padrão (90%): ~{point.baseline} cartões/dia
        </p>
      )}
    </div>
  );
}

export default function FsrsRetentionDashboard({
  targetRetention = DEFAULT_FSRS_RETENTION,
  onChangeRetention,
  reviews = [],
  todayStr = '',
}) {
  const safeRetention = clampFsrsRetention(targetRetention);
  const selectedPct = Math.round(safeRetention * 100);
  const [newCardsPerDay, setNewCardsPerDay] = useState(() =>
    estimateRecentNewCardsPerDay(reviews, todayStr)
  );

  const projection = useMemo(
    () =>
      simulateFsrsWorkloadProjection({
        desiredRetention: safeRetention,
        baselineRetention: DEFAULT_FSRS_RETENTION,
        existingReviews: reviews,
        newCardsPerDay,
        horizonDays: 90,
        todayStr,
      }),
    [safeRetention, reviews, newCardsPerDay, todayStr]
  );

  const handleSetPct = (pct) => {
    const nextR = clampFsrsRetention(Number(pct) / 100);
    onChangeRetention?.(nextR);
  };

  const deltaLabel =
    projection.deltaPctVsBaseline === 0
      ? 'Referência (90%)'
      : `${projection.deltaPctVsBaseline > 0 ? '+' : ''}${projection.deltaPctVsBaseline}% vs padrão 90%`;

  const deltaTone =
    projection.deltaPctVsBaseline > 15
      ? 'text-amber-600 dark:text-amber-400'
      : projection.deltaPctVsBaseline < 0
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-sky-600 dark:text-sky-400';

  return (
    <section
      data-testid="fsrs-retention-dashboard"
      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-5"
    >
      {/* Cabeçalho + Presets rápidos */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Gauge className="w-4 h-4 text-purple-500 shrink-0" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Retenção-Alvo FSRS-5 & Projeção de Carga (90 dias)
            </h2>
            <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/25">
              100% Adaptativo
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ajuste a retenção desejada para equilibrar o quanto você quer lembrar vs. quantos cartões revisa por dia.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {RETENTION_PRESETS.map((preset) => {
            const active = selectedPct === preset.pct;
            return (
              <button
                key={preset.pct}
                type="button"
                onClick={() => handleSetPct(preset.pct)}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-purple-600 text-white border-purple-600 dark:bg-purple-500 dark:text-slate-950 dark:border-purple-500'
                    : 'bg-slate-50 dark:bg-slate-850 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-purple-400/50'
                }`}
              >
                {preset.pct}% · {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Slider + Ritmo de novos erros/cartões por dia */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-850/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Meta de retenção:
            </span>
            <span className="font-mono text-base font-bold text-purple-600 dark:text-purple-400 tabular-nums">
              {selectedPct}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              — {describeRetentionProfile(selectedPct)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Novos erros/dia:</span>
            {PACE_OPTIONS.map((pace) => (
              <button
                key={pace}
                type="button"
                onClick={() => setNewCardsPerDay(pace)}
                className={`px-2 py-0.5 rounded-md font-mono font-semibold border cursor-pointer transition-colors ${
                  newCardsPerDay === pace
                    ? 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400/50'
                }`}
              >
                {pace}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <input
            type="range"
            data-testid="fsrs-retention-slider"
            min={80}
            max={97}
            step={1}
            value={selectedPct}
            onChange={(e) => handleSetPct(Number(e.target.value))}
            aria-label="Ajustar meta de retenção FSRS"
            className="w-full accent-purple-600 dark:accent-purple-400 cursor-pointer"
          />
          <div className="flex justify-between text-[10.5px] font-mono text-slate-400 dark:text-slate-500 tabular-nums">
            <span>80% (mín. cartões)</span>
            <span>85%</span>
            <span>90% (padrão)</span>
            <span>95%</span>
            <span>97% (máx. rigor)</span>
          </div>
        </div>
      </div>

      {/* 4 KPIs de impacto */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/40 p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-purple-500" />
            Média diária (90d)
          </span>
          <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
            ~{projection.avgPerDay} <span className="text-xs font-normal text-slate-500">cartões/dia</span>
          </p>
          <p className={`text-[11px] font-semibold tabular-nums ${deltaTone}`}>{deltaLabel}</p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/40 p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-amber-500" />
            Pico máximo estimado
          </span>
          <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
            {projection.peakPerDay} <span className="text-xs font-normal text-slate-500">cartões/dia</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Total em 90d: {projection.totalReviews} revisões
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/40 p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
            Curva &ldquo;Bom&rdquo; (adaptativa)
          </span>
          <p className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums leading-relaxed pt-0.5">
            {projection.goodLadder.map((d) => `${d}d`).join(' → ')}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Primeiros 5 acertos seguidos
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/40 p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Curva &ldquo;Difícil&rdquo; (adaptativa)
          </span>
          <p className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums leading-relaxed pt-0.5">
            {projection.hardLadder.map((d) => `${d}d`).join(' → ')}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Mantém o cartão curto até firmar
          </p>
        </div>
      </div>

      {/* Gráfico de Projeção de Carga (Recharts) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            Projeção de cartões/dia nos próximos 90 dias (média móvel 7d)
          </span>
          <div className="flex items-center gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-purple-600 dark:text-purple-400 font-semibold">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
              Sua meta ({selectedPct}%)
            </span>
            {selectedPct !== 90 && (
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span className="w-2.5 h-0.5 bg-slate-400" />
                Padrão (90%)
              </span>
            )}
          </div>
        </div>

        <div className="h-[210px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={projection.series} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="fsrsSelectedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a855f7" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#a855f7" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                tickLine={false}
                axisLine={false}
                interval={4}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
              <Tooltip content={<ProjectionTooltip selectedPct={selectedPct} />} />
              {selectedPct !== 90 && (
                <Area
                  type="monotone"
                  dataKey="baseline"
                  stroke="#94a3b8"
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
                  fill="none"
                  isAnimationActive={false}
                />
              )}
              <Area
                type="monotone"
                dataKey="selected"
                stroke="#a855f7"
                strokeWidth={2.5}
                fill="url(#fsrsSelectedGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Comparativo rápido de 5 cenários */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {projection.comparisonPresets.map((item) => {
          const isCur = item.pct === selectedPct;
          return (
            <button
              key={item.pct}
              type="button"
              onClick={() => handleSetPct(item.pct)}
              className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer space-y-1 ${
                isCur
                  ? 'border-purple-500/60 bg-purple-500/10'
                  : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/40 hover:border-purple-400/40'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {item.pct}%
                </span>
                <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  {item.deltaPctVsBaseline === 0
                    ? 'base'
                    : `${item.deltaPctVsBaseline > 0 ? '+' : ''}${item.deltaPctVsBaseline}%`}
                </span>
              </div>
              <p className="font-mono text-xs font-semibold text-purple-600 dark:text-purple-400 tabular-nums">
                ~{item.avgPerDay}/dia
              </p>
              <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {item.goodLadder.slice(0, 3).map((d) => `${d}d`).join('→')}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
