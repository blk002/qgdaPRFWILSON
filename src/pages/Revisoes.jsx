import { useState, useEffect, useMemo } from 'react';
import { useStore } from '../store/useStore';
import { useShallow } from 'zustand/react/shallow';
import { buildSubjectCalibrationSummary } from '../lib/fsrsCalibration';
import { prefetchCuratedBatch } from '../lib/curatedBatchPrefetch';
import CaveiraReviewQuestionModal from '../components/CaveiraReviewQuestionModal';
import {
  ReviewSessionStartGate,
  ReviewSessionTimerBar,
  ReviewSessionPausedOverlay,
  ReviewExamFullscreenModal,
} from '../components/ReviewSessionControls';
import { useReviewSessionTimer } from '../hooks/useReviewSessionTimer';
import { useUnifiedReviewQueue } from '../hooks/useUnifiedReviewQueue';
import { summarizeDueReviewsBySubject } from '../lib/reviewSessionTimer';
import { buildDailyUnifiedReviewPlan } from '../lib/reviewPriorityEngine';
import ActiveMissionBanner from '../components/ActiveMissionBanner';
import RevisoesAgendaTab from '../components/revisoes/RevisoesAgendaTab';
import RevisoesFsrsTab from '../components/revisoes/RevisoesFsrsTab';
import {
  AlertTriangle,
  Clock,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  CheckCircle,
  TrendingUp,
  TrendingDown,
  Zap,
  Flame,
  RefreshCw,
  BrainCircuit,
  Gauge,
  Layers,
  ArrowRight,
} from 'lucide-react';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function Revisoes() {
  const [activeSubTab, setActiveSubTab] = useState('fila');
  const [currentCardIdx, setCurrentCardIdx] = useState(0);
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState('ALL');
  const [reviewTypeFilter, setReviewTypeFilter] = useState('ALL');
  const [isReviewFullscreen, setIsReviewFullscreen] = useState(false);

  const {
    reviews,
    progressiveReviews = [],
    caveiraQuestions = [],
    simulados = [],
    simuladoTopicsIntel = null,
    reviewStats,
    subjects,
    getThermometer,
    getLocalDateStr,
    getTodayDate,
    getPendingReviews,
    reviewCalendarDate,
    setReviewCalendarDate,
    setReviewModal,
    syncAndRepairCaveiraReviews,
    advanceFutureReviews,
    startPracticeMission,
    advanceProgressiveReviewToToday,
    deleteProgressiveReview,
    fsrsCalibration,
    setFsrsTargetRetention,
    toggleFsrsAutoCalibration,
    setFsrsSubjectManualMultiplier,
    resetFsrsCalibration,
    addStudyMinutes,
    todayKey,
  } = useStore(
    useShallow((s) => ({
      reviews: s.reviews,
      progressiveReviews: s.progressiveReviews,
      caveiraQuestions: s.caveiraQuestions,
      simulados: s.simulados,
      simuladoTopicsIntel: s.simuladoTopicsIntel,
      reviewStats: s.reviewStats,
      subjects: s.subjects,
      getThermometer: s.getThermometer,
      getLocalDateStr: s.getLocalDateStr,
      getTodayDate: s.getTodayDate,
      getPendingReviews: s.getPendingReviews,
      reviewCalendarDate: s.reviewCalendarDate,
      setReviewCalendarDate: s.setReviewCalendarDate,
      setReviewModal: s.setReviewModal,
      syncAndRepairCaveiraReviews: s.syncAndRepairCaveiraReviews,
      advanceFutureReviews: s.advanceFutureReviews,
      startPracticeMission: s.startPracticeMission,
      advanceProgressiveReviewToToday: s.advanceProgressiveReviewToToday,
      deleteProgressiveReview: s.deleteProgressiveReview,
      fsrsCalibration: s.fsrsCalibration,
      setFsrsTargetRetention: s.setFsrsTargetRetention,
      toggleFsrsAutoCalibration: s.toggleFsrsAutoCalibration,
      setFsrsSubjectManualMultiplier: s.setFsrsSubjectManualMultiplier,
      resetFsrsCalibration: s.resetFsrsCalibration,
      addStudyMinutes: s.addStudyMinutes,
      todayKey: s.todayKey,
    }))
  );

  useEffect(() => {
    setReviewCalendarDate(new Date());
  }, [setReviewCalendarDate]);

  useEffect(() => {
    syncAndRepairCaveiraReviews?.();
  }, [reviews.length, caveiraQuestions.length, syncAndRepairCaveiraReviews]);

  useEffect(() => {
    const revToday = getLocalDateStr?.() || '';
    const due = (progressiveReviews || [])
      .filter((r) => r && !r.mastered && (!revToday || r.nextDateStr <= revToday))
      .slice(0, 2);
    if (due.length === 0) return undefined;
    const timer = setTimeout(() => {
      for (const rev of due) {
        const diffId = Number(rev.currentDifficultyId) || 3;
        prefetchCuratedBatch({
          subjectId: rev.subjectId || '',
          subjectName: rev.subjectName || '',
          topicName: rev.topicName || '',
          title: rev.title || rev.topicName || '',
          lessonNames: Array.isArray(rev.lessonNames) ? rev.lessonNames : [],
          subtopics: Array.isArray(rev.subtopics) ? rev.subtopics : [],
          rawIndexText: rev.rawIndexText || '',
          baseDifficultyId: diffId,
          activeDifficultyIds: [diffId],
          curatedBeginnerMode: diffId === 2,
        });
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [progressiveReviews, getLocalDateStr]);

  const calibrationSummary = useMemo(
    () => buildSubjectCalibrationSummary(fsrsCalibration, reviews, subjects),
    [fsrsCalibration, reviews, subjects]
  );

  const todayStr = getLocalDateStr();
  const reviewTimer = useReviewSessionTimer({ todayDateStr: todayStr, addStudyMinutes });
  const timedSubmitMeta = useMemo(() => ({ skipDefaultMinutes: true }), []);

  const isCaveiraCard = (rev) =>
    Boolean(
      rev.isCaveiraQuestion ||
        rev.questionData ||
        String(rev.id || '').startsWith('rev_caveira_') ||
        String(rev.topicName || '').startsWith('[Caveira')
    );

  const getReviewSubjectMeta = (rev) => {
    const sub = subjects[rev.subjectId];
    if (rev.isProgressiveReview) {
      return {
        id: rev.subjectId || `prog_${rev.subjectName || 'geral'}`,
        name: sub?.name || rev.subjectName || 'Aula',
        color: sub?.color || 'bg-sky-500 text-white',
        isCaveira: false,
        isProgressive: true,
      };
    }
    const caveira = isCaveiraCard(rev);
    if (caveira) {
      const name =
        rev.customSubjectName ||
        rev.questionData?.canonicalSubject ||
        rev.questionData?.subject ||
        sub?.name ||
        'Questão Caveira';
      const color = sub?.color || 'bg-purple-600 text-white';
      return { id: `caveira_${name}`, name, color, isCaveira: true };
    }
    return {
      id: rev.subjectId || 'geral',
      name: sub?.name || rev.customSubjectName || 'Geral',
      color: sub?.color || 'bg-slate-600 text-white',
      isCaveira: false,
    };
  };

  const fsrsDueRaw = getPendingReviews().slice();
  const dailyPlan = buildDailyUnifiedReviewPlan({
    reviews: fsrsDueRaw,
    progressiveReviews,
    todayStr,
    simulados,
    simuladoTopicsIntel,
    subjects,
  });

  const allDueToday = dailyPlan.sortedQueue.map((entry) =>
    entry.queueKind === 'progressive'
      ? { ...entry.item, isProgressiveReview: true, adaptiveQuestions: entry.adaptiveQuestions }
      : { ...entry.item, adaptiveQuestions: 1 }
  );

  const progressiveDueCount = dailyPlan.dueProgressiveCount;
  const caveiraDueCount = fsrsDueRaw.filter((rev) => isCaveiraCard(rev)).length;

  const typeFilteredDueToday = allDueToday.filter((rev) => {
    if (reviewTypeFilter === 'PROGRESSIVE') return Boolean(rev.isProgressiveReview);
    if (reviewTypeFilter === 'CAVEIRA') return isCaveiraCard(rev);
    return true;
  });

  const filteredDueToday =
    selectedSubjectFilter === 'ALL'
      ? typeFilteredDueToday
      : typeFilteredDueToday.filter((rev) => getReviewSubjectMeta(rev).id === selectedSubjectFilter);

  const filteredTotalQuestions = filteredDueToday.reduce(
    (sum, r) => sum + (r.isProgressiveReview ? Number(r.adaptiveQuestions) || 3 : 1),
    0
  );

  const safeCardIdx =
    filteredDueToday.length > 0 ? Math.min(currentCardIdx, filteredDueToday.length - 1) : 0;
  const activeRev = filteredDueToday[safeCardIdx] || null;

  const progQueue = useUnifiedReviewQueue({
    todayStr,
    dueFsrsReviews: [],
    dueProgressiveReviews: activeRev?.isProgressiveReview ? [activeRev] : [],
    maxDailyProgressive: 99,
    isGateStarted: reviewTimer.isActive,
  });

  if (!reviewCalendarDate) return null;
  void todayKey;

  const backlogCount = Math.max(0, allDueToday.length - 12);
  const isProcrastinating = backlogCount > 5;

  const subjectsDueMap = {};
  typeFilteredDueToday.forEach((rev) => {
    const meta = getReviewSubjectMeta(rev);
    if (!subjectsDueMap[meta.id]) {
      subjectsDueMap[meta.id] = { subject: meta, count: 0 };
    }
    subjectsDueMap[meta.id].count += 1;
  });
  const activeReviewSubjects = Object.values(subjectsDueMap).sort((a, b) => b.count - a.count);

  const sidebarSubjectBreakdown = summarizeDueReviewsBySubject(
    allDueToday.map((r) =>
      r.isProgressiveReview
        ? {
            subjectId: r.subjectId,
            customSubjectName: r.subjectName,
            questionCount: r.adaptiveQuestions,
          }
        : { ...r, questionCount: 1 }
    ),
    subjects
  );

  const perfReviews = reviews.filter((r) => r.lastPerformance !== undefined);
  const avgMemoryHealth =
    perfReviews.length > 0
      ? Math.round((perfReviews.reduce((acc, r) => acc + r.lastPerformance, 0) / perfReviews.length) * 100)
      : 0;
  const globalHitRate =
    reviewStats.totalDone > 0 ? Math.round((reviewStats.correct / reviewStats.totalDone) * 100) : 0;

  const baseToday = getTodayDate ? getTodayDate() : new Date();
  const next7DaysForecast = Array.from({ length: 7 }, (_, i) => {
    const offset = i + 1;
    const d = new Date(baseToday);
    d.setDate(d.getDate() + offset);
    const dateStr = getLocalDateStr(d);
    const dayRevs = reviews.filter((r) => r.nextDateStr === dateStr);
    const dayProg = (progressiveReviews || []).filter((r) => r && !r.mastered && r.nextDateStr === dateStr);
    const dayName = DIAS_SEMANA[d.getDay()];
    const dayNum = String(d.getDate()).padStart(2, '0');
    const monthNum = String(d.getMonth() + 1).padStart(2, '0');
    return {
      offset,
      dateStr,
      label: offset === 1 ? 'Amanhã' : dayName,
      shortDate: `${dayNum}/${monthNum}`,
      total: dayRevs.length + dayProg.length,
    };
  });
  const maxForecastCount = Math.max(5, ...next7DaysForecast.map((f) => f.total));
  const totalNext7Days = next7DaysForecast.reduce((acc, f) => acc + f.total, 0);

  const cardsWithStability = reviews.filter((r) => Number(r.stability) > 0);
  const avgStabilityDays =
    cardsWithStability.length > 0
      ? cardsWithStability.reduce((acc, r) => acc + Number(r.stability || 0), 0) / cardsWithStability.length
      : 3.5;

  const tomorrowForecast = next7DaysForecast[0];

  return (
    <div className="fade-in w-full pb-8 space-y-5">
      {/* Hero Header + KPI Strip + Segmented Sub-tabs */}
      <header className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
              <BrainCircuit className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                Central de Revisões
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                <span>FSRS-5 Adaptativo</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-medium text-purple-600 dark:text-purple-400">
                  Meta {calibrationSummary.targetRetentionPct}%
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{reviews.length} cartões monitorados</span>
              </div>
            </div>
          </div>

          {/* 4 KPI Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full lg:w-auto">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/50 px-3 py-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Hoje</span>
              <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {dailyPlan.totalQuestionsEstimate === 0
                  ? 'Em dia'
                  : `${dailyPlan.totalQuestionsEstimate}q (${allDueToday.length})`}
              </span>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/50 px-3 py-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Acerto global</span>
              <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {globalHitRate}%
              </span>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/50 px-3 py-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Retenção média</span>
              <span
                className={`font-mono text-sm font-bold tabular-nums ${
                  avgMemoryHealth >= 80
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : avgMemoryHealth >= 70
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
                }`}
              >
                {avgMemoryHealth}%
              </span>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/50 px-3 py-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Sequência</span>
              <span className="font-mono text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" />
                {reviewStats.streak}
              </span>
            </div>
          </div>
        </div>

        {/* Navegação segmentada em 3 visões */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 overflow-x-auto max-w-full">
            <button
              type="button"
              data-testid="revisoes-tab-fila"
              onClick={() => setActiveSubTab('fila')}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'fila'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-sky-500" />
              <span>Fila de Hoje</span>
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 tabular-nums">
                {dailyPlan.totalQuestionsEstimate > 0 ? `${dailyPlan.totalQuestionsEstimate}q` : '0'}
              </span>
            </button>

            <button
              type="button"
              data-testid="revisoes-tab-agenda"
              onClick={() => setActiveSubTab('agenda')}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'agenda'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5 text-amber-500" />
              <span>Agenda & Trilha</span>
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 tabular-nums">
                {totalNext7Days} em 7d
              </span>
            </button>

            <button
              type="button"
              data-testid="revisoes-tab-fsrs"
              onClick={() => setActiveSubTab('fsrs')}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'fsrs'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Gauge className="w-3.5 h-3.5 text-purple-500" />
              <span>Motor FSRS-5</span>
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-300 tabular-nums">
                {calibrationSummary.targetRetentionPct}%
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* VISÃO 1: COCKPIT FILA DE HOJE (2 COLUNAS) */}
      {activeSubTab === 'fila' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Coluna Principal (8 col): Fila & Player */}
          <div className="lg:col-span-8 space-y-4 min-w-0">
            <ActiveMissionBanner />

            {isProcrastinating && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-semibold text-red-800 dark:text-red-300">
                    Acúmulo de {backlogCount} revisões atrasadas
                  </p>
                  <p className="text-red-700/80 dark:text-red-300/80 mt-0.5">
                    Limpe a fila de hoje para interromper a penalidade de moedas e proteger sua retenção.
                  </p>
                </div>
              </div>
            )}

            {allDueToday.length > 0 ? (
              <section className="space-y-4">
                {/* Controles de Filtro Compactos */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    {[
                      { id: 'ALL', label: 'Todas', count: allDueToday.length },
                      { id: 'PROGRESSIVE', label: 'Revisões de Aula', count: progressiveDueCount },
                      { id: 'CAVEIRA', label: 'Questões Caveira', count: caveiraDueCount },
                    ].map((tab) => {
                      const isSelected = reviewTypeFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setReviewTypeFilter(tab.id);
                            setSelectedSubjectFilter('ALL');
                            setCurrentCardIdx(0);
                          }}
                          className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            isSelected
                              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span className="font-mono text-[11px] tabular-nums opacity-70">{tab.count}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeReviewSubjects.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSubjectFilter('ALL');
                          setCurrentCardIdx(0);
                        }}
                        className={`h-8 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          selectedSubjectFilter === 'ALL'
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        Todas ({typeFilteredDueToday.length})
                      </button>
                      {activeReviewSubjects.map(({ subject, count }) => {
                        const isSelected = selectedSubjectFilter === subject.id;
                        const dotClass = String(subject.color || '').split(' ')[0] || 'bg-sky-500';
                        return (
                          <button
                            key={subject.id}
                            type="button"
                            onClick={() => {
                              setSelectedSubjectFilter(isSelected ? 'ALL' : subject.id);
                              setCurrentCardIdx(0);
                            }}
                            className={`h-8 px-2.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              isSelected
                                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/40'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                            <span>{subject.name}</span>
                            <span className="font-mono text-[11px] tabular-nums opacity-70">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {filteredDueToday.length === 0 || !activeRev ? (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Nenhum cartão encontrado neste filtro
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTypeFilter('ALL');
                        setSelectedSubjectFilter('ALL');
                        setCurrentCardIdx(0);
                      }}
                      className="h-9 px-4 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white transition-colors cursor-pointer"
                    >
                      Mostrar todas ({allDueToday.length})
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Barra de Navegação 1 por 1 */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                            Item {safeCardIdx + 1} de {filteredDueToday.length}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Ordem inteligente (dificuldade e simulados primeiro)</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={safeCardIdx <= 0}
                            onClick={() => setCurrentCardIdx(Math.max(0, safeCardIdx - 1))}
                            className="h-7 px-2.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-850 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Anterior</span>
                          </button>
                          <button
                            type="button"
                            disabled={safeCardIdx >= filteredDueToday.length - 1}
                            onClick={() => setCurrentCardIdx(Math.min(filteredDueToday.length - 1, safeCardIdx + 1))}
                            className="h-7 px-2.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-850 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <span>Próximo</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-850 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-sky-500 transition-all duration-300"
                          style={{ width: `${Math.round(((safeCardIdx + 1) / filteredDueToday.length) * 100)}%` }}
                        />
                      </div>
                    </div>

                    {/* Cartão Ativo */}
                    {(() => {
                      const meta = getReviewSubjectMeta(activeRev);
                      const progressiveCountInFilter = filteredDueToday.filter((r) => r.isProgressiveReview).length;
                      const fsrsCountInFilter = filteredDueToday.length - progressiveCountInFilter;
                      if (reviewTimer.status === 'idle') {
                        return (
                          <ReviewSessionStartGate
                            dueCount={filteredTotalQuestions}
                            progressiveCount={progressiveCountInFilter}
                            fsrsCount={fsrsCountInFilter}
                            deferredProgressiveCount={
                              selectedSubjectFilter === 'ALL' && reviewTypeFilter !== 'CAVEIRA'
                                ? dailyPlan.deferredProgressiveCount
                                : 0
                            }
                            subjectSummary={summarizeDueReviewsBySubject(
                              filteredDueToday.map((r) =>
                                r.isProgressiveReview
                                  ? {
                                      subjectId: r.subjectId,
                                      customSubjectName: r.subjectName,
                                      questionCount: r.adaptiveQuestions,
                                    }
                                  : { ...r, questionCount: 1 }
                              ),
                              subjects
                            )}
                            todayTotalSec={reviewTimer.todayTotalSec}
                            onStart={reviewTimer.startSession}
                          />
                        );
                      }
                      const effectiveFullscreen = isReviewFullscreen && reviewTimer.isActive;
                      const timerBarProps = {
                        status: reviewTimer.status,
                        sessionElapsedSec: reviewTimer.sessionElapsedSec,
                        todayTotalSec: reviewTimer.todayTotalSec,
                        completedInSession: reviewTimer.completedInSession,
                        onPause: reviewTimer.pauseSession,
                        onResume: reviewTimer.resumeSession,
                        onStop: () => {
                          setIsReviewFullscreen(false);
                          reviewTimer.stopSession();
                        },
                      };
                      const activeCardNode = reviewTimer.isPaused ? (
                        <ReviewSessionPausedOverlay
                          sessionElapsedSec={reviewTimer.sessionElapsedSec}
                          onResume={reviewTimer.resumeSession}
                          onStop={() => {
                            setIsReviewFullscreen(false);
                            reviewTimer.stopSession();
                          }}
                        />
                      ) : activeRev.isProgressiveReview ? (
                        progQueue.isProgressiveLoading ? (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/60 p-6 text-center space-y-2">
                            <RefreshCw className="w-5 h-5 text-sky-500 animate-spin mx-auto" />
                            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                              Preparando questões inéditas da revisão...
                            </p>
                          </div>
                        ) : progQueue.progressiveError ? (
                          <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-5 space-y-3 text-center">
                            <AlertTriangle className="w-5 h-5 text-amber-500 mx-auto" />
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {progQueue.progressiveError}
                            </p>
                            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={progQueue.retryProgressiveFetch}
                                className="h-9 px-4 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white cursor-pointer"
                              >
                                Tentar novamente
                              </button>
                              <button
                                type="button"
                                onClick={progQueue.postponeCurrentProgressive}
                                className="h-9 px-4 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Adiar para amanhã
                              </button>
                            </div>
                          </div>
                        ) : progQueue.activeReview ? (
                          <CaveiraReviewQuestionModal
                            key={progQueue.activeReview.id}
                            review={progQueue.activeReview}
                            progressiveMeta={progQueue.progressiveMeta}
                            inline={true}
                            embedded={!effectiveFullscreen}
                            submitMeta={timedSubmitMeta}
                            onClose={() => {}}
                            onCompleted={() => {
                              const isLastInBatch =
                                (progQueue.progressiveMeta?.currentIndex || 1) >=
                                (progQueue.progressiveMeta?.totalQuestions || 1);
                              reviewTimer.recordCompletedItem(
                                isLastInBatch
                                  ? Math.max(0, filteredDueToday.length - 1)
                                  : filteredDueToday.length
                              );
                            }}
                          />
                        ) : null
                      ) : meta.isCaveira ? (
                        <CaveiraReviewQuestionModal
                          key={activeRev.id}
                          review={activeRev}
                          inline={true}
                          embedded={!effectiveFullscreen}
                          submitMeta={timedSubmitMeta}
                          onCompleted={() => reviewTimer.recordCompletedItem(Math.max(0, filteredDueToday.length - 1))}
                        />
                      ) : (
                        (() => {
                          const thermo = getThermometer(activeRev.lastPerformance);
                          const dotClass = String(meta.color || '').split(' ')[0] || 'bg-sky-500';
                          return (
                            <div
                              key={activeRev.id}
                              className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-4"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} />
                                  <span className="font-semibold text-slate-800 dark:text-slate-200">{meta.name}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    Retenção {Math.round(activeRev.lastPerformance * 100 || 0)}%
                                  </span>
                                </div>

                                {activeRev.trend !== 0 && activeRev.trend !== undefined && (
                                  <span
                                    className={`inline-flex items-center gap-1 text-xs font-medium ${
                                      activeRev.trend > 0
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-red-600 dark:text-red-400'
                                    }`}
                                  >
                                    {activeRev.trend > 0 ? (
                                      <TrendingUp className="w-3.5 h-3.5" />
                                    ) : (
                                      <TrendingDown className="w-3.5 h-3.5" />
                                    )}
                                    {activeRev.trend > 0 ? 'Melhora' : 'Queda'}
                                  </span>
                                )}
                              </div>

                              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white leading-snug">
                                {meta.name}
                              </h2>

                              {activeRev.notes && (
                                <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-850/60 p-4 rounded-lg border border-slate-200/70 dark:border-slate-800 whitespace-pre-line">
                                  {activeRev.notes}
                                </div>
                              )}

                              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-sky-500" />
                                    Intervalo:{' '}
                                    <strong className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                                      {activeRev.interval} {activeRev.interval === 1 ? 'dia' : 'dias'}
                                    </strong>
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    Estabilidade:{' '}
                                    <strong className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                                      {activeRev.stability?.toFixed(1) || 0}d
                                    </strong>
                                  </span>
                                  {thermo?.label && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{thermo.label}</span>
                                    </>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setReviewModal(activeRev)}
                                  className="h-9 px-4 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 transition-colors cursor-pointer"
                                >
                                  Avaliar retenção
                                </button>
                              </div>
                            </div>
                          );
                        })()
                      );

                      if (effectiveFullscreen) {
                        return (
                          <ReviewExamFullscreenModal
                            isOpen={true}
                            onCloseFullscreen={() => setIsReviewFullscreen(false)}
                            currentIndex={safeCardIdx}
                            totalCount={filteredDueToday.length}
                            onPrev={() => setCurrentCardIdx(Math.max(0, safeCardIdx - 1))}
                            onNext={() => setCurrentCardIdx(Math.min(filteredDueToday.length - 1, safeCardIdx + 1))}
                            timerBarProps={timerBarProps}
                          >
                            {activeCardNode}
                          </ReviewExamFullscreenModal>
                        );
                      }

                      return (
                        <div className="space-y-3">
                          <ReviewSessionTimerBar
                            {...timerBarProps}
                            isFullscreen={false}
                            onToggleFullscreen={() => setIsReviewFullscreen(true)}
                          />
                          {activeCardNode}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </section>
            ) : (
              <div className="p-6 sm:p-8 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center mx-auto">
                  <CheckCircle className="w-6 h-6 text-emerald-500" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Fila de hoje concluída · 100% em dia
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Todas as revisões programadas para hoje foram finalizadas. Você pode adiantar revisões de amanhã ou explorar sua agenda semanal.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {tomorrowForecast?.total > 0 && (
                    <button
                      type="button"
                      onClick={() => advanceFutureReviews(tomorrowForecast.dateStr)}
                      className="h-9 px-4 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Adiantar amanhã (+{tomorrowForecast.total})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('agenda')}
                    className="h-9 px-4 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-850 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <span>Abrir Agenda & Trilha</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sidebar Tática (4 col): Resumo da Fila, Radar 7d, Motor FSRS-5 */}
          <aside className="lg:col-span-4 space-y-4">
            {/* Card 1: Raio-X da Fila */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Raio-X da Fila de Hoje
                </h2>
                <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                  {dailyPlan.totalQuestionsEstimate}q
                </span>
              </div>

              {sidebarSubjectBreakdown.length > 0 ? (
                <div className="space-y-2">
                  {sidebarSubjectBreakdown.map((item) => {
                    const pct =
                      dailyPlan.totalQuestionsEstimate > 0
                        ? Math.round((item.count / dailyPlan.totalQuestionsEstimate) * 100)
                        : 0;
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                            {item.name}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                            {item.count}q
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-850 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-sky-500 rounded-full transition-all duration-300"
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {dailyPlan.deferredProgressiveCount > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                      +{dailyPlan.deferredProgressiveCount} bloco(s) de aula distribuído(s) para os próximos dias.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma questão pendente hoje.
                </p>
              )}
            </div>

            {/* Card 2: Radar 7 Dias */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Radar 7 Dias
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('agenda')}
                  className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Gerenciar →
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1.5 items-end">
                {next7DaysForecast.map((day) => {
                  const hPct = day.total > 0 ? Math.max(20, Math.round((day.total / maxForecastCount) * 100)) : 8;
                  return (
                    <div key={day.dateStr} className="flex flex-col items-center gap-1">
                      <div className="w-full h-12 bg-slate-100 dark:bg-slate-850 rounded flex flex-col justify-end p-0.5 relative">
                        <div
                          className={`w-full rounded-xs ${
                            day.total === 0
                              ? 'bg-slate-200 dark:bg-slate-800'
                              : day.total >= 10
                                ? 'bg-amber-500'
                                : 'bg-sky-500'
                          }`}
                          style={{ height: `${hPct}%` }}
                        />
                        <span className="absolute inset-x-0 top-0.5 text-center font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          {day.total}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate w-full text-center">
                        {day.offset === 1 ? 'Am.' : day.label.slice(0, 3)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Card 3: Motor FSRS-5 */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Motor FSRS-5
                </h2>
                <span className="font-mono text-xs font-bold text-purple-600 dark:text-purple-400 tabular-nums">
                  Meta {calibrationSummary.targetRetentionPct}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-850/60 border border-slate-200/70 dark:border-slate-800 p-2.5">
                  <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">Estab. média</span>
                  <strong className="font-mono text-sm text-slate-900 dark:text-white tabular-nums">
                    {avgStabilityDays.toFixed(1)}d
                  </strong>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-850/60 border border-slate-200/70 dark:border-slate-800 p-2.5">
                  <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">Calibração</span>
                  <strong className="text-xs text-slate-900 dark:text-white">
                    {calibrationSummary.enabled ? 'Ativa' : 'Pausada'}
                  </strong>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveSubTab('fsrs')}
                className="w-full h-9 rounded-xl text-xs font-semibold border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/15 text-purple-700 dark:text-purple-300 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Gauge className="w-3.5 h-3.5" />
                <span>Ajustar retenção & projeção</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* VISÃO 2: AGENDA & TRILHA */}
      {activeSubTab === 'agenda' && (
        <RevisoesAgendaTab
          next7DaysForecast={next7DaysForecast}
          maxForecastCount={maxForecastCount}
          totalNext7Days={totalNext7Days}
          advanceFutureReviews={advanceFutureReviews}
          reviewCalendarDate={reviewCalendarDate}
          setReviewCalendarDate={setReviewCalendarDate}
          reviews={reviews}
          progressiveReviews={progressiveReviews}
          subjects={subjects}
          todayStr={todayStr}
          getLocalDateStr={getLocalDateStr}
          getReviewSubjectMeta={getReviewSubjectMeta}
          startPracticeMission={startPracticeMission}
          advanceProgressiveReviewToToday={advanceProgressiveReviewToToday}
          deleteProgressiveReview={deleteProgressiveReview}
        />
      )}

      {/* VISÃO 3: MOTOR FSRS-5 */}
      {activeSubTab === 'fsrs' && (
        <RevisoesFsrsTab
          calibrationSummary={calibrationSummary}
          setFsrsTargetRetention={setFsrsTargetRetention}
          toggleFsrsAutoCalibration={toggleFsrsAutoCalibration}
          setFsrsSubjectManualMultiplier={setFsrsSubjectManualMultiplier}
          resetFsrsCalibration={resetFsrsCalibration}
          reviews={reviews}
          reviewStats={reviewStats}
          avgStabilityDays={avgStabilityDays}
          todayStr={todayStr}
        />
      )}
    </div>
  );
}
