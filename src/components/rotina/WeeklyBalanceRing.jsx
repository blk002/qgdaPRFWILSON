import React, { useMemo } from 'react';
import {
  ROUTINE_CATEGORIES,
  formatMinutesCompact,
} from './routineUtils';

const WEEK_TOTAL_MIN = 7 * 1440;

export function WeeklyBalanceRing({ totals }) {
  const size = 148;
  const strokeWidth = 13;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    return ROUTINE_CATEGORIES.reduce(
      (acc, cat) => {
        const mins = totals[cat.id] || 0;
        const frac = mins / WEEK_TOTAL_MIN;
        const dashLen = frac * circumference;
        if (mins > 0) {
          acc.items.push({
            id: cat.id,
            label: cat.label,
            color: cat.strokeColor,
            mins,
            dashLen,
            offset: acc.offset,
          });
        }
        acc.offset += dashLen;
        return acc;
      },
      { items: [], offset: 0 }
    ).items;
  }, [totals, circumference]);

  return (
    <div className="relative flex items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-label="Distribuição semanal de horas"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-100 dark:text-slate-800"
        />
        {segments.map((seg) => (
          <circle
            key={seg.id}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={seg.color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${Math.max(0, seg.dashLen - 1.5)} ${circumference}`}
            strokeDashoffset={-seg.offset}
            strokeLinecap="butt"
            className="transition-all duration-300"
          />
        ))}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
        <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
          Estudos / sem
        </span>
        <span className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white leading-tight mt-0.5">
          {formatMinutesCompact(totals.study)}
        </span>
        <span className="text-[10px] font-mono tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
          {formatMinutesCompact(totals.avgStudyPerDay)}/dia
        </span>
      </div>
    </div>
  );
}
