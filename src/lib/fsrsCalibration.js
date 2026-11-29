// Auto-Calibração do FSRS por Disciplina (#28)

export const DEFAULT_FSRS_CALIBRATION = {
  enabled: true,
  targetRetention: 0.88,
  minReviewsPerSubject: 3,
  subjectStats: {},
};

const MIN_MULTIPLIER = 0.55;
const MAX_MULTIPLIER = 1.45;
const MAX_RECENT_OUTCOMES = 25;

export function clampCalibrationMultiplier(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1.0;
  return Math.round(Math.min(MAX_MULTIPLIER, Math.max(MIN_MULTIPLIER, num)) * 100) / 100;
}

export function normalizeSubjectCalibrationKey(label = '') {
  const norm = String(label || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return norm || 'geral';
}

export function resolveReviewSubjectLabel(review, subjects = {}) {
  if (!review || typeof review !== 'object') return 'Geral';
  const raw =
    review.customSubjectName ||
    review.questionData?.canonicalSubject ||
    review.questionData?.subject ||
    (review.subjectId && subjects?.[review.subjectId]?.name) ||
    review.subjectName ||
    '';
  const clean = String(raw || '').trim();
  return clean || 'Geral';
}

export function computeMultiplierFromRetention({
  observedRetention,
  sampleCount = 0,
  targetRetention = 0.88,
  minReviews = 3,
  manualMultiplier = null,
}) {
  if (typeof manualMultiplier === 'number' && Number.isFinite(manualMultiplier)) {
    const mult = clampCalibrationMultiplier(manualMultiplier);
    const status = mult <= 0.88 ? 'shorter' : mult >= 1.12 ? 'longer' : 'balanced';
    return { multiplier: mult, mode: 'manual', status };
  }

  const count = Number(sampleCount) || 0;
  if (count < minReviews || !Number.isFinite(Number(observedRetention))) {
    return { multiplier: 1.0, mode: 'collecting', status: 'collecting' };
  }

  const ret = Math.min(1, Math.max(0, Number(observedRetention)));
  const target = Math.min(0.97, Math.max(0.7, Number(targetRetention) || 0.88));
  const confidence = Math.min(1, count / 10);
  const delta = ret - target;

  const raw = delta < 0
    ? 1 + delta * 1.45 * confidence
    : 1 + delta * 2.2 * confidence;

  const multiplier = clampCalibrationMultiplier(raw);
  const status = multiplier <= 0.88 ? 'shorter' : multiplier >= 1.12 ? 'longer' : 'balanced';
  return { multiplier, mode: 'auto', status };
}

export function recordSubjectReviewOutcome(prevCalibration, subjectLabel, { passed, luckyHit = false } = {}) {
  const base = {
    ...DEFAULT_FSRS_CALIBRATION,
    ...(prevCalibration && typeof prevCalibration === 'object' ? prevCalibration : {}),
    subjectStats: {
      ...(prevCalibration?.subjectStats && typeof prevCalibration.subjectStats === 'object'
        ? prevCalibration.subjectStats
        : {}),
    },
  };

  const label = String(subjectLabel || '').trim() || 'Geral';
  const key = normalizeSubjectCalibrationKey(label);
  const prevEntry = base.subjectStats[key] || {};

  const outcome = passed && !luckyHit ? 1 : 0;
  const prevRecent = Array.isArray(prevEntry.recentOutcomes) ? prevEntry.recentOutcomes : [];
  const recentOutcomes = [...prevRecent, outcome].slice(-MAX_RECENT_OUTCOMES);
  const total = (Number(prevEntry.total) || 0) + 1;
  const hits = (Number(prevEntry.hits) || 0) + (outcome === 1 ? 1 : 0);
  const luckyHits = (Number(prevEntry.luckyHits) || 0) + (luckyHit ? 1 : 0);

  const observedRetention = recentOutcomes.length > 0
    ? Math.round((recentOutcomes.reduce((a, b) => a + Number(b || 0), 0) / recentOutcomes.length) * 1000) / 1000
    : (total > 0 ? hits / total : 0.88);

  base.subjectStats[key] = {
    ...prevEntry,
    key,
    label: prevEntry.label || label,
    total,
    hits,
    luckyHits,
    recentOutcomes,
    observedRetention,
    updatedAt: new Date().toISOString(),
  };

  return base;
}

export function buildSubjectCalibrationSummary(fsrsCalibration, reviews = [], subjects = {}) {
  const cfg = {
    ...DEFAULT_FSRS_CALIBRATION,
    ...(fsrsCalibration && typeof fsrsCalibration === 'object' ? fsrsCalibration : {}),
  };
  const enabled = cfg.enabled !== false;
  const targetRetention = Number(cfg.targetRetention) || 0.88;
  const minReviews = Number(cfg.minReviewsPerSubject) || 3;
  const explicitStats = cfg.subjectStats && typeof cfg.subjectStats === 'object' ? cfg.subjectStats : {};

  // Bootstrap a partir do histórico de revisões já executadas para disciplinas sem entrada explícita
  const bootstrapMap = {};
  (Array.isArray(reviews) ? reviews : []).forEach((rev) => {
    if (!rev || !rev.lastReviewDate || rev.lastPerformance === undefined) return;
    const label = resolveReviewSubjectLabel(rev, subjects);
    const key = normalizeSubjectCalibrationKey(label);
    if (!bootstrapMap[key]) {
      bootstrapMap[key] = { key, label, outcomes: [], luckyHits: 0 };
    }
    const perf = Number(rev.lastPerformance);
    const passed = Number.isFinite(perf) && perf >= 0.6;
    bootstrapMap[key].outcomes.push(passed ? 1 : 0);
    if (Number(rev.luckyHitCount) > 0) {
      bootstrapMap[key].luckyHits += Number(rev.luckyHitCount) || 0;
    }
  });

  const allKeys = new Set([...Object.keys(bootstrapMap), ...Object.keys(explicitStats)]);
  const list = [];
  const byKey = {};

  allKeys.forEach((key) => {
    const exp = explicitStats[key];
    const boot = bootstrapMap[key];

    const label = exp?.label || boot?.label || key;
    const manualMultiplier = typeof exp?.manualMultiplier === 'number' && Number.isFinite(exp.manualMultiplier)
      ? exp.manualMultiplier
      : null;

    let sampleCount = 0;
    let hits = 0;
    let luckyHits = 0;
    let observedRetention = null;

    if (exp && Number(exp.total) > 0) {
      const recent = Array.isArray(exp.recentOutcomes) ? exp.recentOutcomes : [];
      sampleCount = Number(exp.total) || recent.length;
      hits = Number(exp.hits) || 0;
      luckyHits = Number(exp.luckyHits) || 0;
      observedRetention = Number.isFinite(Number(exp.observedRetention))
        ? Number(exp.observedRetention)
        : (recent.length > 0
            ? recent.reduce((a, b) => a + Number(b || 0), 0) / recent.length
            : hits / Math.max(1, sampleCount));
    } else if (boot && boot.outcomes.length > 0) {
      const recent = boot.outcomes.slice(-MAX_RECENT_OUTCOMES);
      sampleCount = recent.length;
      hits = recent.filter((x) => x === 1).length;
      luckyHits = boot.luckyHits;
      observedRetention = hits / sampleCount;
    }

    if (sampleCount === 0 && manualMultiplier === null) return;

    const calc = computeMultiplierFromRetention({
      observedRetention,
      sampleCount,
      targetRetention,
      minReviews,
      manualMultiplier,
    });

    const effectiveMultiplier = enabled ? calc.multiplier : 1.0;

    const entry = {
      key,
      label,
      sampleCount,
      hits,
      luckyHits,
      observedRetention: observedRetention !== null ? Math.round(observedRetention * 100) : null,
      multiplier: effectiveMultiplier,
      computedMultiplier: calc.multiplier,
      manualMultiplier,
      mode: enabled ? calc.mode : 'paused',
      status: enabled ? calc.status : 'paused',
      minReviews,
    };

    list.push(entry);
    byKey[key] = entry;
  });

  list.sort((a, b) => a.multiplier - b.multiplier || b.sampleCount - a.sampleCount || a.label.localeCompare(b.label));

  return {
    enabled,
    targetRetention,
    targetRetentionPct: Math.round(targetRetention * 100),
    minReviews,
    subjects: list,
    byKey,
    calibratedCount: list.filter((s) => s.mode === 'auto' || s.mode === 'manual').length,
  };
}
