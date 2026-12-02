export const DIAS_SEMANA_ABREV = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function defaultGetLocalDateStr(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function resolveDateStr(rawTs, fallbackDataStr, getLocalDateStr) {
  if (rawTs) {
    const d = new Date(rawTs);
    if (!Number.isNaN(d.getTime())) {
      return typeof getLocalDateStr === 'function' ? getLocalDateStr(d) : defaultGetLocalDateStr(d);
    }
  }
  if (typeof fallbackDataStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDataStr)) {
    return fallbackDataStr;
  }
  return '';
}

function safeNonNegativeSeconds(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Formata a data do tooltip do heatmap no padrão "Qua, 2/Dez/2026".
 */
export function formatHeatmapTooltipDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const weekday = DIAS_SEMANA_ABREV[d.getDay()];
  const dayNum = d.getDate();
  const monthAbrev = MESES_ABREV[d.getMonth()];
  return `${weekday}, ${dayNum}/${monthAbrev}/${d.getFullYear()}`;
}

/**
 * Formata uma duração em minutos inteiros para exibição compacta ("43 min", "1h 15m", "24h").
 */
export function formatHeatmapDuration(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
}

/**
 * Formata o tempo total estudado no tooltip do dia.
 */
export function formatHeatmapDayStudyTime(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins === 1) return '1 min estudado';
  if (mins < 60) return `${mins} min estudados`;
  return `${formatHeatmapDuration(mins)} estudados`;
}

/**
 * Agrega questões do Caveira por data local, contabilizando total, acertos e segundos reais.
 */
export function aggregateCaveiraQuestionsByDate(caveiraQuestions, getLocalDateStr = defaultGetLocalDateStr) {
  const list = Array.isArray(caveiraQuestions) ? caveiraQuestions : [];
  const byDate = {};
  let totalQuestionSeconds = 0;
  let totalQuestionsCount = 0;

  for (const q of list) {
    if (!q || typeof q !== 'object') continue;
    totalQuestionsCount += 1;

    const attempts = Array.isArray(q.attempts) && q.attempts.length > 0 ? q.attempts : null;
    if (attempts) {
      const topSeconds = safeNonNegativeSeconds(q.durationSeconds);
      attempts.forEach((att, idx) => {
        if (!att || typeof att !== 'object') return;
        let dur = safeNonNegativeSeconds(att.durationSeconds);
        if (attempts.length === 1 && dur === 0 && topSeconds > 0 && idx === 0) {
          dur = topSeconds;
        }
        totalQuestionSeconds += dur;

        const dateStr = resolveDateStr(
          att.timestamp || q.timestamp || q.updatedAt,
          q.data,
          getLocalDateStr
        );
        if (!dateStr) return;
        if (!byDate[dateStr]) byDate[dateStr] = { total: 0, hits: 0, seconds: 0 };
        byDate[dateStr].total += 1;
        if (att.hit) byDate[dateStr].hits += 1;
        byDate[dateStr].seconds += dur;
      });
    } else {
      const dur = safeNonNegativeSeconds(q.durationSeconds);
      totalQuestionSeconds += dur;
      const dateStr = resolveDateStr(q.timestamp || q.updatedAt, q.data, getLocalDateStr);
      if (!dateStr) continue;
      if (!byDate[dateStr]) byDate[dateStr] = { total: 0, hits: 0, seconds: 0 };
      byDate[dateStr].total += 1;
      if (q.hit) byDate[dateStr].hits += 1;
      byDate[dateStr].seconds += dur;
    }
  }

  return { byDate, totalQuestionSeconds, totalQuestionsCount };
}

/**
 * Calcula totais globais de teoria + questões para o cabeçalho do heatmap.
 */
export function computeHeatmapSummary(studyHistory, caveiraQuestions, getLocalDateStr = defaultGetLocalDateStr) {
  const totalTheoryMinutes = Object.values(studyHistory || {}).reduce((acc, val) => {
    const n = Number(val);
    return acc + (Number.isFinite(n) && n > 0 ? n : 0);
  }, 0);

  const { byDate, totalQuestionSeconds, totalQuestionsCount } = aggregateCaveiraQuestionsByDate(
    caveiraQuestions,
    getLocalDateStr
  );

  const rawCombinedMinutes = totalTheoryMinutes + totalQuestionSeconds / 60;
  const totalCombinedMinutes = rawCombinedMinutes > 0 ? Math.max(1, Math.round(rawCombinedMinutes)) : 0;
  const totalQuestionMinutesDisplay =
    totalQuestionSeconds > 0 ? Math.max(1, Math.round(totalQuestionSeconds / 60)) : 0;

  return {
    byDate,
    totalTheoryMinutes: Math.round(totalTheoryMinutes),
    totalQuestionSeconds,
    totalQuestionMinutesDisplay,
    totalCombinedMinutes,
    totalQuestionsCount,
  };
}

/**
 * Calcula métricas de um único dia do heatmap (teoria + questões).
 */
export function computeHeatmapDayMetrics(theoryMinutesRaw, qDay) {
  const theoryMinutes = Math.max(0, Number(theoryMinutesRaw) || 0);
  const qTotal = Math.max(0, Number(qDay?.total) || 0);
  const qHits = Math.max(0, Number(qDay?.hits) || 0);
  const qSeconds = safeNonNegativeSeconds(qDay?.seconds);

  const hasQuestionTime = qSeconds > 0;
  const questionMinutes = hasQuestionTime ? Math.max(1, Math.round(qSeconds / 60)) : 0;
  const rawTotalMinutes = theoryMinutes + qSeconds / 60;
  const totalMinutes = rawTotalMinutes > 0 ? Math.max(1, Math.round(rawTotalMinutes)) : 0;
  const effectiveLoad = theoryMinutes + (hasQuestionTime ? qSeconds / 60 : qTotal * 2);
  const qAccPct = qTotal > 0 ? Math.round((qHits / qTotal) * 100) : 0;

  return {
    theoryMinutes: Math.round(theoryMinutes),
    questionMinutes,
    totalMinutes,
    effectiveLoad,
    qTotal,
    qHits,
    qAccPct,
    hasQuestionTime,
  };
}
