import { useSyncExternalStore } from 'react';
import {
  auditCuratedBatchWithGemini,
  buildLessonScopeKey,
  extractSubjectLessonProgress,
  filterQuestionsLocallyByScope,
  getAllowedQuestionIdsForScope,
  getBlockedOffTopicIdsForScope,
} from './curatedScopeAudit.js';
import { normalizeScopeGuardText } from '../../extensao-src/content/questionScopeGuard.js';

const CACHE_TTL_MS = 20 * 60 * 1000;
const MAX_CACHE_ENTRIES = 10;
const BG_COOLDOWN_MS = 3 * 60 * 1000;
const BG_DELAY_BETWEEN_JOBS_MS = 700;

const cacheMap = new Map(); // key -> { key, scopeKey, status, stage, result, error, promise, updatedAt, stageListeners }
const statusListeners = new Set();
const bgQueue = [];
let bgPumpRunning = false;
let authCooldownUntil = 0;

function notifyStatusListeners() {
  for (const listener of statusListeners) {
    try {
      listener();
    } catch {
      // ignore subscriber error
    }
  }
}

function isExtensionInstalledInDom() {
  return (
    typeof document !== 'undefined' &&
    document.documentElement?.getAttribute?.('data-qg-caveira-extension-installed') === 'true'
  );
}

function isFreshEntry(entry) {
  return Boolean(entry && entry.status === 'ready' && Date.now() - entry.updatedAt < CACHE_TTL_MS);
}

function evictOldestIfNeeded() {
  if (cacheMap.size <= MAX_CACHE_ENTRIES) return;
  let oldestKey = null;
  let oldestTs = Infinity;
  for (const [k, v] of cacheMap.entries()) {
    if (v.status === 'pending') continue;
    if ((v.updatedAt || 0) < oldestTs) {
      oldestTs = v.updatedAt || 0;
      oldestKey = k;
    }
  }
  if (oldestKey) cacheMap.delete(oldestKey);
}

export function buildPrefetchCacheKey(missionConfig = {}, { relax = false } = {}) {
  const subject = normalizeScopeGuardText(missionConfig.subjectName || '');
  const topic = normalizeScopeGuardText(missionConfig.topicName || missionConfig.title || '');
  const lessons = (Array.isArray(missionConfig.lessonNames) ? missionConfig.lessonNames : [])
    .map((l) => normalizeScopeGuardText(l))
    .filter(Boolean)
    .sort()
    .join(',');
  const beginner = missionConfig.curatedBeginnerMode !== false;
  const rawDiffs = Array.isArray(missionConfig.activeDifficultyIds) && missionConfig.activeDifficultyIds.length > 0
    ? missionConfig.activeDifficultyIds
    : (Array.isArray(missionConfig.difficultyIds) && missionConfig.difficultyIds.length > 0
      ? missionConfig.difficultyIds
      : [Number(missionConfig.baseDifficultyId) || (beginner ? 2 : 3)]);
  const diffs = Array.from(new Set(rawDiffs.map(Number).filter(Number.isFinite))).sort((a, b) => a - b).join(',');
  const minAcc = Number(missionConfig.minAccuracyPct) || 85;
  return `${subject}|${topic}|${lessons}|${diffs}|${beginner ? '1' : '0'}|${minAcc}|${relax ? '1' : '0'}`;
}

function filterOutExcludedFromResult(result, extraExcludeIds = []) {
  if (!result) return null;
  const excludeSet = new Set((extraExcludeIds || []).map((id) => String(id || '').trim().toUpperCase()).filter(Boolean));
  const questions = (Array.isArray(result.questions) ? result.questions : []).filter(
    (q) => q && !excludeSet.has(String(q.id || '').trim().toUpperCase())
  );
  const finalCebraspe = questions.filter((q) => {
    const b = String(q?.banca || '').toUpperCase();
    return b.includes('CEBRASPE') || b.includes('CESPE') || Number(q?.bancaId) === 5;
  }).length;
  return {
    ...result,
    questions,
    meta: {
      ...(result.meta || {}),
      selectedCount: questions.length,
      cebraspeCount: finalCebraspe,
      caveiraCount: questions.length - finalCebraspe,
    },
  };
}

function mergeBlockedQuestionsList(...lists) {
  const map = new Map();
  for (const list of lists) {
    for (const item of Array.isArray(list) ? list : []) {
      const id = String(item?.id || '').trim().toUpperCase();
      if (!id) continue;
      const prev = map.get(id);
      if (!prev || (!prev.question && item.question)) {
        map.set(id, {
          id,
          apiId: item.apiId || prev?.apiId || null,
          subtopic: item.subtopic || prev?.subtopic || '',
          subtopicPath: item.subtopicPath || prev?.subtopicPath || '',
          snippet: item.snippet || prev?.snippet || String(item.question?.content || item.question?.supportingContent || '').slice(0, 140),
          reason: item.reason || prev?.reason || 'Fora do escopo da aula',
          source: item.source || prev?.source || 'guard',
          question: item.question || prev?.question || null,
        });
      }
    }
  }
  return Array.from(map.values()).slice(0, 20);
}

async function executeCuratedPipeline(
  missionObj,
  {
    relax = false,
    extraExcludeIds = [],
    extraExcludeFingerprints = [],
    onStageChange = null,
    requestBatchImpl = null,
    auditBatchImpl = auditCuratedBatchWithGemini,
    storeState = null,
    entryRef = null,
  } = {}
) {
  const setStage = (stage) => {
    if (entryRef) entryRef.stage = stage;
    onStageChange?.(stage);
    if (entryRef?.stageListeners) {
      for (const cb of entryRef.stageListeners) {
        try {
          cb(stage);
        } catch {
          // ignore
        }
      }
    }
    notifyStatusListeners();
  };

  setStage('fetching');

  const resolvedStore = storeState || (await import('../store/useStore.js')).useStore.getState();
  const reqBatchImpl = requestBatchImpl || (await import('../hooks/useExtensionBridge.js')).requestCuratedFixationBatch;
  const storedQuestions = resolvedStore?.caveiraQuestions || [];
  const progress = extractSubjectLessonProgress(missionObj, resolvedStore?.subjects || {});
  const scopeKey = buildLessonScopeKey(
    missionObj.subjectName || '',
    missionObj.topicName || missionObj.title || ''
  );
  const blockedOffTopicIds = getBlockedOffTopicIdsForScope(scopeKey);
  const allowedQuestionIds = getAllowedQuestionIdsForScope(scopeKey);
  const allowedSet = new Set(allowedQuestionIds.map((id) => String(id).trim().toUpperCase()));

  const excludeIds = Array.from(
    new Set([
      ...(Array.isArray(missionObj.answeredQuestionIds) ? missionObj.answeredQuestionIds : []),
      ...(Array.isArray(storedQuestions) ? storedQuestions.map((q) => q?.id).filter(Boolean) : []),
      ...(Array.isArray(extraExcludeIds) ? extraExcludeIds : []),
      ...blockedOffTopicIds,
    ])
  ).filter((id) => !allowedSet.has(String(id || '').trim().toUpperCase()));

  const historyFingerprints = (Array.isArray(storedQuestions) ? storedQuestions : [])
    .slice(0, 500)
    .filter((q) => q && q.content)
    .map((q) => ({ content: q.content, alternatives: q.alternatives || [] }));
  const excludeFingerprints = [
    ...(Array.isArray(extraExcludeFingerprints) ? extraExcludeFingerprints : []),
    ...historyFingerprints,
  ];

  const diffIds = Array.isArray(missionObj.activeDifficultyIds) && missionObj.activeDifficultyIds.length > 0
    ? missionObj.activeDifficultyIds
    : (Array.isArray(missionObj.difficultyIds) && missionObj.difficultyIds.length > 0
      ? missionObj.difficultyIds
      : [Number(missionObj.baseDifficultyId) || 2]);

  const resp = await reqBatchImpl({
    subjectName: missionObj.subjectName || '',
    topicName: missionObj.topicName || '',
    lessonNames: missionObj.lessonNames || [],
    subtopics: missionObj.subtopics || [],
    rawIndexText: missionObj.rawIndexText || '',
    futureLessonTitles: progress.futureLessonTitles,
    futureLessonPhrases: progress.futureLessonPhrases,
    allowQuestionIds: allowedQuestionIds,
    difficultyIds: diffIds,
    targetCount: missionObj.targetCount || 10,
    beginnerMode: missionObj.curatedBeginnerMode !== false,
    minAccuracyPct: Number(missionObj.minAccuracyPct) || 85,
    excludeQuestionIds: excludeIds,
    excludeFingerprints,
    relaxAccuracy: relax,
  });

  if (!resp || !resp.ok) {
    return {
      ok: false,
      code: resp?.code || 'FETCH_ERROR',
      error: resp?.error || 'Não foi possível carregar questões curadas do Caveira.',
    };
  }

  const rawList = Array.isArray(resp.questions) ? resp.questions : [];
  const scopeContext = {
    topicName: missionObj.topicName || resp.scope?.focusLabel || '',
    title: missionObj.title || '',
    lessonNames: missionObj.lessonNames || [],
    rawIndexText: missionObj.rawIndexText || '',
    subtopics: missionObj.subtopics || [],
    futureLessonTitles: progress.futureLessonTitles,
    futureLessonPhrases: progress.futureLessonPhrases,
    allowQuestionIds: allowedQuestionIds,
  };

  const localFiltered = filterQuestionsLocallyByScope(
    rawList,
    scopeContext,
    blockedOffTopicIds,
    allowedQuestionIds
  );

  let aiAudit = { kept: localFiltered.kept, rejected: [], auditedByAi: false };
  if (localFiltered.kept.length > 0) {
    setStage('auditing');
    aiAudit = await auditBatchImpl(localFiltered.kept, {
      scopeKey,
      subjectName: missionObj.subjectName || '',
      topicName: missionObj.topicName || missionObj.title || '',
      lessonNames: missionObj.lessonNames || [],
      studiedLessonTitles: progress.studiedLessonTitles,
      futureLessonTitles: progress.futureLessonTitles,
    });
  }

  const finalList = Array.isArray(aiAudit.kept) ? aiAudit.kept : [];
  const extBlocked = Number(resp.meta?.contaminatedLocalCount) || 0;
  const totalBlocked = extBlocked + localFiltered.rejected.length + aiAudit.rejected.length;
  const mergedReasons = Array.from(
    new Set([
      ...(resp.meta?.contaminatedReasons || []),
      ...localFiltered.rejected.map((r) => r.reason),
      ...aiAudit.rejected.map((r) => r.reason),
    ].filter(Boolean))
  ).slice(0, 8);

  const blockedQuestions = mergeBlockedQuestionsList(
    localFiltered.rejected,
    aiAudit.rejected,
    resp.meta?.blockedQuestions || []
  );

  const finalCebraspe = finalList.filter((q) => {
    const b = String(q?.banca || '').toUpperCase();
    return b.includes('CEBRASPE') || b.includes('CESPE') || Number(q?.bancaId) === 5;
  }).length;

  return {
    ok: true,
    scopeKey,
    scope: resp.scope || null,
    questions: finalList,
    meta: {
      ...(resp.meta || {}),
      selectedCount: finalList.length,
      cebraspeCount: finalCebraspe,
      caveiraCount: finalList.length - finalCebraspe,
    },
    auditSummary: {
      blockedCount: totalBlocked,
      auditedByAi: Boolean(aiAudit.auditedByAi),
      reasons: mergedReasons,
      targetCount: Math.max(1, Number(missionObj.targetCount) || 10),
      deliveredCount: finalList.length,
    },
    blockedQuestions,
  };
}

async function runAndCacheEntry(key, missionObj, opts = {}) {
  const scopeKey = buildLessonScopeKey(missionObj.subjectName || '', missionObj.topicName || missionObj.title || '');
  const entry = {
    key,
    scopeKey,
    status: 'pending',
    stage: 'fetching',
    result: null,
    promise: null,
    updatedAt: Date.now(),
    stageListeners: new Set(),
  };
  if (opts.onStageChange) entry.stageListeners.add(opts.onStageChange);
  cacheMap.set(key, entry);
  notifyStatusListeners();

  const promise = executeCuratedPipeline(missionObj, { ...opts, entryRef: entry })
    .then((result) => {
      if (result?.ok) {
        entry.status = 'ready';
        entry.stage = 'ready';
        entry.result = result;
        entry.updatedAt = Date.now();
        evictOldestIfNeeded();
      } else {
        if (
          opts.isBackground &&
          ['CAVEIRA_AUTH_REQUIRED', 'EXTENSION_NOT_INSTALLED', 'EXTENSION_TIMEOUT'].includes(result?.code)
        ) {
          authCooldownUntil = Date.now() + BG_COOLDOWN_MS;
        }
        cacheMap.delete(key);
      }
      notifyStatusListeners();
      return result;
    })
    .catch((err) => {
      cacheMap.delete(key);
      notifyStatusListeners();
      return { ok: false, code: 'FETCH_ERROR', error: err?.message || 'Erro ao buscar questões.' };
    });

  entry.promise = promise;
  return promise;
}

async function pumpBackgroundQueue() {
  if (bgPumpRunning) return;
  bgPumpRunning = true;
  try {
    while (bgQueue.length > 0) {
      if (Date.now() < authCooldownUntil) {
        bgQueue.length = 0;
        break;
      }
      const job = bgQueue.shift();
      if (!job) continue;
      const existing = cacheMap.get(job.key);
      if (existing && (existing.status === 'pending' || isFreshEntry(existing))) continue;
      await runAndCacheEntry(job.key, job.missionConfig, { ...job.opts, isBackground: true });
      if (bgQueue.length > 0) {
        await new Promise((r) => setTimeout(r, BG_DELAY_BETWEEN_JOBS_MS));
      }
    }
  } finally {
    bgPumpRunning = false;
  }
}

/**
 * Agenda o pré-carregamento silencioso + auditoria IA em segundo plano para que o clique abra na hora.
 */
export function prefetchCuratedBatch(missionConfig, { priority = 'normal', checkExtension = isExtensionInstalledInDom, ...opts } = {}) {
  if (!missionConfig || (!missionConfig.subjectName && !missionConfig.topicName)) return false;
  if (checkExtension && !checkExtension()) return false;
  if (Date.now() < authCooldownUntil) return false;

  const key = buildPrefetchCacheKey(missionConfig, { relax: false });
  const existing = cacheMap.get(key);
  if (existing && (existing.status === 'pending' || isFreshEntry(existing))) {
    return false;
  }
  if (bgQueue.some((j) => j.key === key)) {
    if (priority === 'high') {
      const idx = bgQueue.findIndex((j) => j.key === key);
      if (idx > 0) {
        const [job] = bgQueue.splice(idx, 1);
        bgQueue.unshift(job);
      }
    }
    return true;
  }

  const job = { key, missionConfig, opts };
  if (priority === 'high') bgQueue.unshift(job);
  else bgQueue.push(job);
  pumpBackgroundQueue();
  return true;
}

/**
 * Retorna imediatamente (síncrono, 0 ms) se o lote já estiver pronto e filtrado no cache.
 */
export function peekReadyPrefetchedBatch(missionConfig, { relax = false, extraExcludeIds = [] } = {}) {
  if (!missionConfig) return null;
  const key = buildPrefetchCacheKey(missionConfig, { relax });
  const entry = cacheMap.get(key);
  if (!isFreshEntry(entry) || !entry.result?.ok) return null;
  const filtered = filterOutExcludedFromResult(entry.result, extraExcludeIds);
  if (!filtered || filtered.questions.length === 0) return null;
  return filtered;
}

/**
 * Consome lote pronto (0 ms), acopla na requisição em voo se já estiver rodando em segundo plano,
 * ou executa imediatamente em primeiro plano se ainda não tiver sido iniciado.
 */
export async function consumeOrFetchCuratedBatch(
  missionConfig,
  {
    relax = false,
    extraExcludeIds = [],
    extraExcludeFingerprints = [],
    forceRefresh = false,
    onStageChange = null,
    ...opts
  } = {}
) {
  const key = buildPrefetchCacheKey(missionConfig, { relax });

  if (!forceRefresh) {
    const ready = peekReadyPrefetchedBatch(missionConfig, { relax, extraExcludeIds });
    if (ready) return ready;

    const existing = cacheMap.get(key);
    if (existing && existing.status === 'pending' && existing.promise) {
      if (onStageChange) {
        onStageChange(existing.stage || 'fetching');
        existing.stageListeners.add(onStageChange);
      }
      const res = await existing.promise;
      if (onStageChange) existing.stageListeners.delete(onStageChange);
      if (res?.ok) {
        return filterOutExcludedFromResult(res, extraExcludeIds);
      }
      return res;
    }
  }

  return runAndCacheEntry(key, missionConfig, {
    ...opts,
    relax,
    extraExcludeIds,
    extraExcludeFingerprints,
    onStageChange,
    isBackground: false,
  });
}

export function invalidatePrefetchForScope(scopeKey) {
  if (!scopeKey) return;
  for (const [k, entry] of cacheMap.entries()) {
    if (entry.scopeKey === scopeKey) {
      cacheMap.delete(k);
    }
  }
  notifyStatusListeners();
}

export function removeQuestionFromPrefetchCache(questionId) {
  const qId = String(questionId || '').trim().toUpperCase();
  if (!qId) return;
  for (const [, entry] of cacheMap.entries()) {
    if (entry.status === 'ready' && entry.result?.questions) {
      entry.result = filterOutExcludedFromResult(entry.result, [qId]);
    }
  }
  notifyStatusListeners();
}

function getPrefetchStatusSnapshot(key) {
  if (!key) return 'idle';
  const entry = cacheMap.get(key);
  if (!entry) return 'idle';
  if (isFreshEntry(entry)) return 'ready';
  if (entry.status === 'pending') return entry.stage || 'fetching';
  return 'idle';
}

function subscribePrefetchStatus(cb) {
  statusListeners.add(cb);
  return () => statusListeners.delete(cb);
}

/**
 * Hook React seguro (useSyncExternalStore) que indica se a missão já está pronta em cache.
 * @returns {'idle' | 'fetching' | 'auditing' | 'ready'}
 */
export function usePrefetchBatchStatus(missionConfig) {
  const key = missionConfig ? buildPrefetchCacheKey(missionConfig, { relax: false }) : '';
  return useSyncExternalStore(
    subscribePrefetchStatus,
    () => getPrefetchStatusSnapshot(key),
    () => 'idle'
  );
}

export function __resetPrefetchStateForTests() {
  cacheMap.clear();
  bgQueue.length = 0;
  bgPumpRunning = false;
  authCooldownUntil = 0;
  notifyStatusListeners();
}
