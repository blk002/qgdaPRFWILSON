import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useStore } from '../store/useStore';
import { useShallow } from 'zustand/react/shallow';
import {
  consumeOrFetchCuratedBatch,
  prefetchCuratedBatch,
  peekReadyPrefetchedBatch,
  removeQuestionFromPrefetchCache,
} from '../lib/curatedBatchPrefetch';
import { CAVEIRA_DIFFICULTY_LEVELS } from '../lib/caveiraDifficulty';
import { PROGRESSIVE_REVIEW_TARGET, FIRST_REVIEW_DIFFICULTY_ID } from '../lib/lessonMastery';
import {
  MAX_DAILY_PROGRESSIVE_REVIEWS,
  buildDailyUnifiedReviewPlan,
} from '../lib/reviewPriorityEngine';

const PROGRESSIVE_PROGRESS_STORAGE_PREFIX = 'qg_prf_prog_queue_progress_v1_';

function readDayProgress(todayStr) {
  if (!todayStr || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${PROGRESSIVE_PROGRESS_STORAGE_PREFIX}${todayStr}`);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDayProgress(todayStr, map) {
  if (!todayStr || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${PROGRESSIVE_PROGRESS_STORAGE_PREFIX}${todayStr}`, JSON.stringify(map || {}));
  } catch {
    // ignore storage quota errors
  }
}

function buildProgressiveMissionConfig(progRev, adaptiveQuestions) {
  const diffId = Number(progRev?.currentDifficultyId) || FIRST_REVIEW_DIFFICULTY_ID;
  const targetCount = Math.max(
    1,
    Number(adaptiveQuestions) || Number(progRev?.targetQuestions) || PROGRESSIVE_REVIEW_TARGET
  );
  return {
    id: `unified_prog_${progRev.id}`,
    type: 'progressive_review',
    reviewId: progRev.id,
    subjectId: progRev.subjectId || '',
    subjectName: progRev.subjectName || '',
    topicName: progRev.topicName || progRev.lessonTitle || '',
    title: progRev.title || progRev.lessonTitle || progRev.topicName || progRev.subjectName || 'Revisão',
    lessonNames: Array.isArray(progRev.lessonNames) ? progRev.lessonNames : [],
    subtopics: Array.isArray(progRev.subtopics) ? progRev.subtopics : [],
    rawIndexText: progRev.rawIndexText || '',
    baseDifficultyId: diffId,
    activeDifficultyIds: [diffId],
    targetCount,
    curatedBeginnerMode: diffId <= 2,
  };
}

function mapRawQuestionToReviewShape(rawQ, progRev, idx) {
  const qId = String(rawQ?.id || rawQ?.questionId || `PQ_${progRev.id}_${idx}`).trim().toUpperCase();
  return {
    id: `prog_q_${progRev.id}_${qId}`,
    caveiraQuestionId: qId,
    subjectId: progRev.subjectId || '',
    customSubjectName: progRev.subjectName || rawQ?.subject || '',
    topicName: '',
    questionData: {
      ...rawQ,
      id: qId,
      subject: progRev.subjectName || rawQ?.subject || '',
      canonicalSubject: progRev.subjectName || rawQ?.canonicalSubject || rawQ?.subject || '',
      // Nunca expor o tópico no card de revisão para evitar spoiler
      topic: '',
    },
  };
}

export function useUnifiedReviewQueue({
  todayStr,
  dueFsrsReviews = [],
  dueProgressiveReviews = [],
  allProgressiveReviews = null,
  maxDailyProgressive = MAX_DAILY_PROGRESSIVE_REVIEWS,
  isGateStarted = false,
}) {
  const {
    subjects,
    simulados,
    simuladoTopicsIntel,
    completeProgressiveReviewDirect,
    postponeProgressiveReviewOneDay,
    addCaveiraQuestion,
  } = useStore(
    useShallow((s) => ({
      subjects: s.subjects,
      simulados: s.simulados,
      simuladoTopicsIntel: s.simuladoTopicsIntel,
      completeProgressiveReviewDirect: s.completeProgressiveReviewDirect,
      postponeProgressiveReviewOneDay: s.postponeProgressiveReviewOneDay,
      addCaveiraQuestion: s.addCaveiraQuestion,
    }))
  );

  const dailyPlan = useMemo(() => {
    const progSource = Array.isArray(allProgressiveReviews) ? allProgressiveReviews : dueProgressiveReviews;
    return buildDailyUnifiedReviewPlan({
      reviews: dueFsrsReviews,
      progressiveReviews: progSource,
      todayStr,
      simulados,
      simuladoTopicsIntel,
      subjects,
      maxDailyProgressive,
    });
  }, [allProgressiveReviews, dueProgressiveReviews, dueFsrsReviews, todayStr, simulados, simuladoTopicsIntel, subjects, maxDailyProgressive]);

  const sortedQueue = dailyPlan.sortedQueue;

  const [selectedQueueIndex, setSelectedQueueIndex] = useState(0);
  const [batchByProgId, setBatchByProgId] = useState({});
  const [loadingProgId, setLoadingProgId] = useState(null);
  const [errorByProgId, setErrorByProgId] = useState({});
  const [progressByProgId, setProgressByProgId] = useState(() => readDayProgress(todayStr));
  const inFlightRef = useRef(new Set());

  const safeQueueIndex = sortedQueue.length === 0
    ? 0
    : Math.min(selectedQueueIndex, sortedQueue.length - 1);

  const currentQueueEntry = sortedQueue[safeQueueIndex] || null;
  const currentProgEntry = currentQueueEntry?.queueKind === 'progressive' ? currentQueueEntry : null;
  const currentProgId = currentProgEntry?.item?.id || null;

  // Prefetch em segundo plano das próximas 2 revisões progressivas da fila
  useEffect(() => {
    const progEntries = sortedQueue.filter((e) => e.queueKind === 'progressive').slice(0, 2);
    progEntries.forEach((entry) => {
      const missionCfg = buildProgressiveMissionConfig(entry.item, entry.adaptiveQuestions);
      if (!peekReadyPrefetchedBatch(missionCfg)) {
        prefetchCuratedBatch(missionCfg);
      }
    });
  }, [sortedQueue]);

  // Busca automática das questões da revisão progressiva ativa quando a fila está liberada
  const fetchProgressiveBatch = useCallback(async (entry, { forceRefresh = false } = {}) => {
    const progRev = entry?.item;
    if (!progRev?.id) return;
    if (inFlightRef.current.has(progRev.id)) return;
    inFlightRef.current.add(progRev.id);

    setLoadingProgId(progRev.id);
    setErrorByProgId((prev) => {
      if (!prev[progRev.id]) return prev;
      const next = { ...prev };
      delete next[progRev.id];
      return next;
    });

    try {
      const missionCfg = buildProgressiveMissionConfig(progRev, entry.adaptiveQuestions);
      const res = await consumeOrFetchCuratedBatch(missionCfg, { forceRefresh });
      if (res?.ok && Array.isArray(res.questions) && res.questions.length > 0) {
        const limit = Math.min(res.questions.length, missionCfg.targetCount);
        const mapped = res.questions.slice(0, limit).map((q, idx) => mapRawQuestionToReviewShape(q, progRev, idx));
        setBatchByProgId((prev) => ({ ...prev, [progRev.id]: mapped }));
      } else {
        setErrorByProgId((prev) => ({
          ...prev,
          [progRev.id]: res?.error || 'Não foi possível buscar questões inéditas no Caveira agora.',
        }));
      }
    } catch (err) {
      setErrorByProgId((prev) => ({
        ...prev,
        [progRev.id]: err?.message || 'Falha ao carregar questões da revisão.',
      }));
    } finally {
      inFlightRef.current.delete(progRev.id);
      setLoadingProgId((cur) => (cur === progRev.id ? null : cur));
    }
  }, []);

  useEffect(() => {
    if (!isGateStarted || !currentProgEntry || !currentProgId) return;
    if (batchByProgId[currentProgId]?.length > 0) return;
    if (errorByProgId[currentProgId]) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void fetchProgressiveBatch(currentProgEntry);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isGateStarted, currentProgEntry, currentProgId, batchByProgId, errorByProgId, fetchProgressiveBatch]);

  const currentBatch = useMemo(
    () => (currentProgId ? batchByProgId[currentProgId] || [] : []),
    [currentProgId, batchByProgId]
  );
  const currentProgState = useMemo(
    () =>
      currentProgId
        ? progressByProgId[currentProgId] || { index: 0, hits: 0, errors: 0 }
        : { index: 0, hits: 0, errors: 0 },
    [currentProgId, progressByProgId]
  );

  const activeReview = useMemo(() => {
    if (!currentQueueEntry) return null;
    if (currentQueueEntry.queueKind === 'fsrs') {
      return currentQueueEntry.item;
    }
    if (currentBatch.length === 0) return null;
    const idx = Math.min(currentProgState.index, currentBatch.length - 1);
    return currentBatch[idx] || null;
  }, [currentQueueEntry, currentBatch, currentProgState.index]);

  const handleAdvanceProgressive = useCallback(
    ({ selectedChoice, isHit } = {}) => {
      if (!currentProgEntry || !currentProgId) return;
      const currentQ = currentBatch[Math.min(currentProgState.index, Math.max(0, currentBatch.length - 1))]?.questionData;
      if (currentQ?.id) {
        addCaveiraQuestion?.({
          id: currentQ.id,
          canonicalSubject: currentProgEntry.item?.subjectName || currentQ.subject || 'Geral',
          subject: currentQ.subject || currentProgEntry.item?.subjectName || 'Geral',
          topic: currentQ.subtopic || currentProgEntry.item?.topicName || '',
          banca: currentQ.banca || '',
          ano: currentQ.ano || '',
          content: currentQ.content || '',
          contentHtml: currentQ.contentHtml || '',
          supportingContent: currentQ.supportingContent || '',
          supportingHtml: currentQ.supportingHtml || '',
          contentImages: currentQ.contentImages || [],
          supportingImages: currentQ.supportingImages || [],
          alternatives: currentQ.alternatives || [],
          userChoice: selectedChoice || '',
          correctChoice: currentQ.correctChoice || '',
          hit: Boolean(isHit),
          difficultyId: currentQ.difficultyId || null,
          source: 'qg_curated_progressive_review',
          timestamp: new Date().toISOString(),
        });
        removeQuestionFromPrefetchCache(currentQ.id);
      }

      const total = currentBatch.length || currentProgEntry.adaptiveQuestions || PROGRESSIVE_REVIEW_TARGET;
      const nextHits = currentProgState.hits + (isHit ? 1 : 0);
      const nextErrors = currentProgState.errors + (isHit ? 0 : 1);
      const nextIndex = currentProgState.index + 1;

      if (nextIndex >= total) {
        completeProgressiveReviewDirect(currentProgId, {
          hits: nextHits,
          total,
        });
        setProgressByProgId((prev) => {
          const next = { ...prev };
          delete next[currentProgId];
          writeDayProgress(todayStr, next);
          return next;
        });
        setBatchByProgId((prev) => {
          const next = { ...prev };
          delete next[currentProgId];
          return next;
        });
      } else {
        setProgressByProgId((prev) => {
          const next = {
            ...prev,
            [currentProgId]: {
              index: nextIndex,
              hits: nextHits,
              errors: nextErrors,
            },
          };
          writeDayProgress(todayStr, next);
          return next;
        });
      }
    },
    [
      currentProgEntry,
      currentProgId,
      currentBatch,
      currentProgState,
      completeProgressiveReviewDirect,
      addCaveiraQuestion,
      todayStr,
    ]
  );

  const progressiveMeta = useMemo(() => {
    if (!currentProgEntry || !currentProgId || currentBatch.length === 0) return null;
    const totalQuestions = currentBatch.length;
    const currentIndex = Math.min(currentProgState.index + 1, totalQuestions);
    const diffId = Number(currentProgEntry.item?.currentDifficultyId) || FIRST_REVIEW_DIFFICULTY_ID;
    return {
      reviewId: currentProgId,
      currentIndex,
      totalQuestions,
      hits: currentProgState.hits,
      errors: currentProgState.errors,
      levelLabel:
        CAVEIRA_DIFFICULTY_LEVELS.find((lvl) => lvl.id === diffId)?.label || 'Fácil',
      source: currentProgEntry.item?.source || 'lesson',
      priorityReasons: currentProgEntry.priorityReasons || [],
      onAdvanceProgressive: handleAdvanceProgressive,
    };
  }, [currentProgEntry, currentProgId, currentBatch.length, currentProgState, handleAdvanceProgressive]);

  return {
    sortedQueue,
    totalItemsCount: dailyPlan.totalItemsCount,
    totalQuestionsEstimate: dailyPlan.totalQuestionsEstimate,
    dueProgressiveCount: dailyPlan.dueProgressiveCount,
    deferredProgressiveCount: dailyPlan.deferredProgressiveCount,
    completedProgressiveToday: dailyPlan.completedProgressiveToday,
    dueFsrsCount: dailyPlan.dueFsrsCount,
    safeQueueIndex,
    setSelectedQueueIndex,
    currentQueueEntry,
    activeReview,
    progressiveMeta,
    isProgressiveLoading: Boolean(currentProgId && loadingProgId === currentProgId),
    progressiveError: currentProgId ? errorByProgId[currentProgId] || '' : '',
    retryProgressiveFetch: () => {
      if (currentProgEntry) {
        void fetchProgressiveBatch(currentProgEntry, { forceRefresh: true });
      }
    },
    postponeCurrentProgressive: () => {
      if (currentProgId) {
        postponeProgressiveReviewOneDay(currentProgId);
      }
    },
  };
}
