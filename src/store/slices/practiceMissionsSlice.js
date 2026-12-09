import { toast } from 'sonner';
import { normalizeCourseLookupKey } from '../../lib/courseIndexParser';
import {
  DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID,
  extractCourseIdFromUrl,
  extractModuleIdFromUrl,
  extractVideoIdFromUrl,
  isLegacyPortuguesIniciantesCourse,
  scoreLessonTitleMatch,
} from '../../lib/caveiraLessonLinks';
import {
  DEFAULT_CAVEIRA_QUESTION_PREFS,
  formatDifficultyIdsLabel,
  sanitizeDifficultyIds,
} from '../../lib/caveiraDifficulty';
import {
  INITIAL_FIXATION_TARGET,
  INITIAL_FIXATION_DIFFICULTY_ID,
  PROGRESSIVE_REVIEW_TARGET,
  FIRST_REVIEW_DIFFICULTY_ID,
  getExpandedDifficultyIds,
  addDaysToLocalDateStr,
  computeNextProgressiveReviewState,
  serializeMissionForBridge,
  getMissionSyncSignature,
  isMissionNewerThan,
  doesQuestionMatchMissionSubject,
  resolveFixationCompletionContext,
} from '../../lib/lessonMastery';
import {
  buildSimuladoReinforcementReviews,
  computeAdaptiveReviewQuestionCount,
  getPendingReviewsLockStatus,
} from '../../lib/reviewPriorityEngine';
import { storeRuntime, toSortableIsoDate } from '../helpers/storeHydration';

export const createPracticeMissionsSlice = (set, get) => ({
      // --- MISSÕES ATIVAS DE FIXAÇÃO (10q) & REVISÕES PROGRESSIVAS (5q · 100%) ---
      inQgPracticeModalOpen: false,
      setInQgPracticeModalOpen: (open) => set({ inQgPracticeModalOpen: Boolean(open) }),

      openActiveMissionInCaveira: () => {
        const mission = get().activePracticeMission;
        if (!mission) return;
        const savedPrefs = get().caveiraQuestionPrefs;
        const hasCustomQgPrefs = Boolean(savedPrefs && Number(savedPrefs.updatedAt) > 0);
        const hasExt =
          typeof document !== 'undefined' &&
          document.documentElement.getAttribute('data-qg-caveira-extension-installed') === 'true';

        set({ inQgPracticeModalOpen: false });

        if (!hasExt) {
          window.open('https://app.caveira.com/questions', '_blank', 'noopener');
          return;
        }

        try {
          window.postMessage(
            {
              source: 'QG_WEB_APP',
              type: 'QG_PRF_SYNC_ACTIVE_MISSION',
              payload: { mission: serializeMissionForBridge(mission) },
            },
            window.location.origin
          );
          window.postMessage(
            {
              source: 'QG_WEB_APP',
              type: 'OPEN_CAVEIRA_PRACTICE',
              payload: {
                missionId: mission.id,
                subject: mission.subjectName,
                lessons: mission.lessonNames,
                topic:
                  mission.subtopics.length > 0
                    ? mission.subtopics.slice(0, 3).join(' • ')
                    : mission.lessonNames.join(' • ') || mission.topicName,
                fallbackTopic: mission.topicName,
                subtopics: mission.subtopics,
                rawIndexText: mission.rawIndexText,
                status: 'not_resolved',
                difficultyIds: mission.activeDifficultyIds,
                ...(hasCustomQgPrefs
                  ? {
                      examBoards: Array.isArray(savedPrefs.examBoards) ? savedPrefs.examBoards : [],
                      numberAlternatives: Array.isArray(savedPrefs.numberAlternatives)
                        ? savedPrefs.numberAlternatives
                        : [],
                    }
                  : {}),
              },
            },
            window.location.origin
          );
        } catch (err) {
          console.warn('[QG_WEB_APP] Falha ao abrir Caveira para a missão:', err);
        }
      },

      startPracticeMission: (config = {}) => {
        const type =
          config.type === 'progressive_review'
            ? 'progressive_review'
            : config.type === 'free_practice'
              ? 'free_practice'
              : 'lesson_fixation';
        if (type === 'lesson_fixation' && !config.bypassReviewLock) {
          const lockStatus = getPendingReviewsLockStatus({
            reviews: get().reviews,
            progressiveReviews: get().progressiveReviews,
            todayStr: get().getLocalDateStr(),
          });
          if (lockStatus.isLessonCompletionLocked) {
            toast.error(lockStatus.reason);
            return null;
          }
        }
        const baseDiffId = Number(config.baseDifficultyId) || (type === 'lesson_fixation' ? INITIAL_FIXATION_DIFFICULTY_ID : FIRST_REVIEW_DIFFICULTY_ID);
        const initialDiffIds = sanitizeDifficultyIds(
          Array.isArray(config.difficultyIds) && config.difficultyIds.length > 0
            ? config.difficultyIds
            : [baseDiffId]
        );
        const targetCount = Math.max(
          1,
          Number(config.targetCount) || (type === 'progressive_review' ? PROGRESSIVE_REVIEW_TARGET : INITIAL_FIXATION_TARGET)
        );
        const missionId = config.id || `mission_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const now = Date.now();
        const curatedBeginnerMode =
          config.curatedBeginnerMode !== undefined
            ? Boolean(config.curatedBeginnerMode)
            : (type === 'lesson_fixation' || (type === 'free_practice' && initialDiffIds.includes(2)));
        const mission = {
          id: missionId,
          ownerUserId: get().user?.id || null,
          type,
          status: 'active',
          title: String(config.title || config.topicName || config.subjectName || 'Prática Caveira').trim(),
          subjectId: config.subjectId || '',
          subjectName: String(config.subjectName || '').trim(),
          topicName: String(config.topicName || '').trim(),
          lessonNames: Array.isArray(config.lessonNames) ? config.lessonNames.filter(Boolean) : [],
          subtopics: Array.isArray(config.subtopics) ? config.subtopics.filter(Boolean) : [],
          rawIndexText: String(config.rawIndexText || ''),
          baseDifficultyId: baseDiffId,
          activeDifficultyIds: initialDiffIds,
          targetCount,
          curatedBeginnerMode,
          minAccuracyPct: Number(config.minAccuracyPct) || 85,
          requirePerfectScore: type === 'progressive_review',
          answeredQuestionIds: [],
          hits: 0,
          errors: 0,
          startedAt: now,
          updatedAt: now,
          reviewId: config.reviewId || null,
          lessonContext: config.lessonContext || null,
          finishedSeries: Array.isArray(config.finishedSeries) ? config.finishedSeries : [],
        };

        const hasExt = typeof document !== 'undefined' && document.documentElement.getAttribute('data-qg-caveira-extension-installed') === 'true';
        const openInQg = config.mode !== 'external_caveira';

        set({
          activePracticeMission: mission,
          inQgPracticeModalOpen: openInQg,
        });

        if (hasExt) {
          try {
            window.postMessage(
              {
                source: 'QG_WEB_APP',
                type: 'QG_PRF_SYNC_ACTIVE_MISSION',
                payload: { mission: serializeMissionForBridge(mission) },
              },
              window.location.origin
            );
          } catch (err) {
            console.warn('[QG_WEB_APP] Falha ao sincronizar missão ativa:', err);
          }
          if (!openInQg) {
            get().openActiveMissionInCaveira();
          }
          const diffLabel = formatDifficultyIdsLabel(mission.activeDifficultyIds);
          if (!openInQg) {
            toast.success(
              `${type === 'lesson_fixation' ? 'Fixação iniciada' : type === 'progressive_review' ? 'Revisão iniciada' : 'Prática iniciada'}: ${mission.targetCount} questões (${diffLabel})`
            );
          }
        } else if (!openInQg) {
          window.open('https://app.caveira.com/questions', '_blank', 'noopener');
          toast.info('Extensão não detectada nesta aba. Missão salva no QG.');
        }

        return mission;
      },

      expandActiveMissionDifficulty: ({ external = false } = {}) => {
        const mission = get().activePracticeMission;
        if (!mission || mission.status !== 'active') return null;
        const expanded = getExpandedDifficultyIds(mission.activeDifficultyIds, mission.baseDifficultyId);
        if (expanded.join(',') === sanitizeDifficultyIds(mission.activeDifficultyIds).join(',')) {
          toast.info('Todos os níveis vizinhos já estão incluídos.');
          return mission;
        }
        const updated = {
          ...mission,
          activeDifficultyIds: expanded,
          updatedAt: Date.now(),
        };
        const hasExt =
          typeof document !== 'undefined' &&
          document.documentElement.getAttribute('data-qg-caveira-extension-installed') === 'true';
        const openInQg = hasExt && !external;

        set({
          activePracticeMission: updated,
          ...(openInQg ? { inQgPracticeModalOpen: true } : {}),
        });
        try {
          window.postMessage(
            {
              source: 'QG_WEB_APP',
              type: 'QG_PRF_SYNC_ACTIVE_MISSION',
              payload: { mission: serializeMissionForBridge(updated) },
            },
            window.location.origin
          );
        } catch (err) {
          console.warn('[QG_WEB_APP] Falha ao sincronizar missão expandida:', err);
        }
        if (!openInQg) {
          get().openActiveMissionInCaveira();
        }
        toast.info(`Faixa expandida para: ${formatDifficultyIdsLabel(expanded)}`);
        return updated;
      },

      cancelActivePracticeMission: () => {
        const cur = get().activePracticeMission;
        if (!cur) return;
        set({ activePracticeMission: null });
        try {
          window.postMessage(
            {
              source: 'QG_WEB_APP',
              type: 'QG_PRF_CLEAR_ACTIVE_MISSION',
              payload: { missionId: cur.id || null },
            },
            window.location.origin
          );
        } catch (_) {}
        toast.info('Missão ativa cancelada.');
      },

      handleMissionClearedFromExtension: (missionId = null) => {
        const cur = get().activePracticeMission;
        if (!cur || !cur.id) return false;
        if (missionId && String(cur.id) !== String(missionId)) return false;
        set({ activePracticeMission: null });
        return true;
      },

      recordMissionQuestionAnswer: (questionId, hit, questionMeta = null) => {
        const mission = get().activePracticeMission;
        if (!mission || mission.status !== 'active' || !questionId) return false;
        if (questionMeta && !doesQuestionMatchMissionSubject(questionMeta, mission)) {
          return false;
        }
        const qKey = String(questionId);
        const answered = Array.isArray(mission.answeredQuestionIds) ? [...mission.answeredQuestionIds] : [];
        if (answered.includes(qKey)) return false;

        answered.push(qKey);
        const hits = (Number(mission.hits) || 0) + (hit ? 1 : 0);
        const errors = (Number(mission.errors) || 0) + (hit ? 0 : 1);
        const isDone = answered.length >= (Number(mission.targetCount) || 1);
        const updated = {
          ...mission,
          answeredQuestionIds: answered,
          hits,
          errors,
          status: isDone ? 'completed' : 'active',
          completedAt: isDone ? Date.now() : null,
          updatedAt: Date.now(),
        };

        set({ activePracticeMission: updated });
        try {
          window.postMessage(
            {
              source: 'QG_WEB_APP',
              type: 'QG_PRF_SYNC_ACTIVE_MISSION',
              payload: { mission: serializeMissionForBridge(updated) },
            },
            window.location.origin
          );
        } catch (err) {
          console.warn('[QG_WEB_APP] Falha ao sincronizar progresso da missão:', err);
        }

        if (isDone) {
          get().completeActivePracticeMission(updated);
        }
        return true;
      },

      discardOffTopicMissionQuestion: (questionId, { wasHit = null } = {}) => {
        const qKey = String(questionId || '').trim().toUpperCase();
        if (!qKey) return false;

        // Remove dos registros locais e da fila FSRS (caso já tenha sido respondida antes de marcar "Fora do tema")
        const matched = (get().caveiraQuestions || []).find((q) => String(q.id || '').toUpperCase() === qKey);
        if (matched) {
          get().deleteCaveiraQuestion?.(matched.id, { silent: true });
        }

        const mission = get().activePracticeMission;
        if (!mission || mission.status !== 'active') return true;

        const answered = Array.isArray(mission.answeredQuestionIds) ? [...mission.answeredQuestionIds] : [];
        const wasAnswered = answered.some((id) => String(id).toUpperCase() === qKey);
        if (!wasAnswered) return true;

        const nextAnswered = answered.filter((id) => String(id).toUpperCase() !== qKey);
        const hits = Math.max(0, (Number(mission.hits) || 0) - (wasHit === true ? 1 : 0));
        const errors = Math.max(0, (Number(mission.errors) || 0) - (wasHit === false ? 1 : 0));
        const updated = {
          ...mission,
          answeredQuestionIds: nextAnswered,
          hits,
          errors,
          status: 'active',
          completedAt: null,
          updatedAt: Date.now(),
        };

        set({ activePracticeMission: updated });
        try {
          window.postMessage(
            {
              source: 'QG_WEB_APP',
              type: 'QG_PRF_SYNC_ACTIVE_MISSION',
              payload: { mission: serializeMissionForBridge(updated) },
            },
            window.location.origin
          );
        } catch (err) {
          console.warn('[QG_WEB_APP] Falha ao sincronizar anulação na missão:', err);
        }
        return true;
      },

      syncActiveMissionFromExtension: (extMission) => {
        if (!extMission || !extMission.id) return false;
        const curUid = get().user?.id || null;
        if (!curUid || (extMission.ownerUserId && extMission.ownerUserId !== curUid)) return false;
        const completedIds = Array.isArray(get().completedMissionIds) ? get().completedMissionIds : [];
        if (completedIds.includes(extMission.id)) {
          try {
            window.postMessage(
              {
                source: 'QG_WEB_APP',
                type: 'QG_PRF_MISSION_FINALIZED',
                payload: { missionId: extMission.id },
              },
              window.location.origin
            );
          } catch (_) {}
          return false;
        }

        const local = get().activePracticeMission;
        if (!local || local.id !== extMission.id) {
          if (local && local.id && !isMissionNewerThan(extMission, local)) {
            return false;
          }
          const extAnswered = Array.isArray(extMission.answeredQuestionIds)
            ? Array.from(new Set(extMission.answeredQuestionIds.map(String)))
            : [];
          const target = Math.max(1, Number(extMission.targetCount) || 1);
          const merged = {
            ...extMission,
            answeredQuestionIds: extAnswered,
            hits: Number(extMission.hits) || 0,
            errors: Number(extMission.errors) || 0,
          };
          if (merged.status === 'completed' || extAnswered.length >= target) {
            return get().completeActivePracticeMission(merged);
          }
          storeRuntime._lastMissionSyncFromExtSig = getMissionSyncSignature(merged);
          set({ activePracticeMission: merged });
          return true;
        }

        const localIds = Array.isArray(local.answeredQuestionIds) ? local.answeredQuestionIds.map(String) : [];
        const extIds = Array.isArray(extMission.answeredQuestionIds) ? extMission.answeredQuestionIds.map(String) : [];
        const unionIds = Array.from(new Set([...localIds, ...extIds]));
        const hits = extIds.length >= localIds.length ? (Number(extMission.hits) || 0) : (Number(local.hits) || 0);
        const errors = extIds.length >= localIds.length ? (Number(extMission.errors) || 0) : (Number(local.errors) || 0);
        const localDiffs = sanitizeDifficultyIds(local.activeDifficultyIds);
        const extDiffs = sanitizeDifficultyIds(extMission.activeDifficultyIds);
        const activeDifficultyIds = sanitizeDifficultyIds([...localDiffs, ...extDiffs]);
        const targetCount = Math.max(1, Number(local.targetCount) || Number(extMission.targetCount) || 1);
        const isDone = extMission.status === 'completed' || unionIds.length >= targetCount;

        if (
          !isDone &&
          unionIds.length === localIds.length &&
          hits === (Number(local.hits) || 0) &&
          errors === (Number(local.errors) || 0) &&
          activeDifficultyIds.join(',') === localDiffs.join(',') &&
          local.status === 'active'
        ) {
          return false;
        }

        const merged = {
          ...local,
          answeredQuestionIds: unionIds,
          hits,
          errors,
          activeDifficultyIds,
          status: isDone ? 'completed' : 'active',
          completedAt: isDone ? (extMission.completedAt || Date.now()) : null,
          updatedAt: Math.max(Number(local.updatedAt) || 0, Number(extMission.updatedAt) || 0),
        };

        if (isDone) {
          return get().completeActivePracticeMission(merged);
        }
        storeRuntime._lastMissionSyncFromExtSig = getMissionSyncSignature(merged);
        set({ activePracticeMission: merged });
        return true;
      },

      completeActivePracticeMission: (missionOverride = null, { allowPartial = false } = {}) => {
        const mission = missionOverride || get().activePracticeMission;
        if (!mission || !mission.id) return false;
        const completedIds = Array.isArray(get().completedMissionIds) ? get().completedMissionIds : [];
        if (completedIds.includes(mission.id)) return false;

        const answeredCount = Array.isArray(mission.answeredQuestionIds) ? mission.answeredQuestionIds.length : 0;
        const targetCount = Math.max(1, Number(mission.targetCount) || 1);
        if (!allowPartial && answeredCount < targetCount && mission.status !== 'completed') {
          return false;
        }

        const todayStr = get().getLocalDateStr();
        const nextCompletedIds = [mission.id, ...completedIds.filter((id) => id !== mission.id)].slice(0, 100);
        set({
          activePracticeMission: null,
          completedMissionIds: nextCompletedIds,
        });

        const hits = Number(mission.hits) || 0;
        const total = Math.max(answeredCount, hits + (Number(mission.errors) || 0));

        if (mission.type === 'lesson_fixation') {
          const ctx = mission.lessonContext;
          const fixationCtx = resolveFixationCompletionContext(mission, todayStr);
          if (ctx && ctx.subjectId) {
            get().watchClass(
              ctx.subjectId,
              fixationCtx.shouldKeepTodaySlotOpen ? null : (ctx.slotIndex ?? null),
              ctx.amountWatched || 1,
              ctx.speed ?? null,
              fixationCtx.effectiveStudyDateStr,
              ctx.plannedBlockCount ?? null,
              { skipSlotCompletion: fixationCtx.shouldKeepTodaySlotOpen, bypassReviewLock: true }
            );
            if (ctx.slotIndex !== undefined && ctx.slotIndex !== null) {
              try {
                const storageKey = `qg_checked_lessons_${todayStr || 'today'}`;
                const rawChecked = localStorage.getItem(storageKey);
                if (rawChecked) {
                  const parsedChecked = JSON.parse(rawChecked);
                  const prefix = `${ctx.subjectId}:${ctx.slotIndex}:`;
                  let changed = false;
                  for (const k of Object.keys(parsedChecked)) {
                    if (k.startsWith(prefix)) {
                      delete parsedChecked[k];
                      changed = true;
                    }
                  }
                  if (changed) {
                    localStorage.setItem(storageKey, JSON.stringify(parsedChecked));
                  }
                }
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('qg-checked-lessons-cleared', {
                      detail: { subjectId: ctx.subjectId, slotIndex: ctx.slotIndex },
                    })
                  );
                }
              } catch (_) {}
            }
            if (typeof ctx.onConfirmed === 'function') {
              try { ctx.onConfirmed(); } catch (_) {}
            }
          }

          const seriesList = Array.isArray(mission.finishedSeries) && mission.finishedSeries.length > 0
            ? mission.finishedSeries
            : [{
                seriesKey: `${mission.subjectId}::${mission.topicName}::${mission.title}`,
                title: mission.title || mission.topicName,
                lessonNames: mission.lessonNames || [],
              }];

          const perf = total > 0 ? hits / total : 0;
          const initialInterval = total > 0 && perf >= 0.85 && total >= targetCount ? 3 : perf < 0.7 ? 1 : 2;
          const adaptiveTarget = computeAdaptiveReviewQuestionCount(perf);
          const nextDateStr = addDaysToLocalDateStr(todayStr, initialInterval);
          const curProg = Array.isArray(get().progressiveReviews) ? [...get().progressiveReviews] : [];

          seriesList.forEach((s) => {
            if (!s?.seriesKey) return;
            const existingIdx = curProg.findIndex((r) => r?.seriesKey === s.seriesKey);
            const baseCard = {
              id: existingIdx >= 0 ? curProg[existingIdx].id : `prog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              seriesKey: s.seriesKey,
              subjectId: mission.subjectId || '',
              subjectName: mission.subjectName || '',
              topicName: mission.topicName || '',
              title: s.title || mission.title || mission.topicName,
              lessonNames: Array.isArray(s.lessonNames) && s.lessonNames.length > 0 ? s.lessonNames : (mission.lessonNames || []),
              subtopics: mission.subtopics || [],
              rawIndexText: mission.rawIndexText || '',
              currentDifficultyId: FIRST_REVIEW_DIFFICULTY_ID,
              targetQuestions: adaptiveTarget,
              mastered: false,
              stability: initialInterval,
              difficulty: 5,
              interval: initialInterval,
              nextDateStr,
              lastReviewDate: todayStr,
              lastPerformance: perf,
              fixationAccuracy: perf,
              history: [
                {
                  date: todayStr,
                  difficultyId: mission.baseDifficultyId || INITIAL_FIXATION_DIFFICULTY_ID,
                  hits,
                  total,
                  passed: total > 0 && hits === total,
                },
              ],
              createdAt: existingIdx >= 0 ? curProg[existingIdx].createdAt : todayStr,
              updatedAt: Date.now(),
            };
            if (existingIdx >= 0) curProg[existingIdx] = baseCard;
            else curProg.unshift(baseCard);
          });

          set({ progressiveReviews: curProg });
          get().addXP?.(50, `Fixação concluída: ${mission.title}`);
          get().setCoins?.((c) => c + 15);
          get().playSound?.('levelUp');
          toast.success(
            fixationCtx.isDelayedLesson
              ? `🎯 Fixação da aula atrasada concluída (${hits}/${total})! Aula registrada e a próxima aula já foi liberada em Teoria de hoje.`
              : `🎯 Fixação concluída (${hits}/${total})! Aula registrada e 1ª revisão (Fácil · ${adaptiveTarget}q) agendada para ${initialInterval === 3 ? 'daqui a 3 dias' : initialInterval === 2 ? 'daqui a 2 dias' : 'amanhã'}.`
          );
        } else if (mission.type === 'free_practice') {
          get().addXP?.(30, `Prática concluída: ${mission.title}`);
          get().setCoins?.((c) => c + 10);
          toast.success(`Prática concluída (${hits}/${total} acertos)!`);
        } else if (mission.type === 'progressive_review') {
          const curProg = Array.isArray(get().progressiveReviews) ? [...get().progressiveReviews] : [];
          const rIdx = curProg.findIndex((r) => r?.id === mission.reviewId);
          if (rIdx >= 0) {
            const outcome = computeNextProgressiveReviewState(curProg[rIdx], {
              hits,
              total,
              todayDateStr: todayStr,
              updateFsrsCardFn: get().updateFsrsCard,
            });
            const perf = total > 0 ? hits / total : 0;
            const nextAdaptiveTarget = computeAdaptiveReviewQuestionCount(perf, {
              hasSimuladoWeakness: curProg[rIdx]?.source === 'simulado_weakness',
            });
            curProg[rIdx] = {
              ...outcome.updatedReview,
              targetQuestions: outcome.updatedReview.mastered
                ? outcome.updatedReview.targetQuestions
                : nextAdaptiveTarget,
            };
            set({ progressiveReviews: curProg });

            get().setReviewStats?.((prev) => ({
              totalDone: prev.totalDone + 1,
              correct: outcome.passed ? prev.correct + 1 : prev.correct,
              streak: outcome.passed ? prev.streak + 1 : 0,
            }));
            set((state) => {
              const dailyReviewStats = state.dailyReviewStats || {};
              const todayStats = dailyReviewStats[todayStr] || { total: 0, correct: 0 };
              return {
                dailyReviewStats: {
                  ...dailyReviewStats,
                  [todayStr]: {
                    total: todayStats.total + 1,
                    correct: outcome.passed ? todayStats.correct + 1 : todayStats.correct,
                  },
                },
              };
            });
            get().registerStudyActivity?.(todayStr);
            get().updateMissionProgress?.('review', 1);

            const nextDiffLabel = formatDifficultyIdsLabel([outcome.nextDifficultyId]) || 'Fácil';
            if (outcome.newlyMastered) {
              get().addXP?.(100, `Conteúdo blindado: ${mission.title}`);
              get().setCoins?.((c) => c + 25);
              get().playSound?.('levelUp');
              toast.success(`🏆 Meta atingida no nível Muito difícil! "${mission.title}" foi BLINDADO (${hits}/${total}).`);
            } else if (outcome.leveledUp) {
              get().addXP?.(60, `Revisão aprovada: ${mission.title}`);
              get().setCoins?.((c) => c + 15);
              get().playSound?.('levelUp');
              toast.success(`🔥 Aprovado (${hits}/${total})! Próxima revisão sobe para ${nextDiffLabel} (${nextAdaptiveTarget}q) em ${outcome.nextInterval}d.`);
            } else if (outcome.passed) {
              get().addXP?.(50, `Revisão aprovada: ${mission.title}`);
              get().setCoins?.((c) => c + 12);
              get().playSound?.('coin');
              toast.success(`✅ Aprovado (${hits}/${total}) no nível máximo! Próxima manutenção em ${outcome.nextInterval}d.`);
            } else {
              get().addXP?.(20, `Revisão concluída: ${mission.title}`);
              get().setCoins?.((c) => c + 5);
              get().playSound?.('coin');
              toast.info(`🔁 ${hits}/${total} acertos — meta não atingida. Mantido em ${nextDiffLabel} (${nextAdaptiveTarget}q) amanhã.`);
            }
          }
        }

        try {
          window.postMessage(
            {
              source: 'QG_WEB_APP',
              type: 'QG_PRF_MISSION_FINALIZED',
              payload: { missionId: mission.id },
            },
            window.location.origin
          );
        } catch (_) {}

        return true;
      },

      completeProgressiveReviewDirect: (reviewId, { hits = 0, total = 0, durationSeconds = 0 } = {}) => {
        if (!reviewId) return null;
        const todayStr = get().getLocalDateStr();
        const curProg = Array.isArray(get().progressiveReviews) ? [...get().progressiveReviews] : [];
        const idx = curProg.findIndex((r) => r?.id === reviewId);
        if (idx === -1) return null;

        const review = curProg[idx];
        const safeTotal = Math.max(0, Number(total) || 0);
        const safeHits = Math.max(0, Math.min(safeTotal, Number(hits) || 0));
        const outcome = computeNextProgressiveReviewState(review, {
          hits: safeHits,
          total: safeTotal,
          todayDateStr: todayStr,
          updateFsrsCardFn: get().updateFsrsCard,
        });

        const perf = safeTotal > 0 ? safeHits / safeTotal : 0;
        const nextAdaptiveTarget = computeAdaptiveReviewQuestionCount(perf, {
          hasSimuladoWeakness: review?.source === 'simulado_weakness',
        });
        const nextReview = {
          ...outcome.updatedReview,
          targetQuestions: outcome.updatedReview.mastered
            ? outcome.updatedReview.targetQuestions
            : nextAdaptiveTarget,
          ...(durationSeconds > 0 ? { lastDurationSeconds: Math.round(durationSeconds) } : {}),
        };

        curProg[idx] = nextReview;
        set({ progressiveReviews: curProg });

        get().setReviewStats?.((prev) => ({
          totalDone: prev.totalDone + 1,
          correct: outcome.passed ? prev.correct + 1 : prev.correct,
          streak: outcome.passed ? prev.streak + 1 : 0,
        }));
        set((state) => {
          const dailyReviewStats = state.dailyReviewStats || {};
          const todayStats = dailyReviewStats[todayStr] || { total: 0, correct: 0 };
          return {
            dailyReviewStats: {
              ...dailyReviewStats,
              [todayStr]: {
                total: todayStats.total + 1,
                correct: outcome.passed ? todayStats.correct + 1 : todayStats.correct,
              },
            },
          };
        });
        get().registerStudyActivity?.(todayStr);
        get().updateMissionProgress?.('review', 1);

        const nextDiffLabel = formatDifficultyIdsLabel([outcome.nextDifficultyId]) || 'Fácil';
        const titleLabel = review.title || review.topicName || review.subjectName || 'Revisão';
        if (outcome.newlyMastered) {
          get().addXP?.(100, `Conteúdo blindado: ${titleLabel}`, todayStr);
          get().setCoins?.((c) => c + 25);
          get().playSound?.('levelUp');
          toast.success(`🏆 Meta atingida no nível Muito difícil! "${titleLabel}" foi BLINDADO (${safeHits}/${safeTotal}).`);
        } else if (outcome.leveledUp) {
          get().addXP?.(60, `Revisão aprovada: ${titleLabel}`, todayStr);
          get().setCoins?.((c) => c + 15);
          get().playSound?.('levelUp');
          toast.success(`🔥 Aprovado (${safeHits}/${safeTotal})! Próxima revisão sobe para ${nextDiffLabel} (${nextAdaptiveTarget}q) em ${outcome.nextInterval}d.`);
        } else if (outcome.passed) {
          get().addXP?.(50, `Revisão aprovada: ${titleLabel}`, todayStr);
          get().setCoins?.((c) => c + 12);
          get().playSound?.('coin');
          toast.success(`✅ Aprovado (${safeHits}/${safeTotal}) no nível máximo! Próxima manutenção em ${outcome.nextInterval}d.`);
        } else {
          if (safeHits > 0) {
            get().addXP?.(safeHits * 10, `Revisão Progressiva (${safeHits}/${safeTotal})`, todayStr);
          }
          get().setCoins?.((c) => c + 5);
          get().playSound?.('coin');
          toast.info(`🔁 ${safeHits}/${safeTotal} acertos — meta não atingida. Mantido em ${nextDiffLabel} (${nextAdaptiveTarget}q) amanhã.`);
        }

        return nextReview;
      },

      postponeProgressiveReviewOneDay: (reviewId) => {
        if (!reviewId) return false;
        const todayStr = get().getLocalDateStr();
        const nextDateStr = addDaysToLocalDateStr(todayStr, 1);
        const cur = Array.isArray(get().progressiveReviews) ? get().progressiveReviews : [];
        let changed = false;
        const updated = cur.map((r) => {
          if (r && r.id === reviewId) {
            changed = true;
            return { ...r, nextDateStr, updatedAt: Date.now() };
          }
          return r;
        });
        if (changed) {
          set({ progressiveReviews: updated });
          toast.info('Revisão adiada para amanhã.');
        }
        return changed;
      },

      syncSimuladoWeaknessReviews: () => {
        const todayStr = get().getLocalDateStr();
        const created = buildSimuladoReinforcementReviews({
          simulados: get().simulados,
          simuladoTopicsIntel: get().simuladoTopicsIntel,
          subjects: get().subjects,
          existingProgressiveReviews: get().progressiveReviews,
          todayStr,
        });
        if (!Array.isArray(created) || created.length === 0) return 0;
        const curProg = Array.isArray(get().progressiveReviews) ? get().progressiveReviews : [];
        set({ progressiveReviews: [...created, ...curProg] });
        return created.length;
      },

      completeLessonBypassFixation: ({
        subjectId,
        slotIndex = null,
        amountWatched = 1,
        speed = null,
        studyDateStr = null,
        plannedBlockCount = null,
        finishedSeries = [],
        topicName = '',
        subjectName = '',
        subtopics = [],
        rawIndexText = '',
        scheduleReview = true,
        bypassReviewLock = false,
      } = {}) => {
        if (!subjectId) return false;
        const todayStr = get().getLocalDateStr();
        if (!bypassReviewLock) {
          const lockStatus = getPendingReviewsLockStatus({
            reviews: get().reviews,
            progressiveReviews: get().progressiveReviews,
            todayStr,
          });
          if (lockStatus.isLessonCompletionLocked) {
            toast.error(lockStatus.reason);
            return false;
          }
        }
        get().watchClass(subjectId, slotIndex, amountWatched, speed, studyDateStr || todayStr, plannedBlockCount, {
          bypassReviewLock: true,
        });

        if (scheduleReview && Array.isArray(finishedSeries) && finishedSeries.length > 0) {
          const nextDateStr = addDaysToLocalDateStr(todayStr, 1);
          const curProg = Array.isArray(get().progressiveReviews) ? [...get().progressiveReviews] : [];
          let added = 0;
          finishedSeries.forEach((s) => {
            if (!s?.seriesKey || s.alreadyFixated) return;
            if (curProg.some((r) => r?.seriesKey === s.seriesKey)) return;
            added++;
            curProg.unshift({
              id: `prog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              seriesKey: s.seriesKey,
              subjectId,
              subjectName: subjectName || get().subjects?.[subjectId]?.name || '',
              topicName: topicName || '',
              title: s.title || topicName || 'Aula',
              lessonNames: Array.isArray(s.lessonNames) ? s.lessonNames : [],
              subtopics: Array.isArray(subtopics) ? subtopics : [],
              rawIndexText: String(rawIndexText || ''),
              currentDifficultyId: FIRST_REVIEW_DIFFICULTY_ID,
              targetQuestions: PROGRESSIVE_REVIEW_TARGET,
              mastered: false,
              stability: 1,
              difficulty: 5,
              interval: 1,
              nextDateStr,
              lastReviewDate: todayStr,
              lastPerformance: 0,
              history: [],
              createdAt: todayStr,
              updatedAt: Date.now(),
            });
          });
          if (added > 0) {
            set({ progressiveReviews: curProg });
          }
        }
        return true;
      },

      advanceProgressiveReviewToToday: (reviewId) => {
        const todayStr = get().getLocalDateStr();
        const cur = Array.isArray(get().progressiveReviews) ? get().progressiveReviews : [];
        let changed = false;
        const updated = cur.map((r) => {
          if (r && r.id === reviewId && r.nextDateStr > todayStr) {
            changed = true;
            return { ...r, nextDateStr: todayStr, updatedAt: Date.now() };
          }
          return r;
        });
        if (changed) {
          set({ progressiveReviews: updated });
          toast.success('Revisão de aula adiantada para hoje!');
        }
      },

      deleteProgressiveReview: (reviewId) => {
        const cur = Array.isArray(get().progressiveReviews) ? get().progressiveReviews : [];
        const next = cur.filter((r) => r && r.id !== reviewId);
        if (next.length !== cur.length) {
          set({ progressiveReviews: next });
          toast.info('Revisão de aula removida.');
        }
      },

      setCaveiraSessionStats: (sessionStats) => set({ caveiraSessionStats: sessionStats }),

      setCaveiraPerformanceSnapshot: (snapshot) => {
        if (!snapshot || typeof snapshot !== 'object') return;
        set({ caveiraPerformanceSnapshot: snapshot });
      },

      setCaveiraFilterMemory: (memory) => {
        if (!memory || typeof memory !== 'object') return;
        const prev = get().caveiraFilterMemory || {};
        const merged = { ...prev, ...memory };
        try {
          if (JSON.stringify(prev) === JSON.stringify(merged)) return;
        } catch (_) {}
        set({ caveiraFilterMemory: merged });
      },

      setCaveiraCourseIndexMap: (entryOrMap) => {
        if (!entryOrMap || typeof entryOrMap !== 'object') return;
        const prev = get().caveiraCourseIndexMap || {};
        const next = { ...prev };
        let changed = false;

        const parseTimestampTopics = (rawText = '') => {
          const lines = String(rawText || '').split(/\r?\n/);
          const parsed = [];
          lines.forEach((raw) => {
            const m = raw.match(/[[( ]?(\d{1,2}):(\d{2})(?::(\d{2}))?[\])]?\s*[-–—:|]*\s*(.+)/);
            if (!m) return;
            const hasHours = m[3] !== undefined;
            const h = hasHours ? Number(m[1]) : 0;
            const min = hasHours ? Number(m[2]) : Number(m[1]);
            const sec = hasHours ? Number(m[3]) : Number(m[2]);
            const seconds = h * 3600 + min * 60 + sec;
            const mmss = hasHours
              ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
              : `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
            const label = String(m[4] || '').trim();
            if (label && seconds >= 0) {
              parsed.push({ label, mmss, seconds });
            }
          });
          return parsed;
        };

        const cleanCourseLessonTitle = (str = '') =>
          String(str || '')
            .replace(/\b(?:play_circle(?:_outline|_filled)?|check_circle|ondemand_video|smart_display|lock|schedule)\b/gi, ' ')
            .replace(/\s+\d{1,2}:\d{2}(?::\d{2})?\s*$/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        const cleanCourseEntryUrl = (rawUrl = '') => {
          if (!rawUrl) return '';
          try {
            const u = new URL(String(rawUrl));
            u.hash = '';
            u.searchParams.delete('t');
            return u.toString();
          } catch (_) {
            return String(rawUrl).split('#')[0].replace(/([?&])t=\d+&?/g, '$1').replace(/[?&]$/, '');
          }
        };

        const modLookup = {};
        const lessonSubjectLookup = {};
        Object.values(get().subjects || {}).forEach((sub) => {
          if (!sub) return;
          const addUrlMod = (rawU, modTitle = '') => {
            const m = String(rawU || '').match(/\/courses\/(\d+)\/modules\/(\d+)/i);
            if (m) {
              const mk = `${m[1]}:${m[2]}`;
              if (!modLookup[mk]) modLookup[mk] = { subject: sub.name || '', moduleName: modTitle || '' };
            }
          };
          addUrlMod(sub.caveiraModuleUrl, '');
          (sub.topics || []).forEach((t) => {
            if (!t) return;
            addUrlMod(t.caveiraModuleUrl, t.name || '');
            (t.lessons || []).forEach((l) => {
              addUrlMod(l?.caveiraUrl || l?.url, t.name || '');
              const lk = normalizeCourseLookupKey(cleanCourseLessonTitle(l?.name || ''));
              if (lk && !lessonSubjectLookup[lk]) {
                lessonSubjectLookup[lk] = { subject: sub.name || '', moduleName: t.name || '' };
              }
            });
          });
        });

        // Self-heal entradas antigas sujas no store (play_circle, ?t= na base URL, subject vazio, Módulo Atual)
        Object.keys(next).forEach((k) => {
          const item = next[k];
          if (!item || typeof item !== 'object') return;
          const cleanedTitle = cleanCourseLessonTitle(item.title || item.lessonTitle || k);
          const cleanedUrl = cleanCourseEntryUrl(item.url || '');
          const modMatch = cleanedUrl.match(/\/courses\/(\d+)\/modules\/(\d+)/i);
          const fromMod = modMatch ? modLookup[`${modMatch[1]}:${modMatch[2]}`] : null;
          const fromLesson = lessonSubjectLookup[normalizeCourseLookupKey(cleanedTitle)] || null;
          const nextSubj = item.subject || fromMod?.subject || fromLesson?.subject || '';
          const nextMod = (item.moduleName && item.moduleName !== 'Módulo Atual')
            ? item.moduleName
            : (fromMod?.moduleName || fromLesson?.moduleName || '');
          if (cleanedTitle !== item.title || cleanedUrl !== item.url || nextSubj !== item.subject || nextMod !== item.moduleName) {
            next[k] = { ...item, title: cleanedTitle, url: cleanedUrl, subject: nextSubj, moduleName: nextMod };
            changed = true;
          }
          if (/\b(?:play_circle|check_circle|ondemand_video)\b/i.test(k) || /\s+\d{1,2}\s+\d{2}$/.test(k)) {
            const cid = String(item.courseId || extractCourseIdFromUrl(cleanedUrl) || '');
            const cleanKeyCore = normalizeCourseLookupKey(cleanedTitle);
            const cleanKey = cid && cleanKeyCore ? `${cid}::${cleanKeyCore}` : cleanKeyCore;
            if (cleanKey && cleanKey !== k) {
              if (!next[cleanKey] || (Array.isArray(item.topics) && item.topics.length > (next[cleanKey].topics?.length || 0))) {
                next[cleanKey] = next[k];
              }
              delete next[k];
              changed = true;
            }
          }
        });

        const upsertEntry = (key, rawEntry) => {
          if (!key || !rawEntry || typeof rawEntry !== 'object') return;
          const rawText = rawEntry.indiceRawText || rawEntry.rawIndexText || rawEntry.bizusRawText || '';
          const topics = Array.isArray(rawEntry.topics) && rawEntry.topics.length > 0
            ? rawEntry.topics
            : parseTimestampTopics(rawText);
          const rawTitle = cleanCourseLessonTitle(rawEntry.lessonTitle || rawEntry.title || key);
          const initialUrl = cleanCourseEntryUrl(rawEntry.url || prev[key]?.url || '');
          const initialCourseId = String(rawEntry.courseId || extractCourseIdFromUrl(initialUrl) || prev[key]?.courseId || '');
          const cleanKeyPart = normalizeCourseLookupKey(rawTitle) || String(key).replace(/^\d+::/, '');
          const scopedKey = initialCourseId ? `${initialCourseId}::${cleanKeyPart}` : cleanKeyPart;
          const prevScoped = next[scopedKey] || prev[scopedKey] || prev[key];
          const rawUrl = cleanCourseEntryUrl(rawEntry.url || '');
          const prevUrl = cleanCourseEntryUrl(prevScoped?.url || '');
          const rawCourseId = String(rawEntry.courseId || extractCourseIdFromUrl(rawUrl) || '');
          const prevCourseId = String(prevScoped?.courseId || extractCourseIdFromUrl(prevUrl) || '');
          const rawHasVideo = Boolean(extractVideoIdFromUrl(rawUrl));
          const prevHasVideo = Boolean(extractVideoIdFromUrl(prevUrl));
          const sameCourseForUpgrade = !rawCourseId || !prevCourseId || rawCourseId === prevCourseId;
          const url = (!rawHasVideo && prevHasVideo && sameCourseForUpgrade)
            ? prevUrl
            : (rawUrl || prevUrl);
          const courseId = String(rawEntry.courseId || extractCourseIdFromUrl(url) || prevScoped?.courseId || '');
          const courseName = String(rawEntry.courseName || prevScoped?.courseName || '');
          if (isLegacyPortuguesIniciantesCourse({ courseId, url, courseName })) {
            return;
          }
          const modMatch = url.match(/\/courses\/(\d+)\/modules\/(\d+)/i);
          const fromMod = modMatch ? modLookup[`${modMatch[1]}:${modMatch[2]}`] : null;
          const fromLesson = lessonSubjectLookup[normalizeCourseLookupKey(rawTitle)] || null;
          const resolvedSubject = rawEntry.subject || prevScoped?.subject || fromMod?.subject || fromLesson?.subject || '';
          const rawMod = rawEntry.moduleName || prevScoped?.moduleName || '';
          const resolvedModuleName = (rawMod && rawMod !== 'Módulo Atual')
            ? rawMod
            : (fromMod?.moduleName || fromLesson?.moduleName || '');
          const candidate = {
            url,
            courseId,
            courseName,
            title: rawTitle || prevScoped?.title || key,
            subject: resolvedSubject,
            moduleName: resolvedModuleName,
            topics: topics.length > 0 ? topics : (prevScoped?.topics || []),
            subtopics: Array.isArray(rawEntry.subtopics) ? rawEntry.subtopics : (prevScoped?.subtopics || []),
            updatedAt: rawEntry.updatedAt || prevScoped?.updatedAt || Date.now()
          };
          if (JSON.stringify(next[scopedKey]) !== JSON.stringify(candidate)) {
            next[scopedKey] = candidate;
            changed = true;
          }
        };

        if (entryOrMap.byLesson && typeof entryOrMap.byLesson === 'object') {
          Object.entries(entryOrMap.byLesson).forEach(([k, val]) => upsertEntry(k, val));
          if (entryOrMap.latest && entryOrMap.latest.lessonTitle) {
            const latestKey = normalizeCourseLookupKey(entryOrMap.latest.lessonTitle);
            const latestCid = String(entryOrMap.latest.courseId || extractCourseIdFromUrl(entryOrMap.latest.url) || '');
            upsertEntry(latestCid ? `${latestCid}::${latestKey}` : latestKey, entryOrMap.latest);
          }
        } else {
          Object.entries(entryOrMap).forEach(([k, val]) => upsertEntry(k, val));
        }

        if (changed) {
          // Limita a 250 aulas indexadas mais recentes para manter o snapshot enxuto
          const entries = Object.entries(next).sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0)).slice(0, 250);
          set({ caveiraCourseIndexMap: Object.fromEntries(entries) });
        }
      },

      importCaveiraSimulados: (items = []) => {
        if (!Array.isArray(items) || items.length === 0) return 0;
        const { simulados = [], getLocalDateStr, addXP, updateMissionProgress } = get();
        const today = getLocalDateStr();
        const nextSimulados = simulados.map(s => ({ ...s }));
        let addedCount = 0;
        let updatedCount = 0;

        items.forEach((item, idx) => {
          if (!item || typeof item !== 'object') return;
          const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(item.data || '')) ? item.data : today;
          const title = String(item.title || 'Simulado Projeto Caveira').trim();
          if (/^#?\d{1,5}\s*[º°ª]?$/.test(title) || /^caveira\s+\d{3,}$/i.test(title)) return;

          const titleNorm = normalizeCourseLookupKey(title);
          const existingIdx = nextSimulados.findIndex((s) => (
            (item.caveiraId && s?.caveiraId && s.caveiraId === item.caveiraId) ||
            (s?.source === 'caveira' && titleNorm && normalizeCourseLookupKey(s?.title || '') === titleNorm)
          ));

          const total = Number(item.total) || 0;
          const hits = Number(item.hits) || 0;
          const errors = item.errors !== undefined && item.errors !== null ? Number(item.errors) : Math.max(0, total - hits);
          const pct = item.pct !== undefined && item.pct !== null
            ? Number(item.pct)
            : (total > 0 ? Math.round((hits / total) * 100) : 0);
          const liquida = item.liquida !== undefined && item.liquida !== null
            ? Number(item.liquida)
            : (hits - errors);

          const blockFields = {
            ...(item.b1C !== undefined ? { b1C: Number(item.b1C) } : {}),
            ...(item.b1E !== undefined ? { b1E: Number(item.b1E) } : {}),
            ...(item.b1Liquida !== undefined ? { b1Liquida: Number(item.b1Liquida) } : {}),
            ...(item.b2C !== undefined ? { b2C: Number(item.b2C) } : {}),
            ...(item.b2E !== undefined ? { b2E: Number(item.b2E) } : {}),
            ...(item.b2Liquida !== undefined ? { b2Liquida: Number(item.b2Liquida) } : {}),
            ...(item.b3C !== undefined ? { b3C: Number(item.b3C) } : {}),
            ...(item.b3E !== undefined ? { b3E: Number(item.b3E) } : {}),
            ...(item.b3Liquida !== undefined ? { b3Liquida: Number(item.b3Liquida) } : {}),
          };

          const inferBlocoBySubjectName = (subName) => {
            const norm = normalizeCourseLookupKey(subName);
            if (!norm) return 'Bloco I';
            if (/(?:transito|ctb|contran|9503)/.test(norm)) return 'Bloco II';
            if (/(?:penal|processual|administrativo|constitucional|direitos humanos|extravagante|leis especiais|legislacao especial|institucional)/.test(norm)) {
              return 'Bloco III';
            }
            return 'Bloco I';
          };

          const normalizeSubjectRow = (sc) => {
            if (!sc || !sc.name) return null;
            const h = Number(sc.hits) || 0;
            const e = Number(sc.errors) || 0;
            const bl = Number(sc.blank) || 0;
            const canc = Number(sc.canceled) || 0;
            const tot = Number(sc.total) || (h + e + bl + canc);
            const liq = sc.liquida !== undefined ? Number(sc.liquida) : (h - e);
            const pctVal = sc.pct !== undefined ? Number(sc.pct) : (tot > 0 ? Math.round((h / tot) * 100) : 0);
            return {
              ...(sc.subjectId ? { subjectId: Number(sc.subjectId) } : {}),
              name: String(sc.name).trim(),
              hits: h,
              errors: e,
              blank: bl,
              ...(canc > 0 ? { canceled: canc } : {}),
              total: tot,
              liquida: liq,
              pct: pctVal,
              ...(sc.othersPct !== undefined ? { othersPct: Number(sc.othersPct) } : {}),
              bloco: sc.bloco || inferBlocoBySubjectName(sc.name),
            };
          };
          const normalizedSubjects = Array.isArray(item.subjectScores)
            ? item.subjectScores.map(normalizeSubjectRow).filter(Boolean)
            : [];

          if (existingIdx >= 0) {
            const cur = nextSimulados[existingIdx];
            const addsBlocks = cur.b1Liquida === undefined && item.b1Liquida !== undefined;
            const addsSubjects = normalizedSubjects.length > 0 && (
              !Array.isArray(cur.subjectScores) ||
              cur.subjectScores.length < normalizedSubjects.length ||
              normalizedSubjects.some((s, i) => (
                (cur.subjectScores[i]?.othersPct === undefined && s.othersPct !== undefined) ||
                (cur.subjectScores[i]?.subjectId === undefined && s.subjectId !== undefined)
              ))
            );
            const changesScore = (item.hits !== undefined && cur.hits !== hits) ||
              (item.errors !== undefined && cur.errors !== errors) ||
              (item.liquida !== undefined && cur.liquida !== liquida);
            const addsUrl = Boolean(item.url && !cur.url);

            const dateRank = (src) => (src === 'manual' ? 4 : (src === 'attempt' || src === 'created') ? 3 : (src === 'release' || src === 'api_date') ? 2 : 1);
            const curRank = dateRank(cur.dateSource || 'import');
            const incRank = dateRank(item.dateSource || 'import');
            const canImproveDate = cur.dateSource !== 'manual' && item.dateSource && (
              incRank > curRank || (incRank >= curRank && item.dateSource !== 'import' && dateStr !== cur.data)
            );

            if (addsBlocks || addsSubjects || changesScore || addsUrl || canImproveDate ||
              (Array.isArray(item.topicScores) && item.topicScores.length > 0 && (!Array.isArray(cur.topicScores) || cur.topicScores.length < item.topicScores.length)) ||
              (Array.isArray(item.subtopicScores) && item.subtopicScores.length > 0 && (!Array.isArray(cur.subtopicScores) || cur.subtopicScores.length < item.subtopicScores.length)) ||
              (item.assuranceSummary && !cur.assuranceSummary)
            ) {
              nextSimulados[existingIdx] = {
                ...cur,
                caveiraId: (item.caveiraId && !String(item.caveiraId).startsWith('sim_title_')) ? item.caveiraId : (cur.caveiraId || item.caveiraId || null),
                ...(canImproveDate ? { data: dateStr, dateSource: item.dateSource, ...(item.dateField ? { dateField: item.dateField } : {}) } : {}),
                ...(item.releasedAt ? { releasedAt: item.releasedAt } : {}),
                total: total || cur.total,
                hits: item.hits !== undefined ? hits : cur.hits,
                errors: item.errors !== undefined ? errors : cur.errors,
                ...(item.blank !== undefined ? { blank: Number(item.blank) } : {}),
                ...(item.canceled !== undefined ? { canceled: Number(item.canceled) } : {}),
                pct: item.pct !== undefined ? pct : cur.pct,
                liquida: item.liquida !== undefined ? liquida : cur.liquida,
                ...blockFields,
                ...(normalizedSubjects.length > 0 ? { subjectScores: normalizedSubjects } : {}),
                ...(Array.isArray(item.topicScores) && item.topicScores.length > 0 ? { topicScores: item.topicScores } : {}),
                ...(Array.isArray(item.subtopicScores) && item.subtopicScores.length > 0 ? { subtopicScores: item.subtopicScores } : {}),
                ...(item.assuranceSummary ? { assuranceSummary: item.assuranceSummary } : {}),
                ...(item.teamId ? { teamId: Number(item.teamId) } : {}),
                ...(item.teamName ? { teamName: String(item.teamName) } : {}),
                ...(item.examType ? { examType: String(item.examType) } : {}),
                ...(item.url ? { url: item.url } : {}),
              };
              updatedCount += 1;
            }
            return;
          }

          nextSimulados.push({
            id: Date.now() + idx,
            data: dateStr,
            ...(item.dateSource ? { dateSource: item.dateSource } : {}),
            ...(item.dateField ? { dateField: item.dateField } : {}),
            ...(item.releasedAt ? { releasedAt: item.releasedAt } : {}),
            title,
            source: 'caveira',
            caveiraId: item.caveiraId || null,
            total,
            hits,
            errors,
            ...(item.blank !== undefined ? { blank: Number(item.blank) } : {}),
            ...(item.canceled !== undefined ? { canceled: Number(item.canceled) } : {}),
            pct,
            liquida,
            ...blockFields,
            ...(normalizedSubjects.length > 0 ? { subjectScores: normalizedSubjects } : {}),
            ...(Array.isArray(item.topicScores) && item.topicScores.length > 0 ? { topicScores: item.topicScores } : {}),
            ...(Array.isArray(item.subtopicScores) && item.subtopicScores.length > 0 ? { subtopicScores: item.subtopicScores } : {}),
            ...(item.assuranceSummary ? { assuranceSummary: item.assuranceSummary } : {}),
            ...(item.teamId ? { teamId: Number(item.teamId) } : {}),
            ...(item.teamName ? { teamName: String(item.teamName) } : {}),
            ...(item.examType ? { examType: String(item.examType) } : {}),
            ...(item.url ? { url: item.url } : {})
          });
          addedCount += 1;
        });

        if (addedCount === 0 && updatedCount === 0) return 0;
        const sorted = nextSimulados.sort((a, b) => toSortableIsoDate(a.data).localeCompare(toSortableIsoDate(b.data)));
        set({ simulados: sorted });
        if (addedCount > 0) {
          addXP(150 * addedCount, `${addedCount} Simulado(s) do Caveira importado(s)`);
          updateMissionProgress?.('simulado', addedCount);
        }
        get().syncSimuladoWeaknessReviews?.();
        return addedCount + updatedCount;
      },

      setSimuladoTopicsIntel: (incoming, { replace = false } = {}) => {
        if (!incoming || typeof incoming !== 'object') return;
        const prev = get().simuladoTopicsIntel;
        const isFullRecord = (ex) => {
          if (!ex || typeof ex !== 'object') return false;
          if (ex.examType === 'mini') return false;
          if (/\bmini\b/i.test(String(ex.title || ''))) return false;
          const qCount = Number(ex.numberQuestions);
          if (Number.isFinite(qCount) && qCount > 0 && qCount <= 60) return false;
          return true;
        };
        const nextTeamsMap = new Map();
        if (!replace && Array.isArray(prev?.teams)) {
          prev.teams.forEach((t) => {
            if (t && t.teamId) nextTeamsMap.set(Number(t.teamId), t);
          });
        }
        (Array.isArray(incoming.teams) ? incoming.teams : []).forEach((t) => {
          if (t && t.teamId) nextTeamsMap.set(Number(t.teamId), t);
        });

        const nextCatalog = replace
          ? { ...(incoming.subtopicCatalog || {}) }
          : { ...(prev?.subtopicCatalog || {}), ...(incoming.subtopicCatalog || {}) };

        const compactExamRecord = (ex) => {
          if (Array.isArray(ex.subtopicTuples) && (!Array.isArray(ex.subtopics) || ex.subtopics.length === 0)) {
            const rest = { ...ex };
            delete rest.subtopics;
            return rest;
          }
          const subList = Array.isArray(ex.subtopics) ? ex.subtopics : [];
          if (subList.length === 0) {
            const rest = { ...ex };
            delete rest.subtopics;
            return rest;
          }
          const tuples = [];
          subList.forEach((st) => {
            if (!st || !st.name) return;
            const fullPath = String(st.path || `${st.subjectName || ''} -> ${st.parentTopicName || ''} -> ${st.name}`).trim();
            const subId = Number(st.subtopicId) || 0;
            const subKey = subId > 0 ? String(subId) : `p_${normalizeCourseLookupKey(fullPath)}`;
            if (!nextCatalog[subKey]) {
              nextCatalog[subKey] = [
                String(st.subjectName || '').trim(),
                String(st.parentTopicName || '').trim(),
                String(st.name || '').trim(),
                fullPath,
              ];
            }
            if (ex.resolved) {
              const a = st.assurance || {};
              tuples.push([
                subKey,
                Number(st.total) || 0,
                Number(st.hits) || 0,
                Number(st.errors) || 0,
                Number(st.blank) || 0,
                Number(a.rH) || 0,
                Number(a.rE) || 0,
                Number(a.dH) || 0,
                Number(a.dE) || 0,
                Number(a.kH) || 0,
                Number(a.kE) || 0,
              ]);
            } else {
              tuples.push([subKey, Number(st.total) || 0]);
            }
          });
          const rest = { ...ex, subtopicTuples: tuples };
          delete rest.subtopics;
          return rest;
        };

        const nextExams = {};
        if (!replace && prev?.exams && typeof prev.exams === 'object') {
          Object.entries(prev.exams).forEach(([eid, ex]) => {
            if (isFullRecord(ex)) nextExams[String(eid)] = compactExamRecord(ex);
          });
        }
        if (incoming.exams && typeof incoming.exams === 'object') {
          Object.entries(incoming.exams).forEach(([eid, ex]) => {
            if (isFullRecord(ex)) {
              nextExams[String(eid)] = compactExamRecord(ex);
            }
          });
        }

        const nextTeams = Array.from(nextTeamsMap.values());
        const prevComparable = prev
          ? { teams: prev.teams || [], subtopicCatalog: prev.subtopicCatalog || {}, exams: prev.exams || {} }
          : null;
        const nextComparable = { teams: nextTeams, subtopicCatalog: nextCatalog, exams: nextExams };
        const isPlainEqual = (a, b) => {
          if (Object.is(a, b)) return true;
          if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
          if (Array.isArray(a) !== Array.isArray(b)) return false;
          if (Array.isArray(a)) {
            return a.length === b.length && a.every((item, idx) => isPlainEqual(item, b[idx]));
          }
          const keysA = Object.keys(a);
          const keysB = Object.keys(b);
          if (keysA.length !== keysB.length) return false;
          return keysA.every((k) => Object.prototype.hasOwnProperty.call(b, k) && isPlainEqual(a[k], b[k]));
        };
        if (prevComparable && isPlainEqual(prevComparable, nextComparable)) {
          return;
        }

        set({
          simuladoTopicsIntel: {
            version: 2,
            syncedAt: incoming.syncedAt || new Date().toISOString(),
            teams: nextTeams,
            subtopicCatalog: nextCatalog,
            exams: nextExams,
          },
        });
        get().syncSimuladoWeaknessReviews?.();
      },

      clearSimuladoTopicsIntel: () => {
        if (get().simuladoTopicsIntel === null) return;
        set({ simuladoTopicsIntel: null });
      },

      createFsrsCardFromSimuladoTopic: ({ subjectName = '', topicName = '', subtopics = [], stats = null } = {}) => {
        const cleanTopic = String(topicName || '').trim();
        if (!cleanTopic) return false;
        const { reviews = [], getLocalDateStr, subjects, playSound, resolveCaveiraSubject } = get();
        const { subjectId, customSubjectName } = resolveCaveiraSubject(
          { subject: subjectName, topic: cleanTopic },
          subjects
        );
        const topicKey = normalizeCourseLookupKey(`${customSubjectName || subjectName}::${cleanTopic}`);
        const existing = reviews.find(
          (r) =>
            r &&
            ((r.simuladoTopicKey && r.simuladoTopicKey === topicKey) ||
              (String(r.topicName || '').startsWith('[Simulado]') &&
                normalizeCourseLookupKey(r.topicName) === normalizeCourseLookupKey(`[Simulado] ${cleanTopic}`)))
        );
        if (existing) {
          toast.info(`🃏 Assunto "${cleanTopic}" já está na fila de revisão FSRS!`);
          return false;
        }

        const todayStr = getLocalDateStr();
        const lines = [];
        if (stats) {
          lines.push(
            `Incidência: ${stats.totalQuestionsAll || 0} questões em ${stats.examsCount || 0} simulado(s) (${stats.incidencePct || 0}%).`
          );
          if (Number(stats.resolvedQuestions) > 0) {
            lines.push(
              `Seu desempenho nos simulados: ${stats.pct ?? 0}% (${stats.hits || 0}✓ · ${stats.errors || 0}✗ · ${stats.blank || 0}○ | Líq ${stats.liquida ?? 0}).`
            );
          }
          if (Number(stats.blindSpotErrors) > 0) {
            lines.push(`Ponto cego: ${stats.blindSpotErrors} erro(s) marcando Certeza.`);
          }
        }
        const subNames = (Array.isArray(subtopics) ? subtopics : [])
          .map((s) => (typeof s === 'string' ? s : s?.name))
          .filter(Boolean)
          .slice(0, 8);
        if (subNames.length > 0) {
          lines.push(`Subassuntos cobrados: ${subNames.join(' • ')}`);
        }

        const newReview = {
          id: Date.now(),
          simuladoTopicKey: topicKey,
          customSubjectName: customSubjectName || subjectName || 'Geral',
          subjectId,
          createdAt: new Date().toISOString(),
          topicName: `[Simulado] ${cleanTopic}`,
          notes: lines.join('\n') || `Revisão gerada pela Análise de Assuntos de Simulados (${customSubjectName || subjectName}).`,
          nextDateStr: todayStr,
          interval: 0,
          stability: 0,
          difficulty: 0,
          lastReviewDate: null,
          lastPerformance: undefined,
        };

        set({ reviews: [...reviews, newReview] });
        playSound?.('coin');
        toast.success(`🧠 "${cleanTopic}" enviado para Revisão FSRS hoje!`);
        return true;
      },

      logCaveiraPdfStudy: ({ title = 'PDF Interativo', subject = '', minutes = 5 } = {}) => {
        const mins = Math.max(1, Math.min(480, Math.round(Number(minutes) || 1)));
        const { addStudyMinutes, setCoins, addXP, boostPetWithStudy } = get();
        addStudyMinutes(mins, null, { skipXp: true });
        addXP(Math.min(200, mins * 2), `Leitura de PDF (${subject || title}): ${mins} min`);
        setCoins(c => c + Math.min(25, Math.max(2, Math.ceil(mins / 3))));
        boostPetWithStudy?.('study');
        toast.success(`📄 +${mins} min de PDF (${subject || title}) registrados no QG!`);
        return mins;
      },

      syncCourseCatalogFromCaveira: (catalog) => {
        if (!catalog || !Array.isArray(catalog.modules) || catalog.modules.length === 0) {
          return { matchedSubjects: 0, updatedLessons: 0, addedLessons: 0 };
        }
        const { subjects = {} } = get();
        const nextSubjects = { ...subjects };
        let matchedSubjects = 0;
        let updatedLessons = 0;
        let addedLessons = 0;

        const SUBJECT_ALIASES = [
          { group: ['lingua portuguesa', 'portugues', 'gramatica', 'interpretacao de texto', 'ortografia'] },
          { group: ['legislacao de transito', 'transito', 'ctb', 'codigo de transito', 'contran'] },
          { group: ['raciocinio logico', 'rlm', 'matematica'] },
          { group: ['direito administrativo', 'administrativo'] },
          { group: ['direito constitucional', 'constitucional'] },
          { group: ['direito processual penal', 'processual penal', 'processo penal', 'dpp'] },
          { group: ['direito penal', 'penal'], excludeIf: ['processual', 'processo'] },
          { group: ['legislacao especial', 'leis especiais', 'extravagante'] },
          { group: ['direitos humanos', 'humanos'] },
          { group: ['informatica', 'redes', 'seguranca da informacao'] },
          { group: ['fisica', 'cinematica', 'dinamica'] },
          { group: ['etica', 'servico publico'] },
          { group: ['geopolitica', 'geografia'] },
          { group: ['redacao', 'discursiva'] },
        ];

        const normModuleMatch = (subName, modName) => {
          const s = normalizeCourseLookupKey(subName);
          const m = normalizeCourseLookupKey(modName);
          if (!s || !m) return false;
          if (s === m || m.includes(s) || s.includes(m)) return true;
          const sTokens = s.split(' ').filter(w => w.length > 3);
          if (sTokens.length > 0 && sTokens.every(tok => m.includes(tok))) return true;
          for (const rule of SUBJECT_ALIASES) {
            if (rule.excludeIf && rule.excludeIf.some(ex => m.includes(ex) || s.includes(ex))) continue;
            const sHit = rule.group.some(alias => s.includes(alias));
            const mHit = rule.group.some(alias => m.includes(alias));
            if (sHit && mHit) return true;
          }
          return false;
        };

        const incomingCourseId = String(catalog.courseId || '');
        const incomingCourseName = String(catalog.courseName || '').trim();

        const isSpecificNameMatch = (a, b) => {
          const na = normalizeCourseLookupKey(a);
          const nb = normalizeCourseLookupKey(b);
          if (!na || !nb) return false;
          if (na === nb) return true;
          if (na.length >= 6 && nb.length >= 6 && (nb.includes(na) || na.includes(nb))) return true;
          const toks = na.split(' ').filter(w => w.length > 3);
          return toks.length >= 2 && toks.every(t => nb.includes(t));
        };

        const parseMinToClock = (minVal) => {
          const mins = Number(minVal);
          if (!Number.isFinite(mins) || mins <= 0) return '';
          const totalSec = Math.round(mins * 60);
          const h = Math.floor(totalSec / 3600);
          const m = Math.floor((totalSec % 3600) / 60);
          const s = totalSec % 60;
          return h > 0
            ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
            : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        };

        catalog.modules.forEach((mod) => {
          if (!mod || !mod.name) return;
          const modLessons = Array.isArray(mod.lessons) ? mod.lessons : [];
          if (modLessons.length === 0 && !mod.moduleUrl) return;

          const firstBracket = modLessons[0]?.title?.match(/^\s*[[(]([^\]()]{3,40})[\])]/)?.[1] || '';
          const candidatesToMatch = [mod.name, incomingCourseName, firstBracket].filter(Boolean);

          // Escolhe a disciplina mais específica sem sobrescrever disciplinas presas a outro curso
          let targetEntry = null;
          let bestSubjectScore = 0;
          Object.entries(nextSubjects).forEach(([id, sub]) => {
            if (!sub) return;
            const subCourseId = String(extractCourseIdFromUrl(sub.caveiraModuleUrl) || sub.caveiraCourseId || '');
            if (
              isLegacyPortuguesIniciantesCourse({ courseId: incomingCourseId, courseName: incomingCourseName }) &&
              subCourseId === '197'
            ) {
              return;
            }
            const topicMatchesCourseId = (sub.topics || []).some(
              (t) => incomingCourseId && String(t?.caveiraCourseId || extractCourseIdFromUrl(t?.caveiraModuleUrl) || '') === incomingCourseId
            );
            const topicMatchesCourseName = incomingCourseName && (sub.topics || []).some(
              (t) => isSpecificNameMatch(t?.name, incomingCourseName) || isSpecificNameMatch(t?.caveiraCourseName, incomingCourseName)
            );
            const subMatchesCourseName = incomingCourseName && (
              isSpecificNameMatch(sub.name, incomingCourseName) || isSpecificNameMatch(sub.caveiraCourseName, incomingCourseName)
            );

            if (incomingCourseId && subCourseId && subCourseId !== incomingCourseId && !topicMatchesCourseId && !topicMatchesCourseName) {
              return;
            }

            let score = 0;
            if (incomingCourseId && subCourseId === incomingCourseId) score += 120;
            if (topicMatchesCourseId) score += 100;
            if (subMatchesCourseName) score += 90;
            if (topicMatchesCourseName) score += 70;
            if (candidatesToMatch.some((c) => isSpecificNameMatch(sub.name, c))) score += 60;
            if (candidatesToMatch.some((c) => normModuleMatch(sub.name, c))) score += 40;

            if (score > bestSubjectScore) {
              bestSubjectScore = score;
              targetEntry = [id, sub];
            }
          });
          if (!targetEntry) return;

          const [subId, subObj] = targetEntry;
          matchedSubjects++;
          const topics = Array.isArray(subObj.topics) ? subObj.topics.map(t => ({
            ...t,
            lessons: Array.isArray(t.lessons) ? t.lessons.map(l => ({ ...l })) : []
          })) : [];

          if (modLessons.length > 0 && topics.length === 0) {
            topics.push({
              id: `top_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: mod.name,
              ...(incomingCourseId ? { caveiraCourseId: incomingCourseId } : {}),
              ...(incomingCourseName ? { caveiraCourseName: incomingCourseName } : {}),
              ...(mod.moduleUrl ? { caveiraModuleUrl: mod.moduleUrl } : {}),
              completed: modLessons.filter(l => l.completed).length,
              total: modLessons.length,
              lessons: modLessons.map(l => ({
                name: l.title,
                duration: parseMinToClock(l.durationMin),
                completed: Boolean(l.completed),
                ...(l.url ? { caveiraUrl: l.url } : {}),
                ...(l.id ? { caveiraVideoId: l.id } : {}),
                ...(incomingCourseId ? { caveiraCourseId: incomingCourseId } : {}),
                ...(incomingCourseName ? { caveiraCourseName: incomingCourseName } : {})
              }))
            });
            addedLessons += modLessons.length;
          } else if (modLessons.length > 0) {
            const topicMatchingCourse = topics.find(
              (t) =>
                (incomingCourseId && String(t?.caveiraCourseId || extractCourseIdFromUrl(t?.caveiraModuleUrl) || '') === incomingCourseId) ||
                (incomingCourseName && (isSpecificNameMatch(t?.name, incomingCourseName) || isSpecificNameMatch(t?.caveiraCourseName, incomingCourseName)))
            );

            modLessons.forEach((les) => {
              if (!les || !les.title) return;
              let bestTopic = null;
              let bestIdx = -1;
              let bestScore = 0;

              for (const topic of topics) {
                const topicCid = String(topic?.caveiraCourseId || extractCourseIdFromUrl(topic?.caveiraModuleUrl) || '');
                if (incomingCourseId && topicCid && topicCid !== incomingCourseId) continue;

                const isCoursePreferredTopic = Boolean(
                  topicMatchingCourse && topic.id === topicMatchingCourse.id
                );

                (topic.lessons || []).forEach((existing, idx) => {
                  const baseSc = scoreLessonTitleMatch(existing?.name || '', les.title);
                  if (baseSc <= 0) return;
                  const effectiveSc = baseSc + (isCoursePreferredTopic ? 15 : 0);
                  if (effectiveSc > bestScore) {
                    bestScore = effectiveSc;
                    bestTopic = topic;
                    bestIdx = idx;
                  }
                });
              }

              if (bestScore >= 65 && bestTopic && bestIdx >= 0) {
                const cur = bestTopic.lessons[bestIdx];
                const curHasSpecificVideo = Boolean(cur?.caveiraUrl && String(cur.caveiraUrl).includes('course_video_id='));
                const curCourseId = String(cur?.caveiraCourseId || extractCourseIdFromUrl(cur?.caveiraUrl) || '');
                const belongsToAnotherCourse = Boolean(
                  curHasSpecificVideo && curCourseId && incomingCourseId && curCourseId !== incomingCourseId
                );
                if (!belongsToAnotherCourse) {
                  const incHasVerifiedVideo = Boolean(les.verifiedVideoUrl && les.url && String(les.url).includes('course_video_id='));
                  const incIsGenericModuleUrl = Boolean(les.url && extractModuleIdFromUrl(les.url) && !extractVideoIdFromUrl(les.url));
                  const isPortugues197 = incomingCourseId === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID;
                  const resolvedUrl = (isPortugues197 && incIsGenericModuleUrl && !curHasSpecificVideo)
                    ? cur.caveiraUrl
                    : (!curHasSpecificVideo || incHasVerifiedVideo)
                      ? (les.url || cur.caveiraUrl)
                      : cur.caveiraUrl;
                  bestTopic.lessons[bestIdx] = {
                    ...cur,
                    ...(resolvedUrl ? { caveiraUrl: resolvedUrl } : {}),
                    ...(les.id ? { caveiraVideoId: les.id } : {}),
                    ...(incomingCourseId ? { caveiraCourseId: incomingCourseId } : {}),
                    ...(incomingCourseName ? { caveiraCourseName: incomingCourseName } : {}),
                    ...(les.durationMin > 0 && !cur.duration ? { duration: parseMinToClock(les.durationMin) } : {})
                  };
                  updatedLessons++;
                }
              } else {
                const matchingTopic =
                  topicMatchingCourse ||
                  topics.find(t => isSpecificNameMatch(t?.name, mod.name)) ||
                  (String(subObj.caveiraCourseId || '') === incomingCourseId ? topics[0] : null);
                const matchingTopicCid = String(matchingTopic?.caveiraCourseId || extractCourseIdFromUrl(matchingTopic?.caveiraModuleUrl) || '');
                const canAppendToTopic = Boolean(
                  matchingTopic &&
                  (!matchingTopicCid || !incomingCourseId || matchingTopicCid === incomingCourseId) &&
                  (matchingTopicCid === incomingCourseId || String(subObj.caveiraCourseId || '') === incomingCourseId || isSpecificNameMatch(matchingTopic.name, incomingCourseName))
                );
                if (canAppendToTopic) {
                  matchingTopic.lessons = Array.isArray(matchingTopic.lessons) ? matchingTopic.lessons : [];
                  matchingTopic.lessons.push({
                    name: les.title,
                    duration: parseMinToClock(les.durationMin),
                    completed: Boolean(les.completed),
                    ...(les.url ? { caveiraUrl: les.url } : {}),
                    ...(les.id ? { caveiraVideoId: les.id } : {}),
                    ...(incomingCourseId ? { caveiraCourseId: incomingCourseId } : {}),
                    ...(incomingCourseName ? { caveiraCourseName: incomingCourseName } : {})
                  });
                  matchingTopic.total = Math.max(Number(matchingTopic.total) || 0, matchingTopic.lessons.length);
                  if (les.completed) {
                    matchingTopic.completed = Math.min(matchingTopic.total, (Number(matchingTopic.completed) || 0) + 1);
                  }
                  addedLessons++;
                }
              }
            });
          }

          const existingSubCourseId = String(subObj.caveiraCourseId || extractCourseIdFromUrl(subObj.caveiraModuleUrl) || '');
          const canUpdateSubjectBinding = !existingSubCourseId || !incomingCourseId || existingSubCourseId === incomingCourseId;
          const existingHasSpecificModule = Boolean(
            subObj.caveiraModuleUrl &&
            extractCourseIdFromUrl(subObj.caveiraModuleUrl) === incomingCourseId &&
            extractModuleIdFromUrl(subObj.caveiraModuleUrl)
          );
          const modHasSpecificModule = Boolean(mod.moduleUrl && extractModuleIdFromUrl(mod.moduleUrl));
          const preferredSubjectUrl =
            incomingCourseId === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID
              ? `https://app.caveira.com/courses/${incomingCourseId}`
              : modHasSpecificModule
                ? mod.moduleUrl
                : existingHasSpecificModule
                  ? subObj.caveiraModuleUrl
                  : (incomingCourseId ? `https://app.caveira.com/courses/${incomingCourseId}` : mod.moduleUrl);

          nextSubjects[subId] = {
            ...subObj,
            ...(canUpdateSubjectBinding && incomingCourseId ? { caveiraCourseId: incomingCourseId } : {}),
            ...(canUpdateSubjectBinding && incomingCourseName ? { caveiraCourseName: incomingCourseName } : {}),
            ...(canUpdateSubjectBinding && preferredSubjectUrl ? { caveiraModuleUrl: preferredSubjectUrl } : {}),
            topics
          };
        });

        if (matchedSubjects > 0) {
          set({ subjects: nextSubjects });
        }
        return { matchedSubjects, updatedLessons, addedLessons };
      },
});
