export const REVIEW_TIMER_STORAGE_PREFIX = 'qg_review_timer_today_';

export function formatStopwatchHMS(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function computeElapsedSeconds(accumulatedSec, startedAtMs, nowMs = Date.now()) {
  const base = Math.max(0, Math.floor(Number(accumulatedSec) || 0));
  if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) {
    return base;
  }
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const deltaSec = Math.max(0, Math.floor((safeNow - startedAtMs) / 1000));
  return base + deltaSec;
}

export function computeReviewCreditMinutes(
  unflushedSeconds,
  { flushRemainder = false, totalCreditedSoFar = 0 } = {}
) {
  const sec = Math.max(0, Math.floor(Number(unflushedSeconds) || 0));
  const fullMinutes = Math.floor(sec / 60);
  const remainder = sec % 60;

  if (!flushRemainder) {
    return {
      creditedMinutes: fullMinutes,
      remainingSeconds: remainder,
    };
  }

  const shouldRoundUp =
    remainder >= 30 || (Number(totalCreditedSoFar) === 0 && remainder >= 15);
  return {
    creditedMinutes: fullMinutes + (shouldRoundUp ? 1 : 0),
    remainingSeconds: 0,
  };
}

export function sanitizeSubjectOnlyLabel(rawLabel, fallback = 'PRF') {
  const cleaned = String(rawLabel || '')
    .replace(/^\[Caveira\s*Q?\d*\]\s*/i, '')
    .trim();
  if (!cleaned) return fallback;
  const firstSegment = cleaned.split(/\s*(?:->|➔|→)\s*/)[0]?.trim() || '';
  return firstSegment || fallback;
}

export function summarizeDueReviewsBySubject(dueReviews, subjects = {}) {
  if (!Array.isArray(dueReviews) || dueReviews.length === 0) return [];
  const counts = new Map();

  for (const rev of dueReviews) {
    if (!rev || typeof rev !== 'object') continue;
    const rawName =
      subjects?.[rev.subjectId]?.name ||
      rev.customSubjectName ||
      rev.subjectName ||
      rev.questionData?.canonicalSubject ||
      rev.questionData?.subject ||
      (rev.subjectName ? '' : rev.topicName) ||
      'PRF';
    const label = sanitizeSubjectOnlyLabel(rawName, 'PRF');
    const weight = Math.max(1, Math.round(Number(rev.questionCount ?? rev.adaptiveQuestions) || 1));
    counts.set(label, (counts.get(label) || 0) + weight);
  }

  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function readTodayReviewSeconds(dateStr) {
  if (!dateStr || typeof localStorage === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(`${REVIEW_TIMER_STORAGE_PREFIX}${dateStr}`);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function writeTodayReviewSeconds(dateStr, seconds) {
  if (!dateStr || typeof localStorage === 'undefined') return;
  try {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    localStorage.setItem(`${REVIEW_TIMER_STORAGE_PREFIX}${dateStr}`, String(safe));
  } catch {
    // ignore storage errors
  }
}
