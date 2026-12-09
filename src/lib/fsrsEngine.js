// Motor FSRS-5 Oficial (Open Spaced Repetition) + Simulador de Projeção de Carga

export const FSRS5_DEFAULT_WEIGHTS = [
  0.40255, 1.18385, 3.173, 15.69105, // w0..w3: S0 (Again, Hard, Good, Easy)
  7.1949, 0.5345, 1.4604, 0.0046,    // w4..w7: D0, D_decay, D_change, mean_reversion
  1.54575, 0.1192, 1.01925,          // w8..w10: Success stability
  1.9395, 0.11, 0.29605, 2.2698,     // w11..w14: Forget stability
  0.2315, 2.9898,                    // w15..w16: Hard penalty, Easy bonus
  0.51655, 0.6621,                   // w17..w18: Same-day review weights
];

export const FSRS5_DECAY = -0.5;
export const FSRS5_FACTOR = 19 / 81; // exato para DECAY = -0.5: 0.9^(-2) - 1
export const DEFAULT_FSRS_RETENTION = 0.90;
export const MIN_FSRS_RETENTION = 0.80;
export const MAX_FSRS_RETENTION = 0.97;

export function clampFsrsRetention(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_FSRS_RETENTION;
  const clamped = Math.min(MAX_FSRS_RETENTION, Math.max(MIN_FSRS_RETENTION, num));
  return Math.round(clamped * 100) / 100;
}

export function calculateFsrsInterval(stability, desiredRetention = DEFAULT_FSRS_RETENTION) {
  const R = clampFsrsRetention(desiredRetention);
  const safeS = Math.max(0.01, Number(stability) || 0.01);
  const interval = (safeS / FSRS5_FACTOR) * (Math.pow(R, 1 / FSRS5_DECAY) - 1);
  return Math.max(1, Math.round(interval));
}

export function initFsrsDifficulty(rating, weights = FSRS5_DEFAULT_WEIGHTS) {
  const g = Math.min(4, Math.max(1, Math.round(Number(rating) || 3)));
  const w = Array.isArray(weights) && weights.length >= 17 ? weights : FSRS5_DEFAULT_WEIGHTS;
  return Math.min(10, Math.max(1, w[4] - Math.exp(w[5] * (g - 1)) + 1));
}

export function stepFsrs5Card(
  { stability = 0, difficulty = 0, elapsedDays = 0 } = {},
  rating = 3,
  {
    desiredRetention = DEFAULT_FSRS_RETENTION,
    multiplier = 1.0,
    weights = FSRS5_DEFAULT_WEIGHTS,
  } = {}
) {
  const w = Array.isArray(weights) && weights.length >= 17 ? weights : FSRS5_DEFAULT_WEIGHTS;
  const g = Math.min(4, Math.max(1, Math.round(Number(rating) || 3)));
  const safeMult = Number.isFinite(Number(multiplier)) && Number(multiplier) > 0 ? Number(multiplier) : 1.0;

  let s = Math.max(0, Number(stability) || 0);
  let d = Number(difficulty) || 0;
  const t = Math.max(0, Number(elapsedDays) || 0);

  if (s <= 0) {
    s = w[g - 1];
    d = initFsrsDifficulty(g, w);
  } else {
    const safeD = Math.min(10, Math.max(1, d || w[4]));
    const retrievability = Math.pow(1 + (FSRS5_FACTOR * t) / s, FSRS5_DECAY);
    const d0Easy = initFsrsDifficulty(4, w);
    const nextD = safeD + (-w[6] * (g - 3)) * ((10 - safeD) / 9);
    d = Math.min(10, Math.max(1, w[7] * d0Easy + (1 - w[7]) * nextD));

    if (g > 1) {
      const effectiveR = t === 0 ? Math.min(retrievability, 0.92) : retrievability;
      const hardPenalty = g === 2 ? w[15] : 1;
      const easyBonus = g === 4 ? w[16] : 1;
      const sGrowth =
        1 +
        Math.exp(w[8]) *
          (11 - d) *
          Math.pow(s, -w[9]) *
          (Math.exp(w[10] * (1 - effectiveR)) - 1) *
          hardPenalty *
          easyBonus;
      s = s * sGrowth;
    } else {
      const sForget =
        w[11] *
        Math.pow(d, -w[12]) *
        (Math.pow(s + 1, w[13]) - 1) *
        Math.exp(w[14] * (1 - retrievability));
      s = Math.max(0.1, Math.min(s, sForget));
    }
  }

  const baseInterval = calculateFsrsInterval(s, desiredRetention);
  const nextInterval = g > 1 ? Math.max(1, Math.round(baseInterval * safeMult)) : 1;

  return {
    stability: s,
    difficulty: d,
    baseInterval,
    nextInterval,
  };
}

export function simulateFsrsIntervalLadder(
  desiredRetention = DEFAULT_FSRS_RETENTION,
  rating = 3,
  steps = 5
) {
  let card = { stability: 0, difficulty: 0, elapsedDays: 0 };
  const ladder = [];
  for (let i = 0; i < steps; i++) {
    const res = stepFsrs5Card(card, rating, { desiredRetention });
    ladder.push(res.nextInterval);
    card = {
      stability: res.stability,
      difficulty: res.difficulty,
      elapsedDays: res.nextInterval,
    };
  }
  return ladder;
}

function daysBetweenLocalDates(earlierStr, laterStr) {
  if (!earlierStr || !laterStr) return 0;
  const a = new Date(`${earlierStr}T12:00:00`);
  const b = new Date(`${laterStr}T12:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function estimateRecentNewCardsPerDay(reviews = [], todayStr = '', lookbackDays = 14) {
  if (!Array.isArray(reviews) || reviews.length === 0) return 5;
  const effectiveToday = todayStr || new Date().toISOString().slice(0, 10);
  const cutoffMs = new Date(`${effectiveToday}T12:00:00`).getTime() - lookbackDays * 86400000;
  let recentCount = 0;
  for (const rev of reviews) {
    const rawTs = rev?.createdAt || rev?.questionData?.timestamp;
    if (!rawTs) continue;
    const ms = new Date(rawTs).getTime();
    if (Number.isFinite(ms) && ms >= cutoffMs) {
      recentCount += 1;
    }
  }
  if (recentCount <= 0) return 5;
  return Math.min(20, Math.max(3, Math.round(recentCount / lookbackDays)));
}

function runDeterministicProjection({
  retention,
  existingReviews = [],
  newCardsPerDay = 5,
  horizonDays = 90,
  todayStr = '',
}) {
  const safeR = clampFsrsRetention(retention);
  const safeNew = Math.max(1, Math.min(40, Math.round(Number(newCardsPerDay) || 5)));
  const safeHorizon = Math.max(14, Math.min(180, Math.round(Number(horizonDays) || 90)));

  const pool = [];
  for (const rev of Array.isArray(existingReviews) ? existingReviews : []) {
    if (!rev) continue;
    const dueStr = rev.nextDateStr || rev.nextReviewDate || rev.dueDateStr || todayStr;
    const rawDue = todayStr && dueStr ? daysBetweenLocalDates(todayStr, dueStr) : 0;
    const dueDay = Math.max(0, Math.min(safeHorizon, rawDue));
    pool.push({
      stability: Math.max(0, Number(rev.stability) || 0),
      difficulty: Number(rev.difficulty) || 0,
      lastDay: Math.max(0, dueDay - Math.max(1, Number(rev.interval) || 1)),
      dueDay,
    });
  }

  const dailyCounts = new Array(safeHorizon).fill(0);
  let lapseAcc = 0;
  const lapseRate = Math.max(0, Math.min(0.4, 1 - safeR));

  for (let day = 0; day < safeHorizon; day++) {
    for (let n = 0; n < safeNew; n++) {
      pool.push({ stability: 0, difficulty: 0, lastDay: day, dueDay: day });
    }

    let dueTodayCount = 0;
    for (let i = 0; i < pool.length; i++) {
      const card = pool[i];
      if (card.dueDay > day) continue;
      dueTodayCount += 1;

      const isNew = card.stability <= 0;
      let rating = 3; // Good
      if (!isNew) {
        lapseAcc += lapseRate;
        if (lapseAcc >= 1) {
          lapseAcc -= 1;
          rating = 1; // Again
        }
      }

      const elapsedDays = isNew ? 0 : Math.max(1, day - card.lastDay);
      const res = stepFsrs5Card(
        { stability: card.stability, difficulty: card.difficulty, elapsedDays },
        rating,
        { desiredRetention: safeR }
      );
      card.stability = res.stability;
      card.difficulty = res.difficulty;
      card.lastDay = day;
      card.dueDay = day + res.nextInterval;
    }

    dailyCounts[day] = dueTodayCount;
  }

  const rolling = dailyCounts.map((_, idx) => {
    const start = Math.max(0, idx - 6);
    let sum = 0;
    for (let j = start; j <= idx; j++) sum += dailyCounts[j];
    return Math.round((sum / (idx - start + 1)) * 10) / 10;
  });

  const totalReviews = dailyCounts.reduce((a, b) => a + b, 0);
  const avgPerDay = Math.round((totalReviews / safeHorizon) * 10) / 10;
  const peakPerDay = Math.max(...dailyCounts, 0);

  return { dailyCounts, rolling, avgPerDay, peakPerDay, totalReviews };
}

export function simulateFsrsWorkloadProjection({
  desiredRetention = DEFAULT_FSRS_RETENTION,
  baselineRetention = DEFAULT_FSRS_RETENTION,
  existingReviews = [],
  newCardsPerDay = 5,
  horizonDays = 90,
  todayStr = '',
} = {}) {
  const safeSelected = clampFsrsRetention(desiredRetention);
  const safeBaseline = clampFsrsRetention(baselineRetention);

  const selectedSim = runDeterministicProjection({
    retention: safeSelected,
    existingReviews,
    newCardsPerDay,
    horizonDays,
    todayStr,
  });

  const baselineSim =
    safeSelected === safeBaseline
      ? selectedSim
      : runDeterministicProjection({
          retention: safeBaseline,
          existingReviews,
          newCardsPerDay,
          horizonDays,
          todayStr,
        });

  const deltaPctVsBaseline =
    baselineSim.avgPerDay > 0
      ? Math.round(((selectedSim.avgPerDay - baselineSim.avgPerDay) / baselineSim.avgPerDay) * 100)
      : 0;

  const series = [];
  for (let day = 0; day < horizonDays; day += 3) {
    series.push({
      day: day + 1,
      label: `D+${day + 1}`,
      selected: selectedSim.rolling[day],
      baseline: baselineSim.rolling[day],
      rawSelected: selectedSim.dailyCounts[day],
      rawBaseline: baselineSim.dailyCounts[day],
    });
  }
  const lastIdx = horizonDays - 1;
  if (series.length > 0 && series[series.length - 1].day !== horizonDays) {
    series.push({
      day: horizonDays,
      label: `D+${horizonDays}`,
      selected: selectedSim.rolling[lastIdx],
      baseline: baselineSim.rolling[lastIdx],
      rawSelected: selectedSim.dailyCounts[lastIdx],
      rawBaseline: baselineSim.dailyCounts[lastIdx],
    });
  }

  const presetValues = [0.85, 0.88, 0.90, 0.92, 0.95];
  const comparisonPresets = presetValues.map((r) => {
    const sim =
      r === safeSelected
        ? selectedSim
        : r === safeBaseline
          ? baselineSim
          : runDeterministicProjection({
              retention: r,
              existingReviews,
              newCardsPerDay,
              horizonDays,
              todayStr,
            });
    const delta =
      baselineSim.avgPerDay > 0
        ? Math.round(((sim.avgPerDay - baselineSim.avgPerDay) / baselineSim.avgPerDay) * 100)
        : 0;
    return {
      retention: r,
      pct: Math.round(r * 100),
      avgPerDay: sim.avgPerDay,
      deltaPctVsBaseline: delta,
      goodLadder: simulateFsrsIntervalLadder(r, 3, 4),
    };
  });

  return {
    desiredRetention: safeSelected,
    baselineRetention: safeBaseline,
    avgPerDay: selectedSim.avgPerDay,
    baselineAvgPerDay: baselineSim.avgPerDay,
    deltaPctVsBaseline,
    peakPerDay: selectedSim.peakPerDay,
    totalReviews: selectedSim.totalReviews,
    goodLadder: simulateFsrsIntervalLadder(safeSelected, 3, 5),
    hardLadder: simulateFsrsIntervalLadder(safeSelected, 2, 5),
    series,
    comparisonPresets,
  };
}
