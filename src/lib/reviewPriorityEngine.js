import { normalizeCourseLookupKey } from './courseIndexParser.js';
import {
  PROGRESSIVE_REVIEW_TARGET,
  MAX_PROGRESSIVE_REVIEW_TARGET,
  FIRST_REVIEW_DIFFICULTY_ID,
  addDaysToLocalDateStr,
} from './lessonMastery.js';
import {
  isFullSimuladoRecord,
  normalizeSimuladoSubjectLabel,
  getExamListFromIntel,
} from './simuladoTopicsAnalytics.js';

const DEFAULT_WEAK_SIMULADO_THRESHOLD = 0.65;
const MAX_SIMULADO_REINFORCEMENT_PER_SYNC = 2;
export const MAX_DAILY_PROGRESSIVE_REVIEWS = 3;

function toFiniteNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function daysBetweenDateStr(earlierStr, laterStr) {
  if (!earlierStr || !laterStr) return 0;
  const a = new Date(`${earlierStr}T00:00:00`);
  const b = new Date(`${laterStr}T00:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

function buildTokenSet(str) {
  const norm = normalizeCourseLookupKey(str);
  if (!norm) return new Set();
  return new Set(
    norm
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 3)
  );
}

function tokenOverlapScore(aStr, bStr) {
  const aKey = normalizeCourseLookupKey(aStr);
  const bKey = normalizeCourseLookupKey(bStr);
  if (!aKey || !bKey) return 0;
  if (aKey === bKey) return 1;
  if (aKey.includes(bKey) || bKey.includes(aKey)) return 0.9;
  const aTokens = buildTokenSet(aKey);
  const bTokens = buildTokenSet(bKey);
  if (aTokens.size === 0 || bTokens.size === 0) return 0;
  let hits = 0;
  for (const t of aTokens) {
    if (bTokens.has(t)) hits += 1;
  }
  return hits / Math.max(aTokens.size, bTokens.size);
}

/**
 * Extrai um índice de todas as matérias e tópicos cuja teoria já foi assistida (completed > 0).
 * Tópicos com completed === 0 são estritamente excluídos para que o sistema nunca agende
 * revisões de simulado para assuntos ainda não estudados na teoria.
 */
export function extractWatchedTheoryIndex(subjects = []) {
  const list = Array.isArray(subjects)
    ? subjects
    : subjects && typeof subjects === 'object'
      ? Object.values(subjects)
      : [];
  const watchedTopics = [];
  const watchedSubjectsByKey = new Map();
  const watchedSubjectsById = new Map();

  for (const subj of list) {
    if (!subj || typeof subj !== 'object') continue;
    const subjectId = subj.id || subj.subjectId || '';
    const subjectName = subj.name || subj.subjectName || '';
    const subjectKey = normalizeCourseLookupKey(normalizeSimuladoSubjectLabel(subjectName) || subjectName);
    const rawSubjectKey = normalizeCourseLookupKey(subjectName);
    const topics = Array.isArray(subj.topics) ? subj.topics : [];

    const subjWatchedTopics = [];
    for (const topic of topics) {
      if (!topic || typeof topic !== 'object') continue;
      const completed = toFiniteNumber(topic.completed, 0);
      if (completed <= 0) continue;
      const topicName = topic.name || topic.title || '';
      const entry = {
        subjectId,
        subjectName,
        subjectKey,
        topicId: topic.id || '',
        topicName,
        topicKey: normalizeCourseLookupKey(topicName),
        completed,
        total: toFiniteNumber(topic.total, 0),
      };
      watchedTopics.push(entry);
      subjWatchedTopics.push(entry);
    }

    // Fallback apenas se a matéria não tiver array de tópicos definido
    const hasTopicArray = topics.length > 0;
    const subjectHasWatched = hasTopicArray
      ? subjWatchedTopics.length > 0
      : toFiniteNumber(subj.completed ?? subj.completedClasses, 0) > 0;

    if (subjectHasWatched) {
      const info = {
        subjectId,
        subjectName,
        subjectKey,
        watchedTopics: subjWatchedTopics,
      };
      if (subjectId) watchedSubjectsById.set(String(subjectId), info);
      if (subjectKey) watchedSubjectsByKey.set(subjectKey, info);
      if (rawSubjectKey && rawSubjectKey !== subjectKey) {
        watchedSubjectsByKey.set(rawSubjectKey, info);
      }
    }
  }

  return {
    watchedTopics,
    watchedSubjectsByKey,
    watchedSubjectsById,
    isTopicWatched(subjectIdOrName, topicName) {
      const topicKey = normalizeCourseLookupKey(topicName);
      if (!topicKey) return false;
      const subjNorm = normalizeCourseLookupKey(
        normalizeSimuladoSubjectLabel(String(subjectIdOrName || '')) || String(subjectIdOrName || '')
      );
      let best = 0;
      for (const wt of watchedTopics) {
        if (subjectIdOrName) {
          const sameId = wt.subjectId && String(wt.subjectId) === String(subjectIdOrName);
          const sameSubj = subjNorm && (wt.subjectKey === subjNorm || tokenOverlapScore(wt.subjectName, String(subjectIdOrName)) >= 0.6);
          if (!sameId && !sameSubj) continue;
        }
        const score = tokenOverlapScore(wt.topicName, topicName);
        if (score > best) best = score;
      }
      return best >= 0.55;
    },
    findBestWatchedTopic(subjectIdOrName, topicName = '') {
      const subjNorm = normalizeCourseLookupKey(
        normalizeSimuladoSubjectLabel(String(subjectIdOrName || '')) || String(subjectIdOrName || '')
      );
      const candidates = watchedTopics.filter((wt) => {
        if (!subjectIdOrName) return true;
        if (wt.subjectId && String(wt.subjectId) === String(subjectIdOrName)) return true;
        return subjNorm && (wt.subjectKey === subjNorm || tokenOverlapScore(wt.subjectName, String(subjectIdOrName)) >= 0.6);
      });
      if (candidates.length === 0) return null;
      if (!topicName) return candidates[0];

      let bestEntry = null;
      let bestScore = 0;
      for (const c of candidates) {
        const s = tokenOverlapScore(c.topicName, topicName);
        if (s > bestScore) {
          bestScore = s;
          bestEntry = c;
        }
      }
      return bestScore >= 0.5 ? bestEntry : null;
    },
    findWatchedSubject(subjectIdOrName) {
      if (!subjectIdOrName) return null;
      const byId = watchedSubjectsById.get(String(subjectIdOrName));
      if (byId) return byId;
      const subjNorm = normalizeCourseLookupKey(
        normalizeSimuladoSubjectLabel(String(subjectIdOrName)) || String(subjectIdOrName)
      );
      if (watchedSubjectsByKey.has(subjNorm)) return watchedSubjectsByKey.get(subjNorm);
      for (const [k, info] of watchedSubjectsByKey.entries()) {
        if (tokenOverlapScore(k, subjNorm) >= 0.6) return info;
      }
      return null;
    },
  };
}

/**
 * Calcula fraquezas de simulados (nota baixa em matéria ou tópico específico),
 * filtrando ESTRITAMENTE para retornar apenas itens cuja teoria já foi assistida (completed > 0).
 */
export function computeSimuladoWeaknesses({
  simulados = [],
  simuladoTopicsIntel = null,
  subjects = [],
  threshold = DEFAULT_WEAK_SIMULADO_THRESHOLD,
} = {}) {
  const watchedIndex = extractWatchedTheoryIndex(subjects);
  const subjectStats = new Map();
  const topicStats = new Map();

  // 1. Agregar desempenho por matéria dos simulados completos
  const fullSimulados = (Array.isArray(simulados) ? simulados : []).filter((s) =>
    isFullSimuladoRecord(s)
  );
  // Ordenar do mais recente para o mais antigo para dar mais peso aos últimos simulados
  const recentSimulados = fullSimulados.slice(-6);

  for (const sim of recentSimulados) {
    const scores = sim?.subjectScores;
    if (!scores || typeof scores !== 'object') continue;
    const entries = Array.isArray(scores)
      ? scores.map((item) => [
          item?.name || item?.subject || item?.subjectName || item?.materia || '',
          item,
        ])
      : Object.entries(scores);

    for (const [rawLabel, scoreVal] of entries) {
      if (!rawLabel) continue;
      const normalizedLabel = normalizeSimuladoSubjectLabel(rawLabel) || rawLabel;
      const key = normalizeCourseLookupKey(normalizedLabel);
      if (!key) continue;

      let pct = null;
      if (typeof scoreVal === 'number' && Number.isFinite(scoreVal)) {
        // subjectScores pode vir 0..100 ou 0..1
        pct = scoreVal > 1 ? scoreVal / 100 : scoreVal;
      } else if (scoreVal && typeof scoreVal === 'object') {
        const hits = toFiniteNumber(scoreVal.acertos ?? scoreVal.hits ?? scoreVal.score, NaN);
        const total = toFiniteNumber(scoreVal.total ?? scoreVal.questoes, NaN);
        if (Number.isFinite(hits) && Number.isFinite(total) && total > 0) {
          pct = hits / total;
        } else if (Number.isFinite(toFiniteNumber(scoreVal.pct ?? scoreVal.percent, NaN))) {
          const p = toFiniteNumber(scoreVal.pct ?? scoreVal.percent, 0);
          pct = p > 1 ? p / 100 : p;
        }
      }
      if (pct === null || !Number.isFinite(pct)) continue;

      const prev = subjectStats.get(key) || {
        subjectLabel: normalizedLabel,
        subjectKey: key,
        sumPct: 0,
        count: 0,
      };
      prev.sumPct += Math.max(0, Math.min(1, pct));
      prev.count += 1;
      subjectStats.set(key, prev);
    }
  }

  // 2. Agregar desempenho por tópico/assunto do simuladoTopicsIntel (quando disponível)
  const intelExams = getExamListFromIntel(simuladoTopicsIntel);
  const subtopicCatalog = simuladoTopicsIntel?.subtopicCatalog || {};
  for (const exam of intelExams.slice(-6)) {
    // Suporte a formato compacto version:2 (subtopicTuples + subtopicCatalog)
    if (Array.isArray(exam?.subtopicTuples)) {
      for (const tuple of exam.subtopicTuples) {
        if (!Array.isArray(tuple) || tuple.length < 3) continue;
        const [subKey, rawTotal, rawHits] = tuple;
        const cat = subtopicCatalog[subKey];
        if (!Array.isArray(cat)) continue;
        const [rawSubj, parentTopic, subName] = cat;
        const total = toFiniteNumber(rawTotal, 0);
        const hits = toFiniteNumber(rawHits, NaN);
        if (total <= 0 || !Number.isFinite(hits)) continue;
        const topicName = parentTopic || subName || '';
        if (!topicName) continue;
        const subjLabel = normalizeSimuladoSubjectLabel(rawSubj) || rawSubj;
        const tKey = `${normalizeCourseLookupKey(subjLabel)}::${normalizeCourseLookupKey(topicName)}`;
        const prev = topicStats.get(tKey) || {
          subjectLabel: subjLabel,
          topicName,
          sumPct: 0,
          count: 0,
        };
        prev.sumPct += Math.max(0, Math.min(1, hits / total));
        prev.count += 1;
        topicStats.set(tKey, prev);
      }
    }

    const items = Array.isArray(exam?.topics)
      ? exam.topics
      : Array.isArray(exam?.items)
        ? exam.items
        : Array.isArray(exam?.questions)
          ? exam.questions
          : [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const rawSubj = item.subject || item.materia || item.discipline || '';
      const rawTopic = item.topic || item.assunto || item.subtopic || '';
      if (!rawTopic) continue;
      const subjLabel = normalizeSimuladoSubjectLabel(rawSubj) || rawSubj;
      const tKey = `${normalizeCourseLookupKey(subjLabel)}::${normalizeCourseLookupKey(rawTopic)}`;

      let pct = null;
      const hits = toFiniteNumber(item.acertos ?? item.hits ?? item.correct, NaN);
      const total = toFiniteNumber(item.total ?? item.questions ?? item.count, NaN);
      if (Number.isFinite(hits) && Number.isFinite(total) && total > 0) {
        pct = hits / total;
      } else if (typeof item.isCorrect === 'boolean') {
        pct = item.isCorrect ? 1 : 0;
      } else if (Number.isFinite(toFiniteNumber(item.pct ?? item.accuracy, NaN))) {
        const p = toFiniteNumber(item.pct ?? item.accuracy, 0);
        pct = p > 1 ? p / 100 : p;
      }
      if (pct === null || !Number.isFinite(pct)) continue;

      const prev = topicStats.get(tKey) || {
        subjectLabel: subjLabel,
        topicName: rawTopic,
        sumPct: 0,
        count: 0,
      };
      prev.sumPct += Math.max(0, Math.min(1, pct));
      prev.count += 1;
      topicStats.set(tKey, prev);
    }
  }

  const weakSubjects = [];
  const weakSubjectsMap = new Map();
  for (const stat of subjectStats.values()) {
    const avgPct = stat.count > 0 ? stat.sumPct / stat.count : 1;
    if (avgPct >= threshold) continue;

    // REGRA CRÍTICA: só entra se o aluno tiver assistido teoria dessa matéria (completed > 0)
    const watchedSubj = watchedIndex.findWatchedSubject(stat.subjectLabel);
    if (!watchedSubj) continue;

    const entry = {
      subjectId: watchedSubj.subjectId,
      subjectName: watchedSubj.subjectName || stat.subjectLabel,
      subjectKey: watchedSubj.subjectKey || stat.subjectKey,
      avgAccuracy: Number(avgPct.toFixed(3)),
      samples: stat.count,
      watchedTopicsCount: watchedSubj.watchedTopics.length,
      severity: Math.round((1 - avgPct) * 100),
    };
    weakSubjects.push(entry);
    weakSubjectsMap.set(entry.subjectKey, entry);
    if (entry.subjectId) weakSubjectsMap.set(String(entry.subjectId), entry);
  }

  const weakTopics = [];
  const weakTopicsMap = new Map();
  for (const stat of topicStats.values()) {
    const avgPct = stat.count > 0 ? stat.sumPct / stat.count : 1;
    if (avgPct >= threshold) continue;

    // REGRA CRÍTICA: só entra se a teoria DESSE assunto específico tiver completed > 0
    const watchedTopic = watchedIndex.findBestWatchedTopic(stat.subjectLabel, stat.topicName);
    if (!watchedTopic || watchedTopic.completed <= 0) continue;

    const entry = {
      subjectId: watchedTopic.subjectId,
      subjectName: watchedTopic.subjectName || stat.subjectLabel,
      subjectKey: watchedTopic.subjectKey,
      topicId: watchedTopic.topicId,
      topicName: watchedTopic.topicName,
      topicKey: watchedTopic.topicKey,
      avgAccuracy: Number(avgPct.toFixed(3)),
      samples: stat.count,
      severity: Math.round((1 - avgPct) * 100),
    };
    weakTopics.push(entry);
    weakTopicsMap.set(`${entry.subjectId || entry.subjectKey}::${entry.topicKey}`, entry);
  }

  weakSubjects.sort((a, b) => a.avgAccuracy - b.avgAccuracy);
  weakTopics.sort((a, b) => a.avgAccuracy - b.avgAccuracy);

  return {
    weakSubjects,
    weakTopics,
    weakSubjectsMap,
    weakTopicsMap,
    watchedIndex,
  };
}

/**
 * Calcula a quantidade adaptativa de questões para a próxima revisão progressiva
 * com base na precisão (última ou histórica) e fraqueza em simulados:
 * - >= 85%: 3 questões (padrão, 3/3 para subir)
 * - 70% .. 84%: 4 questões (4/4 para subir)
 * - < 70%: 5 questões (teto máximo, >= 80% = 4/5 para subir)
 * - Bônus de +1 (respeitando teto de 5) se o tópico/matéria estiver fraco em simulado (com teoria assistida).
 */
export function computeAdaptiveReviewQuestionCount(accuracy, { hasSimuladoWeakness = false } = {}) {
  const acc = Number.isFinite(Number(accuracy)) ? Number(accuracy) : 1;
  let baseCount = PROGRESSIVE_REVIEW_TARGET; // 3
  if (acc < 0.7) {
    baseCount = MAX_PROGRESSIVE_REVIEW_TARGET; // 5
  } else if (acc < 0.85) {
    baseCount = 4;
  }
  if (hasSimuladoWeakness) {
    baseCount = Math.min(MAX_PROGRESSIVE_REVIEW_TARGET, baseCount + 1);
  }
  return baseCount;
}

/**
 * Pontua a prioridade de uma revisão progressiva (maior score = aparece primeiro na fila).
 */
export function computeProgressiveReviewPriority(
  progRev,
  { todayStr = '', simuladoWeaknesses = null } = {}
) {
  if (!progRev || typeof progRev !== 'object') {
    return { score: 0, reasons: [], hasSimuladoWeakness: false, adaptiveQuestions: PROGRESSIVE_REVIEW_TARGET };
  }

  const reasons = [];
  let score = 0;

  // 1. Dificuldade na fixação/última revisão (ex: 6/10 = 0.6 -> +40 pts vs 9/10 = 0.9 -> +10 pts)
  const lastPerf = Number.isFinite(Number(progRev.lastPerformance))
    ? Number(progRev.lastPerformance)
    : Number.isFinite(Number(progRev.fixationAccuracy))
      ? Number(progRev.fixationAccuracy)
      : null;

  if (lastPerf !== null) {
    const clamped = Math.max(0, Math.min(1, lastPerf));
    const deficitPts = Math.round((1 - clamped) * 100);
    score += deficitPts;
    if (clamped < 0.7) {
      reasons.push(`Desempenho baixo (${Math.round(clamped * 100)}%)`);
    } else if (clamped < 0.85) {
      reasons.push(`Atenção (${Math.round(clamped * 100)}%)`);
    }
  } else {
    score += 20;
  }

  // 2. Atraso em dias (cada dia atrasado soma +12 pts, teto 60)
  const overdueDays = todayStr && progRev.nextDateStr
    ? Math.max(0, daysBetweenDateStr(progRev.nextDateStr, todayStr))
    : 0;
  if (overdueDays > 0) {
    score += Math.min(60, overdueDays * 12);
    reasons.push(`${overdueDays}d em atraso`);
  }

  // 3. Reforço por fraqueza em Simulados (apenas quando teoria foi assistida)
  let hasSimuladoWeakness = progRev.source === 'simulado_weakness';
  if (simuladoWeaknesses) {
    const subjKey = normalizeCourseLookupKey(
      normalizeSimuladoSubjectLabel(progRev.subjectName || '') || progRev.subjectName || ''
    );
    const topicKey = normalizeCourseLookupKey(progRev.topicName || progRev.lessonTitle || '');
    const weakTopic =
      simuladoWeaknesses.weakTopicsMap?.get(`${progRev.subjectId || subjKey}::${topicKey}`) ||
      simuladoWeaknesses.weakTopics?.find(
        (wt) =>
          (wt.subjectId && progRev.subjectId && String(wt.subjectId) === String(progRev.subjectId)) &&
          tokenOverlapScore(wt.topicName, progRev.topicName || progRev.lessonTitle || '') >= 0.6
      );
    const weakSubj =
      simuladoWeaknesses.weakSubjectsMap?.get(String(progRev.subjectId || '')) ||
      simuladoWeaknesses.weakSubjectsMap?.get(subjKey);

    if (weakTopic) {
      hasSimuladoWeakness = true;
      score += 35 + Math.round((1 - weakTopic.avgAccuracy) * 20);
      reasons.push('Reforço de Simulado (Assunto)');
    } else if (weakSubj) {
      hasSimuladoWeakness = true;
      score += 25 + Math.round((1 - weakSubj.avgAccuracy) * 20);
      reasons.push('Reforço de Simulado (Matéria)');
    }
  } else if (hasSimuladoWeakness) {
    score += 30;
    reasons.push('Reforço de Simulado');
  }

  // 4. Histórico de reprovações no nível
  const failCount = toFiniteNumber(progRev.consecutiveFails, 0);
  if (failCount > 0) {
    score += Math.min(30, failCount * 10);
  }

  const adaptiveFromPerf = computeAdaptiveReviewQuestionCount(
    lastPerf ?? 1,
    { hasSimuladoWeakness }
  );
  const adaptiveQuestions = adaptiveFromPerf;

  return {
    score,
    reasons,
    hasSimuladoWeakness,
    adaptiveQuestions,
  };
}

/**
 * Pontua a prioridade de uma revisão FSRS (cartão vencido).
 */
export function computeFsrsReviewPriority(
  review,
  { todayStr = '', simuladoWeaknesses = null } = {}
) {
  if (!review || typeof review !== 'object') return { score: 0, reasons: [] };

  let score = 0;
  const reasons = [];

  // Dificuldade do card FSRS (1..10)
  const difficulty = toFiniteNumber(review.difficulty, 5);
  score += Math.round(difficulty * 5);

  // Lapses / erros anteriores
  const lapses = toFiniteNumber(review.lapses, 0);
  if (lapses > 0) {
    score += Math.min(40, lapses * 15);
    reasons.push(`${lapses} lapso(s)`);
  }

  // Último rating baixo (Again=1, Hard=2)
  const lastRating = toFiniteNumber(review.lastRating, 0);
  if (lastRating === 1) {
    score += 35;
    reasons.push('Errou na última');
  } else if (lastRating === 2) {
    score += 18;
    reasons.push('Marcada como Difícil');
  }

  // Atraso em dias
  const nextDate = review.nextDateStr || review.nextReviewDate || review.dueDateStr || '';
  const overdueDays = todayStr && nextDate ? Math.max(0, daysBetweenDateStr(nextDate, todayStr)) : 0;
  if (overdueDays > 0) {
    score += Math.min(50, overdueDays * 10);
  }

  // Fraqueza de simulado na mesma matéria/assunto
  if (simuladoWeaknesses) {
    const subjName = review.subjectName || review.subject || '';
    const subjKey = normalizeCourseLookupKey(normalizeSimuladoSubjectLabel(subjName) || subjName);
    const weakSubj =
      simuladoWeaknesses.weakSubjectsMap?.get(String(review.subjectId || '')) ||
      simuladoWeaknesses.weakSubjectsMap?.get(subjKey);
    if (weakSubj) {
      score += 25;
      reasons.push('Matéria fraca em simulado');
    }
  }

  return { score, reasons };
}

/**
 * Gera novos cards de revisão progressiva para matérias/tópicos com baixo desempenho em simulados,
 * EXCLUSIVAMENTE para tópicos cuja teoria já foi assistida (completed > 0) e que ainda não têm
 * revisão ativa pendente hoje.
 */
export function buildSimuladoReinforcementReviews({
  simulados = [],
  simuladoTopicsIntel = null,
  subjects = [],
  existingProgressiveReviews = [],
  todayStr = '',
  maxNewPerSync = MAX_SIMULADO_REINFORCEMENT_PER_SYNC,
} = {}) {
  if (!todayStr) return [];
  const weaknesses = computeSimuladoWeaknesses({
    simulados,
    simuladoTopicsIntel,
    subjects,
  });

  const existingList = Array.isArray(existingProgressiveReviews) ? existingProgressiveReviews : [];
  const activeSimuladoCount = existingList.filter(
    (r) => r && !r.mastered && r.source === 'simulado_weakness'
  ).length;
  const remainingSimuladoBudget = Math.max(0, maxNewPerSync - activeSimuladoCount);
  if (remainingSimuladoBudget === 0) return [];

  const activeKeySet = new Set(
    existingList
      .filter((r) => r && !r.mastered)
      .map((r) => `${r.subjectId || ''}::${normalizeCourseLookupKey(r.topicName || r.lessonTitle || '')}`)
  );

  const created = [];

  // Prioridade 1: tópicos fracos específicos (com teoria assistida)
  for (const wt of weaknesses.weakTopics) {
    if (created.length >= remainingSimuladoBudget) break;
    const dedupKey = `${wt.subjectId || ''}::${wt.topicKey}`;
    if (activeKeySet.has(dedupKey)) continue;

    const targetQuestions = computeAdaptiveReviewQuestionCount(wt.avgAccuracy, {
      hasSimuladoWeakness: true,
    });
    created.push({
      id: `prog_sim_${wt.subjectId || 'subj'}_${wt.topicId || wt.topicKey}_${todayStr}`,
      subjectId: wt.subjectId,
      subjectName: wt.subjectName,
      topicId: wt.topicId || null,
      topicName: wt.topicName,
      lessonTitle: wt.topicName,
      courseName: '',
      currentDifficultyId: FIRST_REVIEW_DIFFICULTY_ID,
      targetQuestions,
      mastered: false,
      stability: 1,
      difficulty: 6,
      interval: 1,
      nextDateStr: todayStr,
      lastReviewDate: null,
      lastPerformance: wt.avgAccuracy,
      fixationAccuracy: wt.avgAccuracy,
      consecutiveFails: 0,
      source: 'simulado_weakness',
      simuladoAccuracy: wt.avgAccuracy,
      history: [],
    });
    activeKeySet.add(dedupKey);
  }

  // Prioridade 2: matérias fracas em simulados -> pega 1º tópico já assistido da matéria
  for (const ws of weaknesses.weakSubjects) {
    if (created.length >= remainingSimuladoBudget) break;
    const watchedSubj = weaknesses.watchedIndex.findWatchedSubject(ws.subjectId || ws.subjectName);
    if (!watchedSubj || !Array.isArray(watchedSubj.watchedTopics) || watchedSubj.watchedTopics.length === 0) {
      continue;
    }
    const candidateTopic = watchedSubj.watchedTopics.find(
      (t) => !activeKeySet.has(`${t.subjectId || ''}::${t.topicKey}`)
    );
    if (!candidateTopic) continue;

    const targetQuestions = computeAdaptiveReviewQuestionCount(ws.avgAccuracy, {
      hasSimuladoWeakness: true,
    });
    created.push({
      id: `prog_sim_${candidateTopic.subjectId || 'subj'}_${candidateTopic.topicId || candidateTopic.topicKey}_${todayStr}`,
      subjectId: candidateTopic.subjectId,
      subjectName: candidateTopic.subjectName,
      topicId: candidateTopic.topicId || null,
      topicName: candidateTopic.topicName,
      lessonTitle: candidateTopic.topicName,
      courseName: '',
      currentDifficultyId: FIRST_REVIEW_DIFFICULTY_ID,
      targetQuestions,
      mastered: false,
      stability: 1,
      difficulty: 6,
      interval: 1,
      nextDateStr: todayStr,
      lastReviewDate: null,
      lastPerformance: ws.avgAccuracy,
      fixationAccuracy: ws.avgAccuracy,
      consecutiveFails: 0,
      source: 'simulado_weakness',
      simuladoAccuracy: ws.avgAccuracy,
      history: [],
    });
    activeKeySet.add(`${candidateTopic.subjectId || ''}::${candidateTopic.topicKey}`);
  }

  return created;
}

/**
 * Conta quantas revisões progressivas tiveram pelo menos uma conclusão registrada hoje em `history`.
 * Não usa `lastReviewDate` sozinho porque fixações recém-criadas iniciam com `history: []`.
 */
export function countProgressiveReviewsCompletedToday(progressiveReviews = [], todayStr = '') {
  if (!todayStr || !Array.isArray(progressiveReviews)) return 0;
  return progressiveReviews.filter(
    (r) => r && Array.isArray(r.history) && r.history.some((h) => h && h.date === todayStr)
  ).length;
}

/**
 * Seleciona até `maxDaily` revisões progressivas vencidas para hoje (priorizadas por dificuldade + simulados),
 * distribuindo o excedente para os próximos dias sem sobrecarregar a fila do dia.
 */
export function selectDailyCappedProgressiveReviews({
  progressiveReviews = [],
  todayStr = '',
  simulados = [],
  simuladoTopicsIntel = null,
  subjects = [],
  maxDaily = MAX_DAILY_PROGRESSIVE_REVIEWS,
} = {}) {
  const effectiveToday = todayStr || addDaysToLocalDateStr(new Date().toISOString().slice(0, 10), 0);
  const completedToday = countProgressiveReviewsCompletedToday(progressiveReviews, effectiveToday);
  const safeMax = Math.max(0, Number(maxDaily) || 0);
  const remainingSlots = Math.max(0, safeMax - completedToday);

  const allDue = (Array.isArray(progressiveReviews) ? progressiveReviews : []).filter(
    (p) => p && !p.mastered && p.nextDateStr && p.nextDateStr <= effectiveToday
  );

  const simuladoWeaknesses = computeSimuladoWeaknesses({
    simulados,
    simuladoTopicsIntel,
    subjects,
  });

  const sortedDue = allDue
    .map((p) => ({
      item: p,
      prio: computeProgressiveReviewPriority(p, {
        todayStr: effectiveToday,
        simuladoWeaknesses,
      }),
    }))
    .sort((a, b) => b.prio.score - a.prio.score)
    .map((entry) => entry.item);

  const activeDue = sortedDue.slice(0, remainingSlots);
  const deferredDue = sortedDue.slice(remainingSlots);

  return {
    activeDue,
    deferredDue,
    allDueCount: sortedDue.length,
    completedToday,
    remainingSlots,
    maxDaily: safeMax,
  };
}

/**
 * Retorna o status da trava de conclusão de aulas:
 * Enquanto houver revisões pendentes para hoje (FSRS ou Progressivas dentro da cota diária),
 * concluir nova aula é bloqueado.
 */
export function getPendingReviewsLockStatus({
  reviews = [],
  progressiveReviews = [],
  todayStr = '',
  simulados = [],
  simuladoTopicsIntel = null,
  subjects = [],
  maxDailyProgressive = MAX_DAILY_PROGRESSIVE_REVIEWS,
} = {}) {
  const effectiveToday = todayStr || addDaysToLocalDateStr(new Date().toISOString().slice(0, 10), 0);
  const dueFsrs = (Array.isArray(reviews) ? reviews : []).filter((r) => {
    if (!r) return false;
    const due = r.nextDateStr || r.nextReviewDate || r.dueDateStr;
    return due && due <= effectiveToday;
  });
  const capped = selectDailyCappedProgressiveReviews({
    progressiveReviews,
    todayStr: effectiveToday,
    simulados,
    simuladoTopicsIntel,
    subjects,
    maxDaily: maxDailyProgressive,
  });

  const dueFsrsCount = dueFsrs.length;
  const dueProgressiveCount = capped.activeDue.length;
  const deferredProgressiveCount = capped.deferredDue.length;
  const totalPendingCount = dueFsrsCount + dueProgressiveCount;
  const isLessonCompletionLocked = totalPendingCount > 0;

  return {
    isLessonCompletionLocked,
    dueFsrsCount,
    dueProgressiveCount,
    deferredProgressiveCount,
    totalPendingCount,
    reason: isLessonCompletionLocked
      ? `Conclua ${totalPendingCount} revisão(ões) pendente(s) antes de finalizar novas aulas.`
      : '',
  };
}

/**
 * Constrói o plano diário unificado (com limite de blocos progressivos/dia + todas FSRS vencidas)
 * retornando fila ordenada e contagens exatas de itens e questões.
 */
export function buildDailyUnifiedReviewPlan({
  reviews = [],
  progressiveReviews = [],
  todayStr = '',
  simulados = [],
  simuladoTopicsIntel = null,
  subjects = [],
  maxDailyProgressive = MAX_DAILY_PROGRESSIVE_REVIEWS,
} = {}) {
  const effectiveToday = todayStr || addDaysToLocalDateStr(new Date().toISOString().slice(0, 10), 0);
  const capped = selectDailyCappedProgressiveReviews({
    progressiveReviews,
    todayStr: effectiveToday,
    simulados,
    simuladoTopicsIntel,
    subjects,
    maxDaily: maxDailyProgressive,
  });

  const dueFsrs = (Array.isArray(reviews) ? reviews : []).filter((r) => {
    if (!r) return false;
    const due = r.nextDateStr || r.nextReviewDate || r.dueDateStr;
    return due && due <= effectiveToday;
  });

  const sortedQueue = sortUnifiedDueQueue({
    dueProgressiveReviews: capped.activeDue,
    dueFsrsReviews: dueFsrs,
    todayStr: effectiveToday,
    simulados,
    simuladoTopicsIntel,
    subjects,
  });

  const totalQuestionsEstimate = sortedQueue.reduce(
    (sum, e) => sum + (e.queueKind === 'progressive' ? (e.adaptiveQuestions || PROGRESSIVE_REVIEW_TARGET) : 1),
    0
  );

  return {
    sortedQueue,
    totalItemsCount: sortedQueue.length,
    dueProgressiveCount: capped.activeDue.length,
    deferredProgressiveCount: capped.deferredDue.length,
    completedProgressiveToday: capped.completedToday,
    dueFsrsCount: dueFsrs.length,
    totalQuestionsEstimate,
  };
}

/**
 * Unifica revisões progressivas vencidas e revisões FSRS vencidas em uma única fila priorizada.
 * Cada item tem `queueKind: 'progressive' | 'fsrs'`, `priorityScore`, `priorityReasons`.
 */
export function sortUnifiedDueQueue({
  dueProgressiveReviews = [],
  dueFsrsReviews = [],
  todayStr = '',
  simulados = [],
  simuladoTopicsIntel = null,
  subjects = [],
} = {}) {
  const simuladoWeaknesses = computeSimuladoWeaknesses({
    simulados,
    simuladoTopicsIntel,
    subjects,
  });

  const items = [];

  for (const progRev of Array.isArray(dueProgressiveReviews) ? dueProgressiveReviews : []) {
    if (!progRev) continue;
    const prio = computeProgressiveReviewPriority(progRev, {
      todayStr,
      simuladoWeaknesses,
    });
    items.push({
      queueKind: 'progressive',
      queueId: `prog:${progRev.id}`,
      priorityScore: prio.score,
      priorityReasons: prio.reasons,
      hasSimuladoWeakness: prio.hasSimuladoWeakness,
      adaptiveQuestions: prio.adaptiveQuestions,
      item: progRev,
    });
  }

  for (const fsrsRev of Array.isArray(dueFsrsReviews) ? dueFsrsReviews : []) {
    if (!fsrsRev) continue;
    const prio = computeFsrsReviewPriority(fsrsRev, {
      todayStr,
      simuladoWeaknesses,
    });
    items.push({
      queueKind: 'fsrs',
      queueId: `fsrs:${fsrsRev.id}`,
      priorityScore: prio.score,
      priorityReasons: prio.reasons,
      hasSimuladoWeakness: false,
      adaptiveQuestions: 1,
      item: fsrsRev,
    });
  }

  items.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    // Em empate, progressivas de aula vêm primeiro ou mantém ordem estável
    if (a.queueKind !== b.queueKind) return a.queueKind === 'progressive' ? -1 : 1;
    return 0;
  });

  return items;
}
