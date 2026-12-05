// Helpers puros para mesclagem por cartão das revisões FSRS/progressivas e transparência de origem/agendamento.

function toLocalDateStrFromIso(rawTs) {
  if (!rawTs) return '';
  if (typeof rawTs === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawTs.trim())) {
    return rawTs.trim();
  }
  const d = new Date(rawTs);
  if (Number.isNaN(d.getTime())) return '';
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60 * 1000);
  return local.toISOString().split('T')[0];
}

function formatBrShortDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

function diffDaysBetweenLocalDateStrs(earlierStr, laterStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(earlierStr || '') || !/^\d{4}-\d{2}-\d{2}$/.test(laterStr || '')) {
    return 0;
  }
  const [y1, m1, d1] = earlierStr.split('-').map(Number);
  const [y2, m2, d2] = laterStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

function parseTsMs(raw) {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function extractCaveiraQuestionIdFromReview(rev) {
  if (!rev || typeof rev !== 'object') return '';
  const match =
    String(rev.caveiraQuestionId || '').match(/Q\d+/i) ||
    String(rev.id || '').match(/Q\d+/i) ||
    String(rev.topicName || '').match(/Q\d+/i);
  if (match) return match[0].toUpperCase();
  if (rev.caveiraQuestionId) return String(rev.caveiraQuestionId).trim().toUpperCase();
  if (String(rev.id || '').startsWith('rev_caveira_')) {
    return String(rev.id).slice('rev_caveira_'.length).trim().toUpperCase();
  }
  return '';
}

export function getCanonicalReviewMergeKey(rev) {
  if (!rev || typeof rev !== 'object') return '';
  const qId = extractCaveiraQuestionIdFromReview(rev);
  if (qId) return `caveira:${qId}`;
  return String(rev.id || rev.topicName || '');
}

function mergeRicherQuestionData(baseData = {}, otherData = {}) {
  if (!baseData && !otherData) return undefined;
  const base = baseData && typeof baseData === 'object' ? baseData : {};
  const other = otherData && typeof otherData === 'object' ? otherData : {};

  const pickLonger = (a, b) => {
    const sa = typeof a === 'string' ? a : '';
    const sb = typeof b === 'string' ? b : '';
    return sb.length > sa.length ? sb : sa;
  };
  const mergeImgs = (a, b) => {
    const arrA = Array.isArray(a) ? a : [];
    const arrB = Array.isArray(b) ? b : [];
    if (arrA.length === 0) return arrB;
    if (arrB.length === 0) return arrA;
    return Array.from(new Set([...arrA, ...arrB]));
  };

  return {
    ...other,
    ...base,
    teacherComment: pickLonger(base.teacherComment, other.teacherComment),
    teacherCommentHtml: pickLonger(base.teacherCommentHtml, other.teacherCommentHtml),
    supportingContent: pickLonger(base.supportingContent, other.supportingContent),
    supportingHtml: pickLonger(base.supportingHtml, other.supportingHtml),
    userNote: base.userNote || other.userNote || '',
    supportingImages: mergeImgs(base.supportingImages, other.supportingImages),
    contentImages: mergeImgs(base.contentImages, other.contentImages),
    teacherCommentImages: mergeImgs(base.teacherCommentImages, other.teacherCommentImages),
  };
}

function pickProgressedReviewCard(cardA, cardB, todayStr = '') {
  if (!cardA) return cardB;
  if (!cardB) return cardA;

  const revTsA = parseTsMs(cardA.lastReviewDate);
  const revTsB = parseTsMs(cardB.lastReviewDate);

  let winner = cardA;
  let loser = cardB;

  if (revTsB !== revTsA) {
    if (revTsB > revTsA) {
      winner = cardB;
      loser = cardA;
    }
  } else {
    const updA = Number(cardA.updatedAt) || 0;
    const updB = Number(cardB.updatedAt) || 0;
    if (updB !== updA) {
      if (updB > updA) {
        winner = cardB;
        loser = cardA;
      }
    } else {
      const nextA = String(cardA.nextDateStr || '');
      const nextB = String(cardB.nextDateStr || '');
      if (nextB !== nextA) {
        if (nextB > nextA) {
          winner = cardB;
          loser = cardA;
        }
      } else {
        const scoreA = (Number(cardA.interval) || 0) + (Number(cardA.stability) || 0);
        const scoreB = (Number(cardB.interval) || 0) + (Number(cardB.stability) || 0);
        if (scoreB > scoreA) {
          winner = cardB;
          loser = cardA;
        } else if (todayStr && cardB.manuallyAdvancedDate === todayStr && cardA.manuallyAdvancedDate !== todayStr) {
          winner = cardB;
          loser = cardA;
        }
      }
    }
  }

  const mergedQData = mergeRicherQuestionData(winner.questionData, loser.questionData);
  return {
    ...loser,
    ...winner,
    ...(mergedQData ? { questionData: mergedQData } : {}),
  };
}

/**
 * Mescla cartões FSRS (`reviews`) cartão por cartão, preservando sempre o estado mais avançado
 * (última revisão concluída mais recente) e impedindo ressurreição de cartões descartados.
 */
export function mergeFsrsReviewsPerCard(
  remoteReviews = [],
  localReviews = [],
  { dismissedQuestionIds = [], todayStr = '' } = {}
) {
  const dismissedSet = new Set(
    (Array.isArray(dismissedQuestionIds) ? dismissedQuestionIds : [])
      .map((id) => String(id || '').trim().toUpperCase())
      .filter(Boolean)
  );
  const map = new Map();

  const ingest = (list) => {
    for (const rev of Array.isArray(list) ? list : []) {
      if (!rev || typeof rev !== 'object') continue;
      const key = getCanonicalReviewMergeKey(rev);
      if (!key) continue;

      const qId = extractCaveiraQuestionIdFromReview(rev);
      if (qId && dismissedSet.has(qId) && !rev.lastReviewDate) {
        continue;
      }

      if (!map.has(key)) {
        map.set(key, rev);
      } else {
        map.set(key, pickProgressedReviewCard(map.get(key), rev, todayStr));
      }
    }
  };

  ingest(remoteReviews);
  ingest(localReviews);

  return Array.from(map.values());
}

/**
 * Mescla revisões progressivas (`progressiveReviews`) cartão por cartão,
 * mantendo o maior histórico/nível e atualização mais recente.
 */
export function mergeProgressiveReviewsPerCard(remoteList = [], localList = []) {
  const map = new Map();
  const ingest = (list) => {
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || typeof item !== 'object') continue;
      const key = String(item.seriesKey || item.id || '');
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, item);
        continue;
      }
      const prev = map.get(key);
      const histA = Array.isArray(prev.history) ? prev.history.length : 0;
      const histB = Array.isArray(item.history) ? item.history.length : 0;
      const updA = Number(prev.updatedAt) || 0;
      const updB = Number(item.updatedAt) || 0;
      const lastA = String(prev.lastReviewDate || '');
      const lastB = String(item.lastReviewDate || '');
      const nextA = String(prev.nextDateStr || '');
      const nextB = String(item.nextDateStr || '');

      let takeIncoming = false;
      if (histB !== histA) takeIncoming = histB > histA;
      else if (updB !== updA) takeIncoming = updB > updA;
      else if (lastB !== lastA) takeIncoming = lastB > lastA;
      else if (nextB !== nextA) takeIncoming = nextB > nextA;

      if (takeIncoming) map.set(key, item);
    }
  };

  ingest(remoteList);
  ingest(localList);

  return Array.from(map.values());
}

/**
 * Monta o selo transparente de origem e agendamento exibido no cartão de Revisão FSRS.
 */
export function buildReviewOriginBadgeInfo(review = {}, qData = {}, todayStr = '') {
  if (!review || typeof review !== 'object') return null;

  const attempts = Array.isArray(qData?.attempts) ? qData.attempts : [];
  const latestAttemptTs = attempts.length > 0 ? attempts[attempts.length - 1]?.timestamp : null;
  const answeredDateStr = toLocalDateStrFromIso(latestAttemptTs || qData?.timestamp || review.createdAt);
  const lastRevDateStr = toLocalDateStrFromIso(review.lastReviewDate);
  const dueDateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(review.nextDateStr || ''))
    ? String(review.nextDateStr)
    : '';

  const overdueDays =
    dueDateStr && todayStr && dueDateStr < todayStr
      ? diffDaysBetweenLocalDateStrs(dueDateStr, todayStr)
      : 0;

  const answeredBr = formatBrShortDate(answeredDateStr);
  const lastRevBr = formatBrShortDate(lastRevDateStr);
  const dueBr = formatBrShortDate(dueDateStr);

  if (review.manuallyAdvancedDate && todayStr && review.manuallyAdvancedDate === todayStr) {
    return {
      label: 'Adiantada p/ hoje',
      tone: 'sky',
      tooltip: answeredBr
        ? `Respondida em ${answeredBr} e adiantada manualmente para hoje.`
        : 'Revisão adiantada manualmente para hoje.',
    };
  }

  if (overdueDays > 0) {
    return {
      label: `Atrasada ${overdueDays}d · Agendada p/ ${dueBr}`,
      tone: 'amber',
      tooltip: answeredBr
        ? `Respondida em ${answeredBr}. Prevista para ${dueBr} (${overdueDays} dia(s) de atraso).`
        : `Prevista para ${dueBr} (${overdueDays} dia(s) de atraso).`,
    };
  }

  if (lastRevDateStr && dueDateStr) {
    return {
      label: `Última rev. ${lastRevBr} · Agendada p/ ${dueBr}`,
      tone: 'slate',
      tooltip: `Última revisão concluída em ${lastRevBr}. Próxima agendada para ${dueBr}.`,
    };
  }

  if (answeredDateStr && dueDateStr) {
    return {
      label: `Respondida em ${answeredBr} · Agendada p/ ${dueBr}`,
      tone: 'slate',
      tooltip: `Questão registrada em ${answeredBr} e agendada para ${dueBr}.`,
    };
  }

  if (dueDateStr) {
    return {
      label: `Agendada p/ ${dueBr}`,
      tone: 'slate',
      tooltip: `Revisão agendada para ${dueBr}.`,
    };
  }

  return null;
}
