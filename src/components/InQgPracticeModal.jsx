import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { useStore } from '../store/useStore';
import {
  requestCaveiraQuestionComment,
} from '../hooks/useExtensionBridge';
import { ERROR_CAUSES } from '../lib/errorAutopsy';
import { getSafeImageUrl } from '../lib/htmlEntities';
import { formatDifficultyIdsLabel } from '../lib/caveiraDifficulty';
import {
  didPassProgressiveReview,
  resolveFixationCompletionContext,
} from '../lib/lessonMastery';
import {
  approveQuestionForScope,
  blockOffTopicQuestionForScope,
  buildLessonScopeKey,
} from '../lib/curatedScopeAudit';
import {
  consumeOrFetchCuratedBatch,
  invalidatePrefetchForScope,
  peekReadyPrefetchedBatch,
  removeQuestionFromPrefetchCache,
} from '../lib/curatedBatchPrefetch';
import RichQuestionText from './RichQuestionText';
import { toast } from 'sonner';

const CAUSE_OPTIONS = Object.values(ERROR_CAUSES || {});

export default function InQgPracticeModal() {
  const inQgPracticeModalOpen = useStore((s) => s.inQgPracticeModalOpen);
  const setInQgPracticeModalOpen = useStore((s) => s.setInQgPracticeModalOpen);
  const activePracticeMission = useStore((s) => s.activePracticeMission);
  const addCaveiraQuestion = useStore((s) => s.addCaveiraQuestion);
  const updateCaveiraQuestion = useStore((s) => s.updateCaveiraQuestion);
  const createFsrsCardFromCaveira = useStore((s) => s.createFsrsCardFromCaveira);
  const openActiveMissionInCaveira = useStore((s) => s.openActiveMissionInCaveira);
  const discardOffTopicMissionQuestion = useStore((s) => s.discardOffTopicMissionQuestion);

  const [prevActiveMission, setPrevActiveMission] = useState(null);
  const [missionSnapshot, setMissionSnapshot] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState('fetching');
  const [auditSummary, setAuditSummary] = useState(null);
  const [blockedQuestions, setBlockedQuestions] = useState([]);
  const [showBlockedPanel, setShowBlockedPanel] = useState(false);
  const [errorState, setErrorState] = useState(null);
  const [scopeInfo, setScopeInfo] = useState(null);
  const [batchMeta, setBatchMeta] = useState(null);
  const [queue, setQueue] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState('');
  const [answeredMap, setAnsweredMap] = useState({});
  const [commentMap, setCommentMap] = useState({});
  const [commentLoadingId, setCommentLoadingId] = useState(null);
  const [supportOverrideMap, setSupportOverrideMap] = useState({});
  const [zoomedImageUrl, setZoomedImageUrl] = useState(null);
  const [showSummary, setShowSummary] = useState(false);
  const [relaxAccuracy, setRelaxAccuracy] = useState(false);
  const [isExamFullscreen, setIsExamFullscreen] = useState(false);

  const loadedMissionIdRef = useRef('');
  const loadedMissionKeyRef = useRef('');
  const questionStartTsRef = useRef(0);
  const seenSessionIdsRef = useRef(new Set());
  const seenSessionTextsRef = useRef([]);

  const activeMissionId = activePracticeMission?.id || '';
  const activeDiffSig = Array.isArray(activePracticeMission?.activeDifficultyIds)
    ? activePracticeMission.activeDifficultyIds.join(',')
    : '';
  const missionLoadKey = activeMissionId ? `${activeMissionId}|${activeDiffSig}` : '';

  if (inQgPracticeModalOpen && activePracticeMission && activePracticeMission !== prevActiveMission) {
    setPrevActiveMission(activePracticeMission);
    setMissionSnapshot(activePracticeMission);
  }
  const effectiveMission = activePracticeMission || missionSnapshot;

  const applyBatchResult = useCallback((resp, missionObj, { resetSession = false } = {}) => {
    if (resetSession) {
      setAnsweredMap({});
      setCommentMap({});
      setSupportOverrideMap({});
      setRelaxAccuracy(false);
    }
    setLoading(false);
    setLoadingStage('fetching');

    if (!resp || !resp.ok) {
      setErrorState({
        code: resp?.code || 'FETCH_ERROR',
        message: resp?.error || 'Não foi possível carregar questões curadas do Caveira.',
      });
      return;
    }

    const list = Array.isArray(resp.questions) ? resp.questions : [];
    const summary = resp.auditSummary || {
      blockedCount: 0,
      auditedByAi: false,
      reasons: [],
      targetCount: Math.max(1, Number(missionObj.targetCount) || 10),
      deliveredCount: list.length,
    };

    setAuditSummary(summary);
    setBlockedQuestions(Array.isArray(resp.blockedQuestions) ? resp.blockedQuestions : []);
    setShowBlockedPanel(false);
    setScopeInfo(resp.scope || null);
    setBatchMeta(resp.meta || null);
    setQueue(list);
    setCurrentIndex(0);
    setSelectedChoice('');
    setZoomedImageUrl(null);
    setShowSummary(false);
    questionStartTsRef.current = Date.now();
    if (list.length === 0) {
      const blockedCount = Number(summary.blockedCount) || 0;
      setErrorState({
        code: 'EMPTY_QUEUE',
        message: blockedCount > 0
          ? `Todas as ${blockedCount} questões retornadas pelo Caveira foram bloqueadas pelo filtro anti-contaminação por cobrarem temas fora do escopo desta aula.`
          : 'Nenhuma questão inédita encontrada com esses critérios neste recorte.',
      });
    }
  }, []);

  const loadBatch = useCallback(async (missionObj, { relax = false, resetSession = false } = {}) => {
    if (!missionObj) return;
    setErrorState(null);
    if (resetSession) {
      seenSessionIdsRef.current = new Set();
      seenSessionTextsRef.current = [];
    }

    const extraExcludeIds = Array.from(seenSessionIdsRef.current);

    // Abertura instantânea (0 ms, sem spinner) se o lote já foi pré-carregado e auditado em segundo plano!
    if (!relax) {
      const ready = peekReadyPrefetchedBatch(missionObj, { relax: false, extraExcludeIds });
      if (ready) {
        applyBatchResult(ready, missionObj, { resetSession });
        return;
      }
    }

    setLoading(true);
    setLoadingStage('fetching');
    setAuditSummary(null);
    setBlockedQuestions([]);

    const resp = await consumeOrFetchCuratedBatch(missionObj, {
      relax,
      extraExcludeIds,
      extraExcludeFingerprints: [...seenSessionTextsRef.current],
      onStageChange: (stage) => setLoadingStage(stage),
    });

    applyBatchResult(resp, missionObj, { resetSession });
  }, [applyBatchResult]);

  useEffect(() => {
    if (!inQgPracticeModalOpen || !missionLoadKey || !activePracticeMission) return;
    if (loadedMissionKeyRef.current === missionLoadKey) return;
    const isNewMission = loadedMissionIdRef.current !== activeMissionId;
    loadedMissionIdRef.current = activeMissionId;
    loadedMissionKeyRef.current = missionLoadKey;
    const t = setTimeout(() => {
      loadBatch(activePracticeMission, { relax: false, resetSession: isNewMission });
    }, 0);
    return () => clearTimeout(t);
  }, [inQgPracticeModalOpen, missionLoadKey, activeMissionId, activePracticeMission, loadBatch]);

  const currentQuestion = queue[currentIndex] || null;
  const currentQuestionId = currentQuestion?.id || '';
  const currentSupportImages = useMemo(
    () =>
      Array.isArray(currentQuestion?.supportingImages)
        ? currentQuestion.supportingImages.map((u) => getSafeImageUrl(u)).filter(Boolean)
        : [],
    [currentQuestion]
  );
  const currentContentImages = useMemo(
    () =>
      Array.isArray(currentQuestion?.contentImages)
        ? currentQuestion.contentImages.map((u) => getSafeImageUrl(u)).filter(Boolean)
        : [],
    [currentQuestion]
  );
  const currentSupportLen = (currentQuestion?.supportingContent || '').length;
  const hasSupportBlock = currentSupportLen > 0 || currentSupportImages.length > 0;
  const supportExpanded =
    currentQuestionId && Object.prototype.hasOwnProperty.call(supportOverrideMap, currentQuestionId)
      ? supportOverrideMap[currentQuestionId]
      : (hasSupportBlock && (currentSupportLen <= 500 || currentSupportImages.length > 0));
  const currentAnswerRecord = currentQuestion ? answeredMap[currentQuestion.id] : null;
  const isAnswered = Boolean(currentAnswerRecord);

  useEffect(() => {
    if (!currentQuestionId) return;
    questionStartTsRef.current = Date.now();
    seenSessionIdsRef.current.add(currentQuestionId);
    if (currentQuestion?.content) {
      seenSessionTextsRef.current.push({
        content: currentQuestion.content,
        alternatives: currentQuestion.alternatives || [],
      });
    }
  }, [currentQuestionId, currentQuestion]);

  const targetCount = Math.max(1, Number(effectiveMission?.targetCount) || 10);
  const answeredValues = useMemo(() => Object.values(answeredMap), [answeredMap]);
  const missionBaseHits = Number(effectiveMission?.hits) || 0;
  const missionBaseErrors = Number(effectiveMission?.errors) || 0;
  const missionBaseCount = Array.isArray(effectiveMission?.answeredQuestionIds)
    ? effectiveMission.answeredQuestionIds.length
    : 0;
  const sessionAnsweredCount = activePracticeMission
    ? Math.max(missionBaseCount, answeredValues.length)
    : Math.max(missionBaseCount + (missionBaseCount < targetCount ? answeredValues.length : 0), answeredValues.length);
  const sessionHits = activePracticeMission
    ? Math.max(missionBaseHits, answeredValues.filter((a) => a.hit).length)
    : (missionBaseHits + answeredValues.filter((a) => a.hit && !effectiveMission?.answeredQuestionIds?.includes(a.id)).length);
  const sessionErrors = activePracticeMission
    ? Math.max(missionBaseErrors, answeredValues.filter((a) => !a.hit).length)
    : (missionBaseErrors + answeredValues.filter((a) => !a.hit && !effectiveMission?.answeredQuestionIds?.includes(a.id)).length);
  const isMissionFinished = sessionAnsweredCount >= targetCount;

  const fetchCommentForQuestion = useCallback(async (q) => {
    if (!q || !q.apiId || commentMap[q.id]) return;
    setCommentLoadingId(q.id);
    const res = await requestCaveiraQuestionComment(q.apiId);
    setCommentLoadingId((prev) => (prev === q.id ? null : prev));
    if (res?.ok && (res.commentText || (res.commentImages && res.commentImages.length > 0))) {
      setCommentMap((prev) => ({
        ...prev,
        [q.id]: {
          text: res.commentText || '',
          html: res.commentHtml || '',
          images: res.commentImages || [],
          teacherName: res.teacherName || '',
        },
      }));
      if (res.commentText || res.commentHtml || (res.commentImages && res.commentImages.length > 0)) {
        updateCaveiraQuestion?.(q.id, {
          ...(res.commentText ? { teacherComment: res.commentText } : {}),
          ...(res.commentHtml ? { teacherCommentHtml: res.commentHtml } : {}),
          ...(res.commentImages && res.commentImages.length > 0
            ? { teacherCommentImages: res.commentImages }
            : {}),
        });
      }
    } else {
      setCommentMap((prev) => ({
        ...prev,
        [q.id]: { text: '', images: [], unavailable: true },
      }));
    }
  }, [commentMap, updateCaveiraQuestion]);

  const handleConfirmAnswer = useCallback(() => {
    if (!currentQuestion || !selectedChoice || isAnswered) return;
    const hit = selectedChoice === currentQuestion.correctChoice;
    const durationSeconds = Math.max(1, Math.round((Date.now() - questionStartTsRef.current) / 1000));
    const subjectLabel = effectiveMission?.subjectName || currentQuestion.subject || 'Geral';

    // Salva a questão uma única vez no QG (addCaveiraQuestion já dispara XP, FSRS se erro e recordMissionQuestionAnswer)
    addCaveiraQuestion?.({
      id: currentQuestion.id,
      ownerUserId: effectiveMission?.ownerUserId || null,
      canonicalSubject: subjectLabel,
      subject: currentQuestion.subject || subjectLabel,
      topic: currentQuestion.subtopic || effectiveMission?.title || effectiveMission?.topicName || '',
      banca: currentQuestion.banca || '',
      ano: currentQuestion.ano || '',
      content: currentQuestion.content || '',
      contentHtml: currentQuestion.contentHtml || '',
      supportingContent: currentQuestion.supportingContent || '',
      supportingHtml: currentQuestion.supportingHtml || '',
      contentImages: currentQuestion.contentImages || [],
      supportingImages: currentQuestion.supportingImages || [],
      alternatives: currentQuestion.alternatives || [],
      userChoice: selectedChoice,
      correctChoice: currentQuestion.correctChoice,
      hit,
      difficultyId: currentQuestion.difficultyId || null,
      communityCorrectPct: currentQuestion.communityCorrectPct,
      communityVotes: currentQuestion.totalVotes,
      durationSeconds,
      source: 'qg_curated_fixation',
      timestamp: new Date().toISOString(),
    });

    setAnsweredMap((prev) => ({
      ...prev,
      [currentQuestion.id]: {
        id: currentQuestion.id,
        selectedChoice,
        correctChoice: currentQuestion.correctChoice,
        hit,
        subtopic: currentQuestion.subtopic || '',
        confidence: hit ? 'sabia' : '',
        errorReason: '',
      },
    }));

    removeQuestionFromPrefetchCache(currentQuestion.id);
    fetchCommentForQuestion(currentQuestion);
  }, [currentQuestion, selectedChoice, isAnswered, effectiveMission, addCaveiraQuestion, fetchCommentForQuestion]);

  const handleAdvance = useCallback(() => {
    if (!isAnswered) return;
    setZoomedImageUrl(null);
    if (isMissionFinished) {
      setShowSummary(true);
      return;
    }
    if (currentIndex + 1 < queue.length) {
      setSelectedChoice('');
      setCurrentIndex((i) => i + 1);
      return;
    }
    if (effectiveMission) {
      loadBatch(effectiveMission, { relax: relaxAccuracy });
    }
  }, [isAnswered, isMissionFinished, currentIndex, queue.length, effectiveMission, loadBatch, relaxAccuracy]);

  const handleSkipQuestion = useCallback(() => {
    if (isAnswered || !currentQuestion) return;
    setZoomedImageUrl(null);
    if (currentIndex + 1 < queue.length) {
      setSelectedChoice('');
      setCurrentIndex((i) => i + 1);
      return;
    }
    toast.info('Não há mais reservas neste lote. Buscando novas questões...');
    if (effectiveMission) {
      loadBatch(effectiveMission, { relax: true });
    }
  }, [isAnswered, currentQuestion, currentIndex, queue.length, effectiveMission, loadBatch]);

  const handleMarkOffTopic = useCallback(() => {
    if (!currentQuestion || !effectiveMission) return;
    const qId = currentQuestion.id;
    const scopeKey = buildLessonScopeKey(
      effectiveMission.subjectName || '',
      effectiveMission.topicName || effectiveMission.title || ''
    );
    blockOffTopicQuestionForScope(scopeKey, qId);
    removeQuestionFromPrefetchCache(qId);
    invalidatePrefetchForScope(scopeKey);
    seenSessionIdsRef.current.add(qId);

    const prevRecord = answeredMap[qId];
    discardOffTopicMissionQuestion?.(qId, {
      wasHit: prevRecord ? Boolean(prevRecord.hit) : null,
    });

    if (prevRecord) {
      setAnsweredMap((prev) => {
        const next = { ...prev };
        delete next[qId];
        return next;
      });
    }

    setZoomedImageUrl(null);
    setSelectedChoice('');
    const nextQueue = queue.filter((q) => q.id !== qId);
    setQueue(nextQueue);
    setAuditSummary((prev) => (prev ? { ...prev, blockedCount: (prev.blockedCount || 0) + 1 } : prev));

    toast.success(
      prevRecord
        ? `${qId} marcada como fora do tema, anulada da missão e removida do FSRS.`
        : `${qId} bloqueada por estar fora do tema desta aula.`
    );

    if (nextQueue.length === 0 || currentIndex >= nextQueue.length) {
      loadBatch(effectiveMission, { relax: relaxAccuracy });
      return;
    }
  }, [currentQuestion, effectiveMission, answeredMap, discardOffTopicMissionQuestion, queue, currentIndex, loadBatch, relaxAccuracy]);

  const handleRescueBlockedQuestion = useCallback((item) => {
    if (!item || !effectiveMission) return;
    const scopeKey = buildLessonScopeKey(
      effectiveMission.subjectName || '',
      effectiveMission.topicName || effectiveMission.title || ''
    );
    approveQuestionForScope(scopeKey, item.id);
    invalidatePrefetchForScope(scopeKey);

    setBlockedQuestions((prev) => prev.filter((b) => b.id !== item.id));
    setAuditSummary((prev) =>
      prev
        ? {
            ...prev,
            blockedCount: Math.max(0, (prev.blockedCount || 1) - 1),
            deliveredCount: (prev.deliveredCount || 0) + (item.question?.correctChoice ? 1 : 0),
          }
        : prev
    );

    if (item.question && item.question.correctChoice) {
      setQueue((prev) => (prev.some((q) => q.id === item.id) ? prev : [...prev, item.question]));
      setErrorState(null);
      toast.success(`${item.id} resgatada para a fila desta sessão.`);
    } else {
      toast.success(`${item.id} liberada! Ela será incluída no próximo lote.`);
    }
  }, [effectiveMission]);

  const handleSetConfidenceTag = (tag) => {
    if (!currentQuestion || !isAnswered) return;
    const nextConf = currentAnswerRecord?.confidence === tag ? 'sabia' : tag;
    updateCaveiraQuestion?.(currentQuestion.id, {
      confidence: nextConf,
      fsrsRequested: nextConf === 'chute' || nextConf === 'duvida',
    });
    if (nextConf === 'chute' || nextConf === 'duvida') {
      const updatedQ = (useStore.getState().caveiraQuestions || []).find((x) => x.id === currentQuestion.id);
      if (updatedQ) createFsrsCardFromCaveira?.(updatedQ, true);
    }
    setAnsweredMap((prev) => ({
      ...prev,
      [currentQuestion.id]: { ...prev[currentQuestion.id], confidence: nextConf },
    }));
  };

  const handleSetErrorReason = (causeKey) => {
    if (!currentQuestion || !isAnswered) return;
    updateCaveiraQuestion?.(currentQuestion.id, { errorReason: causeKey });
    setAnsweredMap((prev) => ({
      ...prev,
      [currentQuestion.id]: { ...prev[currentQuestion.id], errorReason: causeKey },
    }));
  };

  const handleCloseModal = () => {
    setZoomedImageUrl(null);
    setInQgPracticeModalOpen(false);
    if (showSummary || isMissionFinished) {
      loadedMissionIdRef.current = '';
      loadedMissionKeyRef.current = '';
      setMissionSnapshot(null);
      setQueue([]);
      setShowSummary(false);
    }
  };

  useEffect(() => {
    if (!inQgPracticeModalOpen || showSummary || loading || !currentQuestion) return;
    const onKeyDown = (e) => {
      if (zoomedImageUrl) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setZoomedImageUrl(null);
        }
        return;
      }
      const tag = String(e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (tag === 'button' && e.key === 'Enter' && !e.target?.dataset?.qgOptionBtn) return;
      const key = e.key.toUpperCase();
      const alts = currentQuestion.alternatives || [];

      if (!isAnswered) {
        if (alts.length === 2) {
          if (key === 'C' || key === '1') {
            e.preventDefault();
            setSelectedChoice(alts[0]?.letter || 'C');
            return;
          }
          if (key === 'E' || key === '2') {
            e.preventDefault();
            setSelectedChoice(alts[1]?.letter || 'E');
            return;
          }
        } else if (alts.length >= 3) {
          const numIdx = ['1', '2', '3', '4', '5'].indexOf(key);
          if (numIdx >= 0 && alts[numIdx]) {
            e.preventDefault();
            setSelectedChoice(alts[numIdx].letter);
            return;
          }
          const byLetter = alts.find((a) => a.letter === key);
          if (byLetter) {
            e.preventDefault();
            setSelectedChoice(byLetter.letter);
            return;
          }
        }
        if (e.key === 'Enter' && selectedChoice) {
          e.preventDefault();
          handleConfirmAnswer();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleAdvance();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inQgPracticeModalOpen, showSummary, loading, currentQuestion, isAnswered, selectedChoice, zoomedImageUrl, handleConfirmAnswer, handleAdvance]);

  if (!inQgPracticeModalOpen || !effectiveMission) return null;

  const pctProgress = Math.min(100, Math.round((sessionAnsweredCount / targetCount) * 100));
  const subtopicSummary = (scopeInfo?.subtopicLabels || effectiveMission.subtopics || []).slice(0, 3).join(' · ');
  const currentComment = currentQuestion ? commentMap[currentQuestion.id] : null;

  return (
    <div
      className={`fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-[130] font-sans ${
        isExamFullscreen ? 'p-0' : 'p-2 sm:p-5'
      }`}
      onClick={() => {
        setIsExamFullscreen(false);
        handleCloseModal();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid={isExamFullscreen ? 'practice-exam-fullscreen' : 'practice-exam-modal'}
        onClick={(e) => e.stopPropagation()}
        className={`bg-white dark:bg-slate-950 flex flex-col overflow-hidden transition-all ${
          isExamFullscreen
            ? 'w-screen h-screen max-w-none max-h-none rounded-none border-0 shadow-none'
            : 'border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[94vh]'
        }`}
      >
        {/* Barra de progresso superior */}
        <div className="h-1 w-full bg-slate-100 dark:bg-slate-900 shrink-0">
          <div
            className="h-full bg-sky-500 transition-all duration-300"
            style={{ width: `${pctProgress}%` }}
          />
        </div>

        {/* Cabeçalho Editorial Plano */}
        <header className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/90 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                <Crosshair className="w-3.5 h-3.5" />
                <span>
                  {effectiveMission.type === 'progressive_review'
                    ? 'Revisão Progressiva'
                    : effectiveMission.type === 'free_practice'
                      ? 'Prática Curada'
                      : 'Fixação da Aula'}
                </span>
              </span>
              {effectiveMission.subjectName && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                    {effectiveMission.subjectName}
                  </span>
                </>
              )}
              {effectiveMission.curatedBeginnerMode !== false && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    &gt;{effectiveMission.minAccuracyPct || 85}% acerto · Foco Cebraspe
                  </span>
                </>
              )}
            </div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug truncate">
              {effectiveMission.title || effectiveMission.topicName}
            </h2>
            {(scopeInfo?.focusLabel || subtopicSummary) && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {scopeInfo?.focusLabel || subtopicSummary}
                {batchMeta && batchMeta.selectedCount > 0 && (
                  <span className="text-slate-400 dark:text-slate-500">
                    {` · ${batchMeta.cebraspeCount} Cebraspe + ${batchMeta.caveiraCount} Caveira`}
                  </span>
                )}
                {auditSummary && auditSummary.blockedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowBlockedPanel((v) => !v)}
                    title={auditSummary.reasons?.join(' | ') || 'Clique para ver e resgatar questões bloqueadas'}
                    className="ml-1.5 inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline font-medium cursor-pointer"
                  >
                    <ShieldAlert className="w-3 h-3" />
                    {auditSummary.blockedCount} bloqueada{auditSummary.blockedCount > 1 ? 's' : ''}
                    {blockedQuestions.length > 0 ? (showBlockedPanel ? ' ▲' : ' ▼') : ''}
                  </button>
                )}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right font-mono tabular-nums text-xs">
              <div className="font-bold text-slate-900 dark:text-white">
                {sessionAnsweredCount}/{targetCount}
              </div>
              <div className="text-[11px]">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{sessionHits}C</span>
                <span className="text-slate-400 mx-1">/</span>
                <span className="text-rose-600 dark:text-rose-400 font-semibold">{sessionErrors}E</span>
              </div>
            </div>

            {effectiveMission.status === 'active' && (
              <button
                type="button"
                onClick={() => openActiveMissionInCaveira?.()}
                title="Abrir esta missão diretamente no Projeto Caveira"
                className="h-8 px-2.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span className="hidden sm:inline">Abrir no Caveira</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              data-testid="btn-toggle-practice-fullscreen"
              onClick={() => setIsExamFullscreen((v) => !v)}
              title={isExamFullscreen ? 'Sair do Modo Prova' : 'Expandir para Modo Prova (tela cheia)'}
              className="h-8 px-2.5 rounded-lg border border-sky-500/30 bg-sky-500/[0.08] hover:bg-sky-500/15 text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isExamFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sair tela cheia</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Modo Prova</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsExamFullscreen(false);
                handleCloseModal();
              }}
              aria-label="Fechar"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Painel expansível de questões bloqueadas com resgate em 1 clique */}
        {showBlockedPanel && blockedQuestions.length > 0 && (
          <div className="px-5 py-3 bg-amber-50/75 dark:bg-amber-950/30 border-b border-amber-500/25 max-h-52 overflow-y-auto custom-scrollbar space-y-2 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              <span>Questões bloqueadas pelo filtro anti-contaminação</span>
              <button
                type="button"
                onClick={() => setShowBlockedPanel(false)}
                className="text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
              >
                Ocultar
              </button>
            </div>
            <div className="space-y-1.5">
              {blockedQuestions.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg bg-white/85 dark:bg-slate-900/85 border border-amber-500/20 px-3 py-2 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{item.id}</span>
                      {item.subtopic && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">· {item.subtopic}</span>
                      )}
                    </div>
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">{item.reason}</p>
                    {item.snippet && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">{item.snippet}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRescueBlockedQuestion(item)}
                      className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {item.question?.correctChoice ? 'Resgatar p/ fila' : 'Liberar p/ próximo'}
                    </button>
                    {item.apiId && (
                      <a
                        href={`https://app.caveira.com/questions/${item.apiId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center"
                        title="Abrir questão no Caveira"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Corpo Principal */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 sm:px-7 py-5">
          <div className={isExamFullscreen ? 'max-w-3xl mx-auto w-full' : 'w-full'}>
          {showSummary ? (
            <div className="py-4 space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Prática concluída!
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {sessionHits} acertos e {sessionErrors} erros ({Math.round((sessionHits / Math.max(1, sessionAnsweredCount)) * 100)}% de aproveitamento)
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-200/80 dark:border-slate-800 pt-4 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                {effectiveMission.type === 'lesson_fixation' && (
                  <p>
                    {resolveFixationCompletionContext(effectiveMission, useStore.getState().getLocalDateStr?.() || '').isDelayedLesson ? (
                      <>
                        Aula atrasada registrada na data anterior, <strong>1ª revisão progressiva (Fácil · 3–5q)</strong> agendada e <strong>próxima aula liberada em Teoria de hoje</strong>.
                      </>
                    ) : (
                      <>
                        Aula registrada automaticamente no seu ciclo e <strong>1ª revisão progressiva (Fácil · 3–5q)</strong> agendada.
                      </>
                    )}
                  </p>
                )}
                {effectiveMission.type === 'progressive_review' && (
                  <p>
                    {didPassProgressiveReview(sessionHits, sessionAnsweredCount) && sessionAnsweredCount >= targetCount ? (
                      <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                        Meta atingida ({sessionHits}/{sessionAnsweredCount}) — você avançou para o próximo nível de domínio nesta aula!
                      </span>
                    ) : (
                      <span>
                        Meta da revisão progressiva: {targetCount <= 4 ? '100%' : '≥ 80% (4/5)'} para subir de nível. Este nível será repetido na próxima revisão.
                      </span>
                    )}
                  </p>
                )}
                {sessionErrors > 0 && (
                  <p className="text-amber-700 dark:text-amber-300">
                    As {sessionErrors} questões erradas foram enviadas automaticamente para o seu baralho de Revisões FSRS.
                  </p>
                )}
              </div>

              {answeredValues.some((a) => !a.hit) && (
                <div className="border-t border-slate-200/80 dark:border-slate-800 pt-4 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Questões para revisar
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {answeredValues.filter((a) => !a.hit).map((item) => (
                      <div key={item.id} className="py-2 flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {item.id} {item.subtopic ? `· ${item.subtopic}` : ''}
                        </span>
                        <span className="text-rose-600 dark:text-rose-400 font-mono">
                          Marcou {item.selectedChoice} · Gabarito {item.correctChoice}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="py-16 text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-sky-500 animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {loadingStage === 'auditing'
                    ? 'Auditando escopo pedagógico com IA…'
                    : 'Selecionando questões sob medida…'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {loadingStage === 'auditing'
                    ? 'Verificando se alguma questão mistura temas futuros que você ainda não estudou.'
                    : effectiveMission.curatedBeginnerMode !== false
                      ? `Priorizando temas mais cobrados pelo Cebraspe e taxa de acerto >${effectiveMission.minAccuracyPct || 85}% no assunto exato da aula.`
                      : `Buscando questões foco Cebraspe no nível ${formatDifficultyIdsLabel(effectiveMission.activeDifficultyIds) || 'selecionado'} no assunto exato da aula.`}
                </p>
              </div>
            </div>
          ) : errorState ? (
            <div className="py-12 max-w-md mx-auto text-center space-y-4">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {errorState.message}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {errorState.code === 'CAVEIRA_AUTH_REQUIRED' && (
                  <button
                    type="button"
                    onClick={() => window.open('https://app.caveira.com/home', '_blank', 'noopener')}
                    className="h-9 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir Caveira para conectar</span>
                  </button>
                )}

                {errorState.code === 'EMPTY_QUEUE' && !relaxAccuracy && (
                  <button
                    type="button"
                    onClick={() => {
                      setRelaxAccuracy(true);
                      loadBatch(effectiveMission, { relax: true });
                    }}
                    className="h-9 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Expandir faixa (incluir Fácil)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => loadBatch(effectiveMission, { relax: relaxAccuracy })}
                  className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Tentar novamente</span>
                </button>

                <button
                  type="button"
                  onClick={() => openActiveMissionInCaveira?.()}
                  className="h-9 px-4 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Abrir no Caveira</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : currentQuestion ? (
            <div className="space-y-5">
              {auditSummary && auditSummary.blockedCount > 0 && auditSummary.deliveredCount < auditSummary.targetCount && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">
                      Filtro anti-contaminação ativo:
                    </span>{' '}
                    {auditSummary.blockedCount} questão(ões) do Caveira foram bloqueadas por cobrarem temas fora desta aula ({auditSummary.deliveredCount} limpas encontradas para manter o estudo fiel ao conteúdo).
                  </div>
                </div>
              )}
              {/* Linha única de metadados */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pb-3 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {currentQuestion.id}
                  </span>
                  {currentQuestion.banca && (
                    <>
                      <span>·</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {currentQuestion.banca}
                      </span>
                    </>
                  )}
                  {currentQuestion.ano && (
                    <>
                      <span>·</span>
                      <span>{currentQuestion.ano}</span>
                    </>
                  )}
                  {currentQuestion.subtopic && (
                    <>
                      <span>·</span>
                      <span className="text-sky-600 dark:text-sky-400 font-medium">
                        {currentQuestion.subtopic}
                      </span>
                    </>
                  )}
                </div>

                {typeof currentQuestion.communityCorrectPct === 'number' && (
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      currentQuestion.communityCorrectPct > 85
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {currentQuestion.communityCorrectPct.toFixed(1)}% acertaram ({currentQuestion.totalVotes} votos)
                  </span>
                )}
              </div>

              {/* Texto de apoio colapsável */}
              {hasSupportBlock && (
                <div className="border-b border-slate-100 dark:border-slate-800/80 pb-3">
                  <button
                    type="button"
                    onClick={() =>
                      setSupportOverrideMap((prev) => ({
                        ...prev,
                        [currentQuestion.id]: !supportExpanded,
                      }))
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {supportExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    <span>{supportExpanded ? 'Ocultar texto de apoio' : 'Ler texto de apoio'}</span>
                    {currentSupportImages.length > 0 && (
                      <span className="text-[11px] font-mono text-slate-400">
                        ({currentSupportImages.length} {currentSupportImages.length === 1 ? 'imagem' : 'imagens'})
                      </span>
                    )}
                  </button>

                  {supportExpanded && (
                    <div className="mt-2.5 pl-3 border-l-2 border-slate-200 dark:border-slate-800 text-xs sm:text-[13px] leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-line space-y-2.5 max-h-[440px] overflow-y-auto custom-scrollbar pr-1">
                      {currentQuestion.supportingContent && (
                        <p>
                          <RichQuestionText
                            html={currentQuestion.supportingHtml}
                            fallbackText={currentQuestion.supportingContent}
                          />
                        </p>
                      )}
                      {currentSupportImages.map((src, idx) => (
                        <button
                          key={`${src}-${idx}`}
                          type="button"
                          onClick={() => setZoomedImageUrl(src)}
                          className="bg-white p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-sky-400 transition-colors cursor-zoom-in max-w-full block text-left"
                          title="Clique para ampliar imagem de apoio"
                        >
                          <img
                            src={src}
                            alt={`Texto de apoio ${idx + 1}`}
                            className="w-auto max-w-full h-auto rounded block mx-auto"
                          />
                          <span className="block mt-1 text-[10px] text-slate-400 text-center">
                            Clique na imagem para ampliar
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Enunciado */}
              <div className="space-y-3">
                <p className="text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-line font-normal">
                  <RichQuestionText
                    html={currentQuestion.contentHtml}
                    fallbackText={currentQuestion.content}
                  />
                </p>
                {currentContentImages.map((src, idx) => (
                  <button
                    key={`${src}-${idx}`}
                    type="button"
                    onClick={() => setZoomedImageUrl(src)}
                    className="bg-white p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-sky-400 transition-colors cursor-zoom-in max-w-full block text-left"
                    title="Clique para ampliar imagem da questão"
                  >
                    <img
                      src={src}
                      alt={`Imagem da questão ${idx + 1}`}
                      className="w-auto max-w-full h-auto rounded block mx-auto"
                    />
                    <span className="block mt-1 text-[10px] text-slate-400 text-center">
                      Clique na imagem para ampliar
                    </span>
                  </button>
                ))}
              </div>

              {/* Alternativas (Certo/Errado ou Múltipla Escolha) */}
              <div
                className={
                  currentQuestion.alternatives.length === 2
                    ? 'grid grid-cols-2 gap-2.5 pt-1'
                    : 'space-y-2 pt-1'
                }
              >
                {currentQuestion.alternatives.map((alt) => {
                  const isSelected = selectedChoice === alt.letter;
                  const isCorrect = isAnswered && alt.letter === currentQuestion.correctChoice;
                  const isWrongSelected = isAnswered && isSelected && !isCorrect;

                  let btnClass =
                    'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700';
                  if (isCorrect) {
                    btnClass =
                      'border-emerald-500 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 font-semibold';
                  } else if (isWrongSelected) {
                    btnClass =
                      'border-rose-500 bg-rose-500/10 text-rose-900 dark:text-rose-200';
                  } else if (isSelected) {
                    btnClass =
                      'border-sky-500 bg-sky-500/10 text-sky-900 dark:text-sky-100 font-semibold';
                  }

                  return (
                    <button
                      key={alt.letter}
                      type="button"
                      data-qg-option-btn="true"
                      disabled={isAnswered}
                      onClick={() => setSelectedChoice(alt.letter)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-sm transition-colors flex items-start gap-2.5 ${
                        isAnswered ? 'cursor-default' : 'cursor-pointer'
                      } ${btnClass}`}
                    >
                      <span className="font-mono font-bold text-xs mt-0.5 shrink-0 opacity-80">
                        {alt.letter}
                      </span>
                      <span className="leading-snug flex-1">
                        <RichQuestionText
                          html={alt.html}
                          fallbackText={alt.text}
                          inheritStrongColor
                        />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Feedback Pós-Resposta + Comentário do Professor */}
              {isAnswered && (
                <div
                  className={`pl-4 border-l-2 space-y-3 pt-1 ${
                    currentAnswerRecord.hit ? 'border-emerald-500' : 'border-rose-500'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold">
                      {currentAnswerRecord.hit ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          <span className="text-emerald-700 dark:text-emerald-300">
                            Você acertou! Gabarito: {currentQuestion.correctChoice}
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 text-rose-500" />
                          <span className="text-rose-700 dark:text-rose-300">
                            Gabarito oficial: {currentQuestion.correctChoice} (você marcou {currentAnswerRecord.selectedChoice})
                          </span>
                        </>
                      )}
                    </div>

                    {currentAnswerRecord.hit ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSetConfidenceTag('duvida')}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                            currentAnswerRecord.confidence === 'duvida'
                              ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-800 dark:text-slate-400'
                          }`}
                        >
                          Fiquei em dúvida (+FSRS)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetConfidenceTag('chute')}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                            currentAnswerRecord.confidence === 'chute'
                              ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-800 dark:text-slate-400'
                          }`}
                        >
                          Chute (+FSRS)
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                        Enviada ao FSRS
                      </span>
                    )}
                  </div>

                  {!currentAnswerRecord.hit && CAUSE_OPTIONS.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400 mr-1">Motivo do erro:</span>
                      {CAUSE_OPTIONS.map((cause) => (
                        <button
                          key={cause.id}
                          type="button"
                          onClick={() => handleSetErrorReason(cause.id)}
                          className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors cursor-pointer ${
                            currentAnswerRecord.errorReason === cause.id
                              ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {cause.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Comentário do Professor */}
                  <div className="pt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-1.5">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Comentário do Professor
                      {currentComment?.teacherName ? ` · ${currentComment.teacherName}` : ''}
                    </p>
                    {commentLoadingId === currentQuestion.id ? (
                      <p className="text-slate-400 italic">Carregando comentário…</p>
                    ) : currentComment?.text || (currentComment?.images && currentComment.images.length > 0) ? (
                      <div className="space-y-2">
                        {currentComment.text && (
                          <p className="whitespace-pre-line">
                            <RichQuestionText
                              html={currentComment.html}
                              fallbackText={currentComment.text}
                            />
                          </p>
                        )}
                        {(currentComment.images || []).map((src, idx) => {
                          const safe = getSafeImageUrl(src);
                          return safe ? (
                            <button
                              key={`${safe}-${idx}`}
                              type="button"
                              onClick={() => setZoomedImageUrl(safe)}
                              className="bg-white p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-sky-400 transition-colors cursor-zoom-in max-w-full block"
                              title="Clique para ampliar imagem do comentário"
                            >
                              <img src={safe} alt="Comentário do professor" className="w-auto max-w-full h-auto rounded block mx-auto" />
                            </button>
                          ) : null;
                        })}
                      </div>
                    ) : (
                      <p className="text-slate-400 italic">
                        {currentQuestion.hasComment
                          ? 'Comentário não disponível no momento.'
                          : 'Esta questão não possui comentário cadastrado no Caveira.'}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : null}
          </div>
        </div>

        {/* Rodapé */}
        {!showSummary && !loading && !errorState && currentQuestion && (
          <footer className="px-5 py-3 border-t border-slate-200/80 dark:border-slate-800/90 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              {!isAnswered ? (
                <>
                  <button
                    type="button"
                    onClick={handleSkipQuestion}
                    className="h-9 px-3 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Pular</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleMarkOffTopic}
                    title="Bloquear esta questão por cobrar assunto fora desta aula"
                    className="h-9 px-3 rounded-xl text-xs font-medium text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300 hover:bg-amber-500/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Fora do tema</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleMarkOffTopic}
                  title="Anular esta questão da missão e remover do FSRS por estar fora do tema"
                  className="h-9 px-3 rounded-xl text-xs font-medium text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300 hover:bg-amber-500/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Era fora do tema (anular)</span>
                </button>
              )}
              <span className="hidden sm:inline text-[11px] text-slate-400">
                {isAnswered ? 'Enter para avançar' : 'Atalhos: C/E ou A–E · Enter confirma'}
              </span>
            </div>

            {!isAnswered ? (
              <button
                type="button"
                disabled={!selectedChoice}
                onClick={handleConfirmAnswer}
                className="h-9 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-45 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Confirmar resposta</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAdvance}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>{isMissionFinished ? 'Ver resultado' : 'Próxima questão'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </footer>
        )}

        {showSummary && (
          <footer className="px-5 py-3 border-t border-slate-200/80 dark:border-slate-800/90 flex justify-end shrink-0">
            <button
              type="button"
              onClick={handleCloseModal}
              className="h-9 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
            >
              Voltar ao QG
            </button>
          </footer>
        )}
      </div>

      {zoomedImageUrl && (
        <div
          className="fixed inset-0 z-[160] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setZoomedImageUrl(null);
          }}
        >
          <div
            className="relative max-w-5xl max-h-[90vh] bg-white rounded-2xl p-3 shadow-2xl border border-slate-200 overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              className="sticky top-0 ml-auto mb-2 w-8 h-8 rounded-full bg-slate-900/80 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
              aria-label="Fechar imagem ampliada"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomedImageUrl}
              alt="Imagem ampliada"
              className="w-auto max-w-full h-auto mx-auto rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}
