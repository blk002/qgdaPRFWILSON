import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useStore } from '../store/useStore';
import { useShallow } from 'zustand/react/shallow';
import CaveiraReviewQuestionModal from './CaveiraReviewQuestionModal';
import {
  ReviewSessionStartGate,
  ReviewSessionTimerBar,
  ReviewSessionPausedOverlay,
  ReviewExamFullscreenModal,
} from './ReviewSessionControls';
import { useReviewSessionTimer } from '../hooks/useReviewSessionTimer';
import { useUnifiedReviewQueue } from '../hooks/useUnifiedReviewQueue';
import { summarizeDueReviewsBySubject } from '../lib/reviewSessionTimer';
import { getPendingReviewsLockStatus } from '../lib/reviewPriorityEngine';
import StudyConsistencyHeatmap from './StudyConsistencyHeatmap';
import ActiveMissionBanner from './ActiveMissionBanner';
import { toast } from 'sonner';
import {
  parseDurationToSeconds,
  formatSecondsToClock,
  formatSecondsToFriendly,
  calculateLessonsForGoal
} from '../lib/durationHelpers';
import { getSubjectTextColorClass, getSubjectAccentBorderClass } from '../lib/subjectColors';
import { resolveCaveiraLessonHref } from '../lib/caveiraLessonLinks';
import {
  findDelayedCheckedLessonsInStorage,
  INITIAL_FIXATION_DIFFICULTY_ID,
  INITIAL_FIXATION_TARGET,
} from '../lib/lessonMastery';
import {
  DEFAULT_CAVEIRA_QUESTION_PREFS,
  formatCaveiraPrefsDifficultySummary,
} from '../lib/caveiraDifficulty';
import {
  prefetchCuratedBatch,
  usePrefetchBatchStatus,
} from '../lib/curatedBatchPrefetch';
import {
  BookOpen,
  AlertTriangle,
  CheckCircle,
  Check,
  Clock,
  Target,
  Calendar,
  ChevronLeft,
  Lock,
  RefreshCw,
  ChevronRight,
  BrainCircuit,
  Zap,
  Pencil,
  ArrowUpRight,
  ArrowRight
} from 'lucide-react';

const SHORT_WEEKDAYS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

function FixationPrefetchPill({ missionConfig }) {
  const status = usePrefetchBatchStatus(missionConfig);
  if (status !== 'ready') return null;
  return (
    <span
      title="Questões já filtradas e prontas para abertura instantânea"
      className="ml-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/20 dark:bg-slate-950/15 text-[10px] font-bold uppercase tracking-wide shrink-0"
    >
      <Zap className="w-2.5 h-2.5" />
      Pronto
    </span>
  );
}

function formatDurationHMS(totalSec) {
  const safe = Math.max(0, Math.round(Number(totalSec) || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

const isCaveiraCard = (rev) =>
  Boolean(
    rev?.isCaveiraQuestion ||
      rev?.questionData ||
      String(rev?.id || '').startsWith('rev_caveira_') ||
      String(rev?.topicName || '').startsWith('[Caveira')
  );

const isSubjectFullyDone = (sub) => {
  const topics = sub?.topics || [];
  if (topics.length === 0 || !topics.some((t) => (Number(t.total) || 0) > 0)) return false;
  return topics.every((t) => (Number(t.completed) || 0) >= (Number(t.total) || 0));
};

export default function AbaHoje({ onGoToTab }) {
  const {
    subjects = {},
    cycle = [],
    cycleSlotCounts = [],
    cycleScheduleType = 'weekly',
    cycleWeekStart = 'sunday',
    cycleCarryoverOffset = 0,
    currentDayIndex = 0,
    completedToday: rawCompletedToday = [],
    completedTodayDate = null,
    slotProgressToday: rawSlotProgressToday = {},
    todayKey,
    calendarOverrides = {},
    calendarOverrideCounts = {},
    futureScheduleRules = [],
    subjectTimeGoal = {},
    reviews = [],
    progressiveReviews = [],
    caveiraQuestions = [],
    caveiraDailyGoal = 50,
    caveiraQuestionPrefs = DEFAULT_CAVEIRA_QUESTION_PREFS,
    caveiraSessionStats = null,
    caveiraCourseIndexMap = {},
    setCaveiraDailyGoal,
    getLocalDateStr,
    getCycleIndexForDate,
    setClassConfirmModal,
    reopenTodaySlot,
    setReviewModal,
    addStudyMinutes
  } = useStore(
    useShallow((s) => ({
      subjects: s.subjects,
      cycle: s.cycle,
      cycleSlotCounts: s.cycleSlotCounts,
      cycleScheduleType: s.cycleScheduleType,
      cycleWeekStart: s.cycleWeekStart,
      cycleCarryoverOffset: s.cycleCarryoverOffset,
      currentDayIndex: s.currentDayIndex,
      completedToday: s.completedToday,
      completedTodayDate: s.completedTodayDate,
      slotProgressToday: s.slotProgressToday,
      todayKey: s.todayKey,
      calendarOverrides: s.calendarOverrides,
      calendarOverrideCounts: s.calendarOverrideCounts,
      futureScheduleRules: s.futureScheduleRules,
      subjectTimeGoal: s.subjectTimeGoal,
      reviews: s.reviews,
      progressiveReviews: s.progressiveReviews,
      caveiraQuestions: s.caveiraQuestions,
      caveiraDailyGoal: s.caveiraDailyGoal,
      caveiraQuestionPrefs: s.caveiraQuestionPrefs,
      caveiraSessionStats: s.caveiraSessionStats,
      caveiraCourseIndexMap: s.caveiraCourseIndexMap,
      setCaveiraDailyGoal: s.setCaveiraDailyGoal,
      getLocalDateStr: s.getLocalDateStr,
      getCycleIndexForDate: s.getCycleIndexForDate,
      setClassConfirmModal: s.setClassConfirmModal,
      reopenTodaySlot: s.reopenTodaySlot,
      setReviewModal: s.setReviewModal,
      addStudyMinutes: s.addStudyMinutes,
    }))
  );

  const [isReviewFullscreen, setIsReviewFullscreen] = useState(false);
  const [isEditingQGoal, setIsEditingQGoal] = useState(false);
  const [qGoalDraft, setQGoalDraft] = useState(caveiraDailyGoal || 50);
  const activeDiffSummary = formatCaveiraPrefsDifficultySummary(caveiraQuestionPrefs);

  const todayDateStr = useMemo(
    () => (getLocalDateStr ? getLocalDateStr() : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [getLocalDateStr, todayKey]
  );

  // Estado persistido diariamente das aulas marcadas nos blocos de hoje
  const [checkedLessonsMap, setCheckedLessonsMap] = useState(() => {
    try {
      const storageKey = `qg_checked_lessons_${getLocalDateStr ? getLocalDateStr() : 'today'}`;
      const saved = localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [checkedLessonsDate, setCheckedLessonsDate] = useState(todayDateStr);

  if (todayDateStr && checkedLessonsDate !== todayDateStr) {
    setCheckedLessonsDate(todayDateStr);
    try {
      const saved = localStorage.getItem(`qg_checked_lessons_${todayDateStr}`);
      const parsed = saved ? JSON.parse(saved) : {};
      setCheckedLessonsMap(parsed && typeof parsed === 'object' ? parsed : {});
    } catch {
      setCheckedLessonsMap({});
    }
  }

  const getLessonCheckKey = (block, les, lIdx) =>
    `${block.subjectId}:${block.slotIndex}:${block.activeTopic?.id || 'topic'}:${les.index ?? lIdx}`;

  const toggleLessonChecked = (key, block = null) => {
    const willBeChecked = !checkedLessonsMap[key];
    const nextMap = { ...checkedLessonsMap };
    if (nextMap[key]) {
      delete nextMap[key];
    } else {
      nextMap[key] = true;
    }
    setCheckedLessonsMap(nextMap);
    try {
      localStorage.setItem(`qg_checked_lessons_${todayDateStr || 'today'}`, JSON.stringify(nextMap));
    } catch {
      // Ignora erro de quota do localStorage
    }
    if (willBeChecked && block?.activeTopic) {
      const checkedInBlock = (block.plannedLessons || []).filter((les, lIdx) =>
        Boolean(nextMap[getLessonCheckKey(block, les, lIdx)])
      );
      const lessonNames = checkedInBlock.map((pl) => pl?.name).filter(Boolean);
      if (lessonNames.length > 0) {
        prefetchCuratedBatch(
          {
            subjectId: block.subjectId,
            subjectName: block.subject?.name || '',
            topicName: block.activeTopic.name || '',
            title: lessonNames[0] || block.activeTopic.name || '',
            lessonNames,
            difficultyIds: [INITIAL_FIXATION_DIFFICULTY_ID],
            targetCount: INITIAL_FIXATION_TARGET,
            beginnerMode: true,
          },
          { priority: 'high' }
        );
      }
    }
  };

  const clearCheckedLessonsForSlot = useCallback((subjectId, slotIndex) => {
    const prefix = `${subjectId}:${slotIndex}:`;
    setCheckedLessonsMap((prev) => {
      let changed = false;
      const next = {};
      Object.keys(prev).forEach((k) => {
        if (k.startsWith(prefix)) {
          changed = true;
        } else {
          next[k] = prev[k];
        }
      });
      if (!changed) return prev;
      try {
        localStorage.setItem(`qg_checked_lessons_${todayDateStr || 'today'}`, JSON.stringify(next));
      } catch {
        // Ignora erro de quota do localStorage
      }
      return next;
    });
  }, [todayDateStr]);

  useEffect(() => {
    const handleCleared = (e) => {
      const detail = e?.detail || {};
      if (detail.subjectId !== undefined && detail.slotIndex !== undefined && detail.slotIndex !== null) {
        clearCheckedLessonsForSlot(detail.subjectId, detail.slotIndex);
      }
    };
    window.addEventListener('qg-checked-lessons-cleared', handleCleared);
    return () => window.removeEventListener('qg-checked-lessons-cleared', handleCleared);
  }, [clearCheckedLessonsForSlot]);

  const caveiraStats = useMemo(() => {
    const list = Array.isArray(caveiraQuestions) ? caveiraQuestions.filter(Boolean) : [];
    const total = list.length;
    const hits = list.filter((q) => q && q.hit).length;
    const errors = list.filter((q) => q && !q.hit).length;
    const totalSeconds = list.reduce((acc, q) => acc + (Number(q?.durationSeconds) || 0), 0);
    const avgTimeSec = total > 0 ? Math.round(totalSeconds / total) : 0;

    // Questões respondidas hoje (pela sessão da extensão se for de hoje, ou pelo timestamp das questões)
    const todayFromQuestions = list.filter((q) => {
      if (!q?.timestamp) return false;
      const d = new Date(q.timestamp);
      if (isNaN(d.getTime())) return false;
      const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return dStr === todayDateStr;
    }).length;

    const extSessionToday =
      caveiraSessionStats && caveiraSessionStats.date === todayDateStr
        ? Number(caveiraSessionStats.total) || 0
        : 0;
    const todayAnswered = Math.max(todayFromQuestions, extSessionToday);

    return { total, hits, errors, totalSeconds, avgTimeSec, todayAnswered };
  }, [caveiraQuestions, caveiraSessionStats, todayDateStr]);

  const todayHeaderLabel = useMemo(() => {
    const d = new Date();
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${SHORT_WEEKDAYS[d.getDay()]}, ${day}/${month}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey]);

  const completedToday = useMemo(
    () => (completedTodayDate === todayDateStr ? rawCompletedToday || [] : []),
    [completedTodayDate, todayDateStr, rawCompletedToday]
  );

  const slotProgressToday = useMemo(
    () =>
      completedTodayDate === todayDateStr &&
      rawSlotProgressToday &&
      typeof rawSlotProgressToday === 'object'
        ? rawSlotProgressToday
        : {},
    [completedTodayDate, todayDateStr, rawSlotProgressToday]
  );

  // Resolve os blocos programados para hoje respeitando overrides, carryover e regras v2
  const todaySchedule = useMemo(() => {
    const sanitizeSchedule = (rawSubjects, rawCounts) => {
      const validSubjects = [];
      const validCounts = [];
      (rawSubjects || []).forEach((sId, idx) => {
        if (subjects && subjects[sId]) {
          validSubjects.push(sId);
          validCounts.push(rawCounts?.[idx] ?? 0);
        }
      });
      return { daySubjects: validSubjects, daySlotCounts: validCounts };
    };

    if (calendarOverrides && Array.isArray(calendarOverrides[todayDateStr])) {
      return sanitizeSchedule(
        calendarOverrides[todayDateStr],
        calendarOverrideCounts?.[todayDateStr]
      );
    }

    const todayObj = new Date();
    const shouldShiftCarryover = cycleScheduleType === 'weekly' && (cycleCarryoverOffset || 0) > 0;
    const effectiveCycleIdx =
      cycleScheduleType === 'weekly'
        ? getCycleIndexForDate
          ? getCycleIndexForDate(todayObj, todayObj)
          : ((((cycleWeekStart === 'monday' ? (todayObj.getDay() + 6) % 7 : todayObj.getDay()) - (shouldShiftCarryover ? cycleCarryoverOffset : 0)) % 7) + 7) % 7
        : currentDayIndex || 0;

    const effectiveDateObj = shouldShiftCarryover
      ? new Date(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate() - cycleCarryoverOffset)
      : todayObj;
    const effectiveDateStr = shouldShiftCarryover && getLocalDateStr
      ? getLocalDateStr(effectiveDateObj)
      : todayDateStr;

    if (shouldShiftCarryover && calendarOverrides && Array.isArray(calendarOverrides[effectiveDateStr])) {
      return sanitizeSchedule(
        calendarOverrides[effectiveDateStr],
        calendarOverrideCounts?.[effectiveDateStr]
      );
    }

    const effDow = effectiveDateObj.getDay();
    const matchingRules = (futureScheduleRules || [])
      .filter((r) => {
        if (!r || r.v !== 2 || !r.fromDate || r.fromDate > effectiveDateStr) return false;
        if (cycleScheduleType === 'weekly' && r.dayOfWeek !== undefined) {
          return r.dayOfWeek === effDow;
        }
        return r.dayOfWeek === effDow || r.cycleIndex === effectiveCycleIdx;
      })
      .sort((a, b) => b.fromDate.localeCompare(a.fromDate));

    if (matchingRules.length > 0 && Array.isArray(matchingRules[0].daySlots)) {
      return sanitizeSchedule(matchingRules[0].daySlots, matchingRules[0].slotCounts);
    }

    return sanitizeSchedule(
      Array.isArray(cycle?.[effectiveCycleIdx]) ? cycle[effectiveCycleIdx] : [],
      Array.isArray(cycleSlotCounts?.[effectiveCycleIdx]) ? cycleSlotCounts[effectiveCycleIdx] : []
    );
  }, [
    subjects,
    calendarOverrides,
    calendarOverrideCounts,
    todayDateStr,
    cycleScheduleType,
    cycleWeekStart,
    cycleCarryoverOffset,
    currentDayIndex,
    futureScheduleRules,
    cycle,
    cycleSlotCounts,
    getLocalDateStr,
    getCycleIndexForDate
  ]);

  // Monta os blocos de hoje com aulas sequenciais, aceleração e metadados
  const theoryBlocks = useMemo(() => {
    const simulatedIncrements = {};
    const { daySubjects, daySlotCounts } = todaySchedule;

    return daySubjects
      .map((originalSubId, slotIndex) => {
        let subjectId = originalSubId;
        let subject = subjects[subjectId];
        if (!subject) return null;

        const isSlotCompleted = completedToday.includes(slotIndex);

        let isDoubled = false;
        let isReplaced = false;
        if (!isSlotCompleted && isSubjectFullyDone(subject)) {
          const action = subject.onCompleteAction || 'keep_fixed';
          if (action === 'replace' && subject.replacementSubjectId && subjects[subject.replacementSubjectId]) {
            const rep = subjects[subject.replacementSubjectId];
            if (!isSubjectFullyDone(rep)) {
              subjectId = subject.replacementSubjectId;
              subject = rep;
              isReplaced = true;
            }
          } else if (action === 'double_remaining') {
            const fallbackId = daySubjects.find(
              (sId) => sId !== originalSubId && subjects[sId] && !isSubjectFullyDone(subjects[sId])
            );
            if (fallbackId && subjects[fallbackId]) {
              subjectId = fallbackId;
              subject = subjects[fallbackId];
              isDoubled = true;
            }
          }
        }

        let activeTopic = null;
        let currentCompleted = 0;
        let currentTotal = 0;
        let blockCount = 1;
        let blockOrigSec = 0;
        let blockAccelSec = 0;
        let plannedLessons = [];
        let goalMin = 0;
        const spd = Math.max(0.5, Number(subject.speed) || 1);

        const subjectTopics = subject.topics || [];
        const subjectTotalLessons = subjectTopics.reduce((acc, tp) => acc + (Number(tp?.total) || 0), 0);
        const subjectCompletedBase = subjectTopics.reduce(
          (acc, tp) => acc + Math.min(Number(tp?.total) || 0, Number(tp?.completed) || 0),
          0
        );
        const priorSubjectIncrement = simulatedIncrements[subjectId] || 0;
        const subjectCompletedBefore = subjectCompletedBase + priorSubjectIncrement;

        const slotProgress = slotProgressToday?.[slotIndex];
        const isValidSlotProgress =
          !isSlotCompleted &&
          slotProgress &&
          (!slotProgress.subjectId || slotProgress.subjectId === subjectId) &&
          Number(slotProgress.target) > 0;
        const watchedInSlotToday = isValidSlotProgress ? Math.max(0, Number(slotProgress.watched) || 0) : 0;
        const targetLessonsInSlot = isValidSlotProgress ? Math.max(1, Number(slotProgress.target) || 1) : 0;
        const remainingInSlotToday = targetLessonsInSlot > 0 ? Math.max(1, targetLessonsInSlot - watchedInSlotToday) : 0;

        if (!isSlotCompleted) {
          let tempIncrement = priorSubjectIncrement;
          const topics = subjectTopics;

          for (const t of topics) {
            const remaining = (Number(t.total) || 0) - (Number(t.completed) || 0);
            if (tempIncrement < remaining) {
              activeTopic = t;
              currentCompleted = (Number(t.completed) || 0) + tempIncrement;
              currentTotal = Number(t.total) || 0;

              const customSlotLessons = !isDoubled && !isReplaced ? Math.floor(Number(daySlotCounts?.[slotIndex]) || 0) : 0;
              const baseLessonsN = customSlotLessons > 0 ? customSlotLessons : Math.floor(Number(subject.lessonsPerBlock) || 0);
              const lessonsN = remainingInSlotToday > 0 ? remainingInSlotToday : baseLessonsN;
              goalMin = remainingInSlotToday > 0
                ? 0
                : customSlotLessons > 0
                  ? 0
                  : Number(subject.timeGoalMinutes || subjectTimeGoal?.[subjectId]) || 0;

              if (goalMin > 0 || lessonsN > 0) {
                const remainingInTopic = currentTotal - currentCompleted;
                const suggestion = calculateLessonsForGoal(
                  t.lessons || [],
                  currentCompleted,
                  spd,
                  goalMin,
                  currentTotal,
                  lessonsN
                );
                blockCount = Math.min(remainingInTopic, Math.max(1, suggestion.count));
                blockAccelSec = suggestion.totalAccelSec;
                blockOrigSec = suggestion.totalOrigSec;
                plannedLessons = suggestion.lessonsList;
              } else {
                blockCount = 1;
                const lessonEntry = t.lessons?.[currentCompleted];
                const lessonName = lessonEntry?.name || `${t.name} - Aula ${currentCompleted + 1}`;
                const durStr = lessonEntry?.duration || '';
                const origSec = parseDurationToSeconds(durStr) || 3600;
                blockOrigSec = origSec;
                blockAccelSec = Math.round(origSec / spd);
                plannedLessons = [
                  {
                    index: currentCompleted,
                    name: lessonName,
                    origSec,
                    accelSec: blockAccelSec,
                    durStr
                  }
                ];
              }

              simulatedIncrements[subjectId] = (simulatedIncrements[subjectId] || 0) + blockCount;
              break;
            } else {
              tempIncrement -= Math.max(0, remaining);
            }
          }
        }

        const slotTargetCount = targetLessonsInSlot > 0 ? targetLessonsInSlot : blockCount;

        return {
          slotIndex,
          subjectId,
          subject,
          isSlotCompleted,
          isDoubled,
          isReplaced,
          activeTopic,
          currentCompleted,
          currentTotal,
          subjectCompletedBefore,
          subjectTotalLessons,
          blockCount,
          watchedInSlotToday,
          slotTargetCount,
          blockOrigSec,
          blockAccelSec,
          plannedLessons,
          goalMin,
          spd
        };
      })
      .filter(Boolean);
  }, [todaySchedule, subjects, completedToday, slotProgressToday, subjectTimeGoal]);

  // Fila de revisões pendentes para hoje (Caveira primeiro para embutir inline na coluna direita)
  const dueReviews = useMemo(() => {
    const due = (reviews || []).filter((r) => r && (!todayDateStr || r.nextDateStr <= todayDateStr));
    return due.sort((a, b) => {
      const aCav = isCaveiraCard(a) ? 0 : 1;
      const bCav = isCaveiraCard(b) ? 0 : 1;
      if (aCav !== bCav) return aCav - bCav;
      return String(a.nextDateStr || '').localeCompare(String(b.nextDateStr || ''));
    });
  }, [reviews, todayDateStr]);

  const dueProgressiveReviews = useMemo(
    () => (progressiveReviews || []).filter((r) => r && !r.mastered && (!todayDateStr || r.nextDateStr <= todayDateStr)),
    [progressiveReviews, todayDateStr]
  );
  const reviewTimer = useReviewSessionTimer({ todayDateStr, addStudyMinutes });
  const unifiedQueue = useUnifiedReviewQueue({
    todayStr: todayDateStr,
    dueFsrsReviews: dueReviews,
    dueProgressiveReviews,
    allProgressiveReviews: progressiveReviews,
    isGateStarted: reviewTimer.isActive,
  });
  const reviewLock = useMemo(
    () => getPendingReviewsLockStatus({ reviews, progressiveReviews, todayStr: todayDateStr }),
    [reviews, progressiveReviews, todayDateStr]
  );
  const totalDueCount = unifiedQueue.totalItemsCount;
  const activeReview = unifiedQueue.activeReview;
  const reviewSubjectSummary = useMemo(
    () =>
      summarizeDueReviewsBySubject(
        unifiedQueue.sortedQueue.map((entry) =>
          entry.queueKind === 'progressive'
            ? {
                subjectId: entry.item?.subjectId,
                customSubjectName: entry.item?.subjectName,
                questionCount: entry.adaptiveQuestions,
              }
            : {
                ...entry.item,
                questionCount: 1,
              }
        ),
        subjects
      ),
    [unifiedQueue.sortedQueue, subjects]
  );
  const timedSubmitMeta = useMemo(() => ({ skipDefaultMinutes: true }), []);
  const completedSlotsCount = theoryBlocks.filter((b) => b.isSlotCompleted).length;
  const totalTheoryAccelSec = useMemo(
    () =>
      theoryBlocks.reduce((acc, b) => {
        if (b.isSlotCompleted) return acc;
        if (!b.plannedLessons || b.plannedLessons.length === 0) {
          return acc + (Number(b.blockAccelSec) || 0);
        }
        const remainingBlockSec = b.plannedLessons.reduce((subAcc, les, lIdx) => {
          const checkKey = `${b.subjectId}:${b.slotIndex}:${b.activeTopic?.id || 'topic'}:${les.index ?? lIdx}`;
          if (checkedLessonsMap[checkKey]) return subAcc;
          const origSec = Number(les.origSec) || parseDurationToSeconds(les.durStr) || 0;
          const accelSec = Number(les.accelSec) || (origSec > 0 ? Math.round(origSec / b.spd) : 0);
          return subAcc + accelSec;
        }, 0);
        return acc + remainingBlockSec;
      }, 0),
    [theoryBlocks, checkedLessonsMap]
  );
  const hasAcceleratedTheory = useMemo(
    () => theoryBlocks.some((b) => !b.isSlotCompleted && (Number(b.blockAccelSec) || 0) > 0 && b.spd > 1),
    [theoryBlocks]
  );

  const delayedInfoBySlot = useMemo(() => {
    const map = {};
    if (typeof localStorage === 'undefined' || !todayDateStr) return map;
    for (const block of theoryBlocks) {
      if (!block || block.isSlotCompleted || !block.activeTopic) continue;
      const info = findDelayedCheckedLessonsInStorage(localStorage, {
        subjectId: block.subjectId,
        topicId: block.activeTopic.id,
        plannedLessons: block.plannedLessons,
        todayDateStr,
      });
      if (info?.delayedDateStr) {
        map[block.slotIndex] = info;
      }
    }
    return map;
  }, [theoryBlocks, todayDateStr]);

  // Pré-carrega em segundo plano as próximas aulas de Teoria e Revisões Progressivas pendentes
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const block of (theoryBlocks || []).slice(0, 3)) {
        if (!block?.activeTopic || block.isSlotCompleted) continue;
        const checkedInBlock = (block.plannedLessons || []).filter((les, lIdx) =>
          Boolean(checkedLessonsMap[getLessonCheckKey(block, les, lIdx)])
        );
        const delayedInfo = checkedInBlock.length === 0 ? delayedInfoBySlot?.[block.slotIndex] : null;
        const activeSelection =
          checkedInBlock.length > 0
            ? checkedInBlock
            : delayedInfo?.delayedLessons?.length > 0
              ? delayedInfo.delayedLessons
              : (block.plannedLessons || []);
        const lessonNames = activeSelection.map((pl) => pl?.name).filter(Boolean);
        if (lessonNames.length === 0 && !block.activeTopic?.name) continue;
        prefetchCuratedBatch({
          subjectId: block.subjectId,
          subjectName: block.subject?.name || '',
          topicName: block.activeTopic.name || '',
          title: lessonNames[0] || block.activeTopic.name || '',
          lessonNames,
          difficultyIds: [INITIAL_FIXATION_DIFFICULTY_ID],
          targetCount: INITIAL_FIXATION_TARGET,
          beginnerMode: true,
        });
      }
      for (const rev of (dueProgressiveReviews || []).slice(0, 2)) {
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
          difficultyIds: [diffId],
          targetCount: Number(rev.targetQuestions) || 5,
          curatedBeginnerMode: diffId === 2,
        });
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [theoryBlocks, dueProgressiveReviews, checkedLessonsMap, delayedInfoBySlot]);

  const openLessonModal = (block, skipPrePrompt) => {
    if (reviewLock.isLessonCompletionLocked) {
      toast.error(reviewLock.reason);
      return;
    }
    if (!block?.activeTopic || !setClassConfirmModal) return;
    const {
      activeTopic,
      currentCompleted,
      plannedLessons,
      blockCount,
      slotTargetCount,
      goalMin,
      subjectId,
      slotIndex
    } = block;
    const remainingLessons = (activeTopic.lessons || []).slice(currentCompleted, activeTopic.total);
    const checkedInBlock = (plannedLessons || []).filter((les, lIdx) =>
      Boolean(checkedLessonsMap[getLessonCheckKey(block, les, lIdx)])
    );
    const delayedInfo = checkedInBlock.length === 0 ? delayedInfoBySlot?.[slotIndex] : null;
    const delayedLessons = delayedInfo?.delayedLessons || [];
    const activeSelection =
      checkedInBlock.length > 0
        ? checkedInBlock
        : delayedLessons.length > 0
          ? delayedLessons
          : (plannedLessons || []);
    const blockLessonNames = activeSelection.map((pl) => pl?.name).filter(Boolean);
    const firstName = activeSelection?.[0]?.name || plannedLessons?.[0]?.name || '';
    const firstDur = activeSelection?.[0]?.durStr || plannedLessons?.[0]?.durStr || '';

    setClassConfirmModal({
      subjectId,
      slotIndex,
      topicId: activeTopic.id,
      topicName: activeTopic.name,
      lessonNames: blockLessonNames.length > 0 ? blockLessonNames : firstName ? [firstName] : [],
      allRemainingLessonNames: remainingLessons.map((l) => l?.name).filter(Boolean),
      maxClasses: Math.max(1, (Number(activeTopic.total) || 0) - (Number(activeTopic.completed) || 0)),
      lessonDuration: firstDur,
      allLessonsDurations: remainingLessons.map((l) => l?.duration || '60:00'),
      suggestedClasses:
        checkedInBlock.length > 0
          ? checkedInBlock.length
          : delayedLessons.length > 0
            ? delayedLessons.length
            : blockCount,
      plannedBlockCount: slotTargetCount || (plannedLessons || []).length || blockCount || 1,
      timeGoalMinutes: goalMin || null,
      ...(delayedInfo?.delayedDateStr ? { initialStudyDate: delayedInfo.delayedDateStr } : {}),
      skipPrePrompt,
      onConfirmed: () => clearCheckedLessonsForSlot(subjectId, slotIndex)
    });
  };

  return (
    <div className="fade-in w-full pb-6 space-y-5">
      <ActiveMissionBanner />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* COLUNA ESQUERDA: TEORIA */}
        <section
          data-tour="hoje-teoria"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <BookOpen className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                Teoria de hoje
              </h2>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums flex-wrap">
              {totalTheoryAccelSec > 0 && (
                <>
                  <span
                    className="inline-flex items-center gap-1.5"
                    title="Tempo restante somado das aulas pendentes de hoje"
                  >
                    {hasAcceleratedTheory ? (
                      <Zap className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                    )}
                    <span className="font-mono text-sm font-extrabold tracking-tight bg-gradient-to-r from-amber-600 via-orange-500 to-amber-500 dark:from-amber-300 dark:via-amber-400 dark:to-orange-400 bg-clip-text text-transparent">
                      {formatSecondsToFriendly(totalTheoryAccelSec)}
                    </span>
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{todayHeaderLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                {theoryBlocks.length > 0 ? `${completedSlotsCount}/${theoryBlocks.length} concluídos` : 'Sem blocos'}
              </span>
            </div>
          </div>

          {reviewLock.isLessonCompletionLocked && (
            <div
              data-testid="lesson-completion-locked-banner"
              className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200"
            >
              <Lock className="w-4 h-4 text-amber-500 shrink-0" />
              <div className="min-w-0">
                <span className="font-semibold">Conclusão de novas aulas bloqueada: </span>
                <span className="text-amber-700/90 dark:text-amber-200/85">
                  conclua {reviewLock.totalPendingCount} {reviewLock.totalPendingCount === 1 ? 'revisão pendente' : 'revisões pendentes'} na fila ao lado antes de finalizar a aula de hoje.
                </span>
              </div>
            </div>
          )}

          {theoryBlocks.length === 0 ? (
            <div className="my-auto py-8 px-4 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-850 border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto">
                <Calendar className="w-5 h-5 text-slate-400" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Nenhum bloco programado para hoje
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Adicione disciplinas no Calendário ou configure seu Cronograma semanal para ver suas aulas aqui.
                </p>
              </div>
              {onGoToTab && (
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onGoToTab('calendario')}
                    className="h-9 px-3.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 transition-colors cursor-pointer"
                  >
                    Abrir calendário
                  </button>
                  <button
                    type="button"
                    onClick={() => onGoToTab('cronograma')}
                    className="h-9 px-3.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Ver cronograma
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {theoryBlocks.map((block) => {
                const textColorClass = getSubjectTextColorClass(block.subject?.color);
                const accentBorderClass = getSubjectAccentBorderClass(block.subject?.color);
                const displayTotalLessons = block.subjectTotalLessons > 0 ? block.subjectTotalLessons : block.currentTotal;
                const startBase = block.subjectTotalLessons > 0 ? block.subjectCompletedBefore : block.currentCompleted;
                const remainingLessons = Math.max(0, displayTotalLessons - startBase);
                const aulaBadgeText = remainingLessons === 1
                  ? 'Falta 1 aula'
                  : `Faltam ${remainingLessons} aulas`;

                const checkedCountInBlock = (block.plannedLessons || []).reduce((count, les, lIdx) => {
                  const key = getLessonCheckKey(block, les, lIdx);
                  return count + (checkedLessonsMap[key] ? 1 : 0);
                }, 0);
                const delayedInfo = checkedCountInBlock === 0 ? delayedInfoBySlot?.[block.slotIndex] : null;
                const delayedBrDate = delayedInfo?.delayedDateStr
                  ? `${delayedInfo.delayedDateStr.slice(8, 10)}/${delayedInfo.delayedDateStr.slice(5, 7)}`
                  : '';
                const hasMoreLessonsInSubject = (block.subject?.topics || []).some(
                  (t) => (Number(t?.completed) || 0) < (Number(t?.total) || 0)
                );

                const remainingBlockAccelSec = (block.plannedLessons || []).reduce((acc, les, lIdx) => {
                  const key = getLessonCheckKey(block, les, lIdx);
                  if (checkedLessonsMap[key]) return acc;
                  const origSec = Number(les.origSec) || parseDurationToSeconds(les.durStr) || 0;
                  const accelSec = Number(les.accelSec) || (origSec > 0 ? Math.round(origSec / block.spd) : 0);
                  return acc + accelSec;
                }, 0);

                const totalTimeText = remainingBlockAccelSec > 0
                  ? formatSecondsToFriendly(remainingBlockAccelSec)
                  : block.blockAccelSec > 0 && checkedCountInBlock > 0
                    ? 'Pronto'
                    : block.blockAccelSec > 0
                      ? formatSecondsToFriendly(block.blockAccelSec)
                      : '';

                return (
                  <div
                    key={`${block.subjectId}-${block.slotIndex}`}
                    className="py-4 first:pt-4 last:pb-1"
                  >
                    <div className={`border-l-2 pl-3.5 space-y-3 ${block.isSlotCompleted ? 'border-emerald-500/60' : accentBorderClass}`}>
                      {/* Cabeçalho limpo do bloco */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div
                            className="flex items-center gap-1.5 flex-nowrap min-w-0"
                            title={block.activeTopic?.name ? `${block.subject.name} / ${block.activeTopic.name}` : block.subject.name}
                          >
                            <h3 className={`text-sm font-bold tracking-tight whitespace-nowrap shrink-0 max-w-[50%] truncate ${textColorClass}`}>
                              {block.subject.name}
                            </h3>
                            {block.activeTopic?.name && (
                              <>
                                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 shrink-0">/</span>
                                <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate min-w-0">
                                  {block.activeTopic.name}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {!block.isSlotCompleted && (
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums flex-wrap">
                            {delayedBrDate && (
                              <>
                                <span
                                  className="px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/25 text-amber-700 dark:text-amber-300 font-semibold text-[11px]"
                                  title={`Aula marcada como assistida em ${delayedBrDate} aguardando fixação`}
                                >
                                  Fixação atrasada ({delayedBrDate})
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            {(block.isReplaced || block.isDoubled) && (
                              <>
                                <span className="font-medium text-slate-600 dark:text-slate-300">
                                  {block.isReplaced ? 'Substituída' : 'Dobrada 2x'}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            {block.watchedInSlotToday > 0 && block.slotTargetCount > 1 && (
                              <>
                                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                                  {block.watchedInSlotToday}/{block.slotTargetCount} hoje
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            {block.activeTopic && remainingLessons > 0 && (
                              <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">
                                {aulaBadgeText}
                              </span>
                            )}
                            {totalTimeText && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                  {totalTimeText === 'Pronto' ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 stroke-[2.75] shrink-0" />
                                      <span className="text-[13px] font-bold text-emerald-600 dark:text-emerald-400">
                                        Pronto
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      {block.spd > 1 ? (
                                        <Zap className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                                      ) : (
                                        <Clock className="w-3.5 h-3.5 text-amber-500/85 dark:text-amber-400/85 shrink-0" />
                                      )}
                                      <span className="text-[13px] font-extrabold tracking-tight bg-gradient-to-r from-amber-600 via-orange-500 to-amber-500 dark:from-amber-300 dark:via-amber-400 dark:to-orange-400 bg-clip-text text-transparent">
                                        {totalTimeText}
                                      </span>
                                    </>
                                  )}
                                </span>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {block.isSlotCompleted ? (
                        <div className="py-2.5 px-3 rounded-lg bg-emerald-500/8 border border-emerald-500/20 flex items-center justify-between gap-2 text-emerald-600 dark:text-emerald-400">
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle className="w-4 h-4 shrink-0" />
                            <span className="text-xs font-semibold truncate">
                              Aula assistida · Bloco concluído hoje
                            </span>
                          </div>
                          {hasMoreLessonsInSubject && typeof reopenTodaySlot === 'function' && (
                            <button
                              type="button"
                              onClick={() => reopenTodaySlot(block.slotIndex)}
                              title="Se a aula concluída era atrasada de outro dia, libera a próxima aula neste bloco"
                              className="shrink-0 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              Liberar próxima →
                            </button>
                          )}
                        </div>
                      ) : block.activeTopic ? (
                        <>
                          {/* Lista de aulas planejadas com caixa de seleção individual e tempo estilizado */}
                          <div className="space-y-1">
                            {block.plannedLessons.map((les, lIdx) => {
                              const checkKey = getLessonCheckKey(block, les, lIdx);
                              const isLessonChecked = Boolean(checkedLessonsMap[checkKey]);
                              const origSec = Number(les.origSec) || parseDurationToSeconds(les.durStr) || 0;
                              const accelSec = Number(les.accelSec) || (origSec > 0 ? Math.round(origSec / block.spd) : 0);
                              const clockLabel = accelSec > 0 ? formatSecondsToClock(accelSec) : les.durStr || '';

                              const lessonEntry = block.activeTopic?.lessons?.[les.index ?? lIdx];
                              const directUrl = resolveCaveiraLessonHref({
                                lessonEntry,
                                lessonName: les.name,
                                topic: block.activeTopic,
                                subject: block.subject,
                                caveiraCourseIndexMap,
                              });

                              return (
                                <div
                                  key={lIdx}
                                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 text-sm leading-snug"
                                >
                                  <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={isLessonChecked}
                                    aria-label={isLessonChecked ? `Desmarcar aula ${les.name}` : `Marcar aula ${les.name}`}
                                    onClick={() => toggleLessonChecked(checkKey, block)}
                                    className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 ${
                                      isLessonChecked
                                        ? 'bg-emerald-500 border-emerald-500 text-white dark:text-slate-950'
                                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-sky-500 dark:hover:border-sky-400'
                                    }`}
                                  >
                                    {isLessonChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </button>

                                  <a
                                    href={directUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="group relative flex items-center gap-2 min-w-0 px-1.5 py-1.5 rounded-lg border border-transparent hover:bg-sky-500/[0.08] dark:hover:bg-sky-400/[0.1] hover:border-sky-500/25 dark:hover:border-sky-400/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 transition-colors cursor-pointer"
                                    title={`Assistir "${les.name}" diretamente no Caveira`}
                                  >
                                    <span
                                      className={`font-medium break-words line-clamp-2 min-w-0 flex-1 transition-colors ${
                                        isLessonChecked
                                          ? 'line-through text-slate-400 dark:text-slate-500'
                                          : 'text-slate-700 dark:text-slate-200 group-hover:text-sky-700 dark:group-hover:text-sky-300'
                                      }`}
                                    >
                                      {les.name}
                                    </span>
                                    <span className="hidden sm:inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-400 text-[11px] font-semibold whitespace-nowrap shrink-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                                      <span>Assistir</span>
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </span>
                                  </a>

                                  {clockLabel && (
                                    <span
                                      className={`inline-flex items-center justify-end gap-1 font-mono tabular-nums whitespace-nowrap text-right transition-colors ${
                                        isLessonChecked
                                          ? 'text-slate-400 dark:text-slate-600 line-through'
                                          : 'text-emerald-600 dark:text-emerald-400'
                                      }`}
                                    >
                                      {!isLessonChecked && (
                                        accelSec > 0 && block.spd > 1 ? (
                                          <Zap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                        ) : (
                                          <Clock className="w-3.5 h-3.5 text-emerald-600/85 dark:text-emerald-400/90 shrink-0" />
                                        )
                                      )}
                                      <span className="inline-flex items-baseline gap-1">
                                        <span
                                          className={`text-[13.5px] tracking-tight ${
                                            isLessonChecked ? 'font-medium' : 'font-bold'
                                          }`}
                                        >
                                          {clockLabel}
                                        </span>
                                        {accelSec > 0 && block.spd > 1 && (
                                          <span
                                            className={`text-[11px] font-semibold ${
                                              isLessonChecked
                                                ? 'text-slate-400 dark:text-slate-600'
                                                : 'text-emerald-700/80 dark:text-emerald-300/90'
                                            }`}
                                          >
                                            {block.spd}x
                                          </span>
                                        )}
                                      </span>
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Ação única para concluir a aula via exercícios de fixação */}
                          <div className="pt-1">
                            <button
                              type="button"
                              disabled={reviewLock.isLessonCompletionLocked}
                              onClick={() => openLessonModal(block, true)}
                              title={
                                reviewLock.isLessonCompletionLocked
                                  ? reviewLock.reason
                                  : activeDiffSummary
                                    ? `Fazer exercícios de fixação para concluir a aula (${activeDiffSummary})`
                                    : 'Fazer exercícios de fixação para concluir a aula'
                              }
                              className={`w-full h-10 px-4 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors min-w-0 ${
                                reviewLock.isLessonCompletionLocked
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed'
                                  : 'bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 cursor-pointer'
                              }`}
                            >
                              {reviewLock.isLessonCompletionLocked ? (
                                <Lock className="w-4 h-4 shrink-0" />
                              ) : (
                                <Target className="w-4 h-4 shrink-0" />
                              )}
                              <span className="truncate">
                                {reviewLock.isLessonCompletionLocked
                                  ? `Conclua ${reviewLock.totalPendingCount} revisão(ões) pendente(s) para liberar`
                                  : checkedCountInBlock > 0 && checkedCountInBlock < block.plannedLessons.length
                                    ? `Fazer exercícios de fixação para concluir (${checkedCountInBlock} ${checkedCountInBlock === 1 ? 'selecionada' : 'selecionadas'})`
                                    : delayedBrDate
                                      ? `Finalizar fixação atrasada (${delayedBrDate}) e liberar próxima`
                                      : 'Fazer exercícios de fixação para concluir a aula'}
                              </span>
                              <FixationPrefetchPill
                                missionConfig={{
                                  subjectName: block.subject?.name || '',
                                  topicName: block.activeTopic?.name || '',
                                  lessonNames: (
                                    checkedCountInBlock > 0
                                      ? block.plannedLessons.filter((les, lIdx) => Boolean(checkedLessonsMap[getLessonCheckKey(block, les, lIdx)]))
                                      : delayedInfo?.delayedLessons?.length > 0
                                        ? delayedInfo.delayedLessons
                                        : (block.plannedLessons || [])
                                  ).map((pl) => pl?.name).filter(Boolean),
                                  difficultyIds: [INITIAL_FIXATION_DIFFICULTY_ID],
                                  beginnerMode: true,
                                }}
                              />
                              <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-85" />
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="py-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          Disciplina 100% concluída.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* COLUNA DIREITA: REVISÃO */}
        <section
          data-tour="hoje-revisoes"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4 flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pb-3.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <BrainCircuit className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                  Fila de revisão
                </h2>
              </div>

              <span
                aria-hidden="true"
                className="hidden sm:inline-block h-3.5 w-px bg-slate-200 dark:bg-slate-800 shrink-0"
              />

              {totalDueCount > 0 ? (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 min-w-0">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span className="leading-snug">
                    {unifiedQueue.dueProgressiveCount > 0 ? (
                      <>
                        Você tem{' '}
                        <strong className="font-mono font-bold tabular-nums">
                          {unifiedQueue.totalQuestionsEstimate}
                        </strong>{' '}
                        questões ({totalDueCount} itens) para revisar hoje.
                      </>
                    ) : (
                      <>
                        Você tem{' '}
                        <strong className="font-mono font-bold tabular-nums">
                          {unifiedQueue.totalQuestionsEstimate}
                        </strong>{' '}
                        {unifiedQueue.totalQuestionsEstimate === 1 ? 'questão agendada' : 'questões agendadas'} para revisar hoje.
                      </>
                    )}
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 min-w-0">
                  <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="leading-snug">Nenhuma revisão pendente para hoje.</span>
                </div>
              )}
            </div>

            {unifiedQueue.totalItemsCount > 1 && reviewTimer.isActive ? (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={unifiedQueue.safeQueueIndex <= 0}
                  onClick={() => unifiedQueue.setSelectedQueueIndex((i) => Math.max(0, i - 1))}
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                  aria-label="Questão anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono font-semibold tabular-nums px-2 text-slate-600 dark:text-slate-300">
                  {unifiedQueue.safeQueueIndex + 1}/{unifiedQueue.totalItemsCount}
                </span>
                <button
                  type="button"
                  disabled={unifiedQueue.safeQueueIndex >= unifiedQueue.totalItemsCount - 1}
                  onClick={() => unifiedQueue.setSelectedQueueIndex((i) => Math.min(unifiedQueue.totalItemsCount - 1, i + 1))}
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                  aria-label="Próxima questão"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <span className={`text-xs font-medium shrink-0 ${totalDueCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {totalDueCount > 0 ? `${totalDueCount} ${totalDueCount === 1 ? 'pendente' : 'pendentes'}` : 'Em dia'}
              </span>
            )}
          </div>

          {/* Fila Unificada: Revisões de Aula + FSRS diretamente no fluxo */}
          {unifiedQueue.totalItemsCount > 0 ? (
            reviewTimer.status === 'idle' ? (
              <ReviewSessionStartGate
                dueCount={unifiedQueue.totalQuestionsEstimate}
                progressiveCount={unifiedQueue.dueProgressiveCount}
                fsrsCount={unifiedQueue.dueFsrsCount}
                deferredProgressiveCount={unifiedQueue.deferredProgressiveCount}
                subjectSummary={reviewSubjectSummary}
                todayTotalSec={reviewTimer.todayTotalSec}
                onStart={reviewTimer.startSession}
              />
            ) : (() => {
              const effectiveFullscreen = isReviewFullscreen && reviewTimer.isActive;
              const isProgEntry = unifiedQueue.currentQueueEntry?.queueKind === 'progressive';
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
              ) : isProgEntry && unifiedQueue.isProgressiveLoading ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/60 p-6 text-center space-y-2">
                  <RefreshCw className="w-5 h-5 text-sky-500 animate-spin mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Preparando questões inéditas da revisão...
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Curadoria automática filtrando apenas o assunto estudado.
                  </p>
                </div>
              ) : isProgEntry && unifiedQueue.progressiveError ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-5 space-y-3 text-center">
                  <AlertTriangle className="w-5 h-5 text-amber-500 mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Não foi possível carregar as questões agora
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {unifiedQueue.progressiveError}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={unifiedQueue.retryProgressiveFetch}
                      className="h-9 px-4 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white cursor-pointer"
                    >
                      Tentar novamente
                    </button>
                    <button
                      type="button"
                      onClick={unifiedQueue.postponeCurrentProgressive}
                      className="h-9 px-4 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Adiar esta revisão para amanhã
                    </button>
                  </div>
                </div>
              ) : isProgEntry && activeReview ? (
                <CaveiraReviewQuestionModal
                  key={activeReview.id}
                  review={activeReview}
                  progressiveMeta={unifiedQueue.progressiveMeta}
                  inline={true}
                  embedded={!effectiveFullscreen}
                  submitMeta={timedSubmitMeta}
                  onClose={() => {}}
                  onCompleted={() => {
                    const isLastInBatch =
                      (unifiedQueue.progressiveMeta?.currentIndex || 1) >=
                      (unifiedQueue.progressiveMeta?.totalQuestions || 1);
                    reviewTimer.recordCompletedItem(
                      isLastInBatch
                        ? Math.max(0, unifiedQueue.totalItemsCount - 1)
                        : unifiedQueue.totalItemsCount
                    );
                  }}
                />
              ) : activeReview && isCaveiraCard(activeReview) ? (
                <CaveiraReviewQuestionModal
                  key={activeReview.id}
                  review={activeReview}
                  inline={true}
                  embedded={!effectiveFullscreen}
                  submitMeta={timedSubmitMeta}
                  onClose={() => {}}
                  onCompleted={() => {
                    unifiedQueue.setSelectedQueueIndex(0);
                    reviewTimer.recordCompletedItem(Math.max(0, unifiedQueue.totalItemsCount - 1));
                  }}
                />
              ) : activeReview ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/60 p-4 space-y-3">
                  <div>
                    <span className="text-xs font-medium text-sky-600 dark:text-sky-400 block">
                      Revisão programada FSRS
                    </span>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                      {subjects?.[activeReview.subjectId]?.name || activeReview.customSubjectName || 'Revisão programada'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReviewModal && setReviewModal(activeReview)}
                    className="w-full h-10 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 transition-colors cursor-pointer"
                  >
                    Avaliar retenção agora
                  </button>
                </div>
              ) : null;

              if (effectiveFullscreen) {
                return (
                  <ReviewExamFullscreenModal
                    isOpen={true}
                    onCloseFullscreen={() => setIsReviewFullscreen(false)}
                    currentIndex={unifiedQueue.safeQueueIndex}
                    totalCount={unifiedQueue.totalItemsCount}
                    onPrev={() => unifiedQueue.setSelectedQueueIndex((i) => Math.max(0, i - 1))}
                    onNext={() => unifiedQueue.setSelectedQueueIndex((i) => Math.min(unifiedQueue.totalItemsCount - 1, i + 1))}
                    timerBarProps={timerBarProps}
                  >
                    {activeCardNode}
                  </ReviewExamFullscreenModal>
                );
              }

              return (
                <div className="space-y-3 flex-1 flex flex-col">
                  <ReviewSessionTimerBar
                    {...timerBarProps}
                    isFullscreen={false}
                    onToggleFullscreen={() => setIsReviewFullscreen(true)}
                  />
                  {activeCardNode}
                </div>
              );
            })()
          ) : (
            <div className="my-auto py-8 px-4 text-center space-y-2">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
                <CheckCircle className="w-5 h-5 text-emerald-500" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Fila de revisão zerada
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                Novas questões do Raio-X Caveira e revisões de aulas concluídas aparecerão aqui automaticamente.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Consistência + Métricas de Questões */}
      <div className="flex flex-col xl:flex-row items-stretch gap-5">
        <StudyConsistencyHeatmap />

        <div className="flex-1 min-w-[260px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between divide-y divide-slate-100 dark:divide-slate-800">
          {(() => {
            const safeGoal = Math.max(5, Number(caveiraDailyGoal) || 50);
            const pct = Math.min(100, Math.round((caveiraStats.todayAnswered / safeGoal) * 100));
            const isGoalMet = caveiraStats.todayAnswered >= safeGoal;
            return (
              <div className="pb-3.5 first:pt-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span>Meta diária de questões</span>
                  </span>
                  {isEditingQGoal ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="5"
                        max="1000"
                        value={qGoalDraft}
                        onChange={(e) => setQGoalDraft(e.target.value)}
                        className="w-16 h-7 px-2 rounded-md border border-sky-500 bg-slate-50 dark:bg-slate-950 text-xs font-mono font-semibold text-center text-slate-900 dark:text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (setCaveiraDailyGoal) setCaveiraDailyGoal(qGoalDraft);
                          setIsEditingQGoal(false);
                        }}
                        className="h-7 px-2.5 rounded-md bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        Salvar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className={`text-xs font-mono font-semibold tabular-nums ${isGoalMet ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-white'}`}>
                        {caveiraStats.todayAnswered}/{safeGoal} ({pct}%)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setQGoalDraft(safeGoal);
                          setIsEditingQGoal(true);
                        }}
                        className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-sky-500 hover:bg-slate-100 dark:hover:bg-slate-850 transition-colors cursor-pointer"
                        title="Alterar meta diária de questões"
                        aria-label="Alterar meta diária de questões"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-850 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isGoalMet ? 'bg-emerald-500' : 'bg-sky-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Questões respondidas
            </span>
            <span className="text-base font-mono font-bold text-slate-900 dark:text-white tabular-nums">
              {caveiraStats.total}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Acertos
            </span>
            <span className="text-base font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {caveiraStats.hits}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Erros
            </span>
            <span className="text-base font-mono font-bold text-red-600 dark:text-red-400 tabular-nums">
              {caveiraStats.errors}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tempo total em questões
            </span>
            <span className="text-sm font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
              {formatDurationHMS(caveiraStats.totalSeconds)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tempo médio por questão
            </span>
            <span className="text-sm font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
              {formatDurationHMS(caveiraStats.avgTimeSec)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
