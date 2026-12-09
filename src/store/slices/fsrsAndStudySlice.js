import { supabase } from '../../lib/supabaseClient';
import { toast } from 'sonner';
import { parseDurationToSeconds, calculateLessonsForGoal } from '../../lib/durationHelpers';
import { applySubjectDaysToSchedule } from '../../lib/calendarBulkOps';
import {
  DEFAULT_FSRS_CALIBRATION,
  clampCalibrationMultiplier,
  normalizeSubjectCalibrationKey,
  resolveReviewSubjectLabel,
  buildSubjectCalibrationSummary,
  recordSubjectReviewOutcome,
} from '../../lib/fsrsCalibration';
import {
  clearPastCheckedLessonsInStorage,
  PROGRESSIVE_REVIEW_TARGET,
} from '../../lib/lessonMastery';
import { reorderTopicsWithPriority } from '../../lib/topicPriority';
import { getPendingReviewsLockStatus } from '../../lib/reviewPriorityEngine';
import { isLocalTestUser } from '../../lib/localTestAuth';
import { upsertFsrsReviewRow, upsertStudyActivityDay } from '../../lib/normalizedCloudSync';
import { DEFAULT_THEME_ID } from '../../lib/themes';
import { saveLocalRestorePoint } from '../../lib/backupManager';
import { PATENTES } from '../../hooks/useGamification';
import { getCleanInitialState, PERSISTED_KEYS, THEME_DEFINITIONS, THEME_LIST } from '../storeConfig';
import {
  storeRuntime,
  CAVEIRA_OWNER_KEY,
  LOCAL_STATE_STORAGE_KEY,
  writeLocalSnapshot,
  appendLocalBackup,
  hasMeaningfulUserData,
  normalizeHydratedState,
  persistLocalCaveiraQuestions,
  clearLocalCaveiraQuestions,
  listLocalRestorePoints,
  removeLocalRestorePoint,
  extractPersistedData,
} from '../helpers/storeHydration';

export const createFsrsAndStudySlice = (set, get) => ({
      getPendingReviews: () => {
        const { reviews, getLocalDateStr } = get();
        const today = getLocalDateStr();
        return (reviews || []).filter(r => {
          const isCaveira = Boolean(
            r.isCaveiraQuestion ||
            r.questionData ||
            String(r.id || '').startsWith('rev_caveira_') ||
            String(r.topicName || '').startsWith('[Caveira')
          );
          return isCaveira && r.nextDateStr <= today;
        });
      },

      // --- SETTERS BÁSICOS ---
      setSubjects: (subjects) => set((state) => ({ subjects: typeof subjects === 'function' ? subjects(state.subjects) : subjects })),
      updateSubject: (subjectId, updates) => set((state) => {
        const sub = state.subjects[subjectId];
        if (!sub) return state;
        return {
          subjects: {
            ...state.subjects,
            [subjectId]: {
              ...sub,
              ...(typeof updates === 'function' ? updates(sub) : updates)
            }
          }
        };
      }),
      setSubjectSpeed: (subjectId, speed) => set((state) => {
        const sub = state.subjects[subjectId];
        if (!sub) return state;
        return {
          subjects: {
            ...state.subjects,
            [subjectId]: {
              ...sub,
              speed: Math.min(4, Math.max(0.5, Math.round((Number(speed) || 1) * 100) / 100))
            }
          }
        };
      }),
      prioritizeSubjectTopic: (subjectId, topicKey) => {
        const sub = get().subjects?.[subjectId];
        if (!sub || !Array.isArray(sub.topics) || !topicKey) return false;
        const reordered = reorderTopicsWithPriority(sub.topics, topicKey);
        if (reordered === sub.topics) return false;
        set((state) => ({
          subjects: {
            ...state.subjects,
            [subjectId]: {
              ...state.subjects[subjectId],
              topics: reordered,
            },
          },
        }));
        return true;
      },
      setCycleSlotCounts: (cycleSlotCounts) => set({ cycleSlotCounts }),
      setDayOverride: (dateStr, subjectIds, slotCounts = []) => set(state => ({
        calendarOverrides: {
          ...(state.calendarOverrides || {}),
          [dateStr]: subjectIds
        },
        calendarOverrideCounts: {
          ...(state.calendarOverrideCounts || {}),
          [dateStr]: Array.isArray(slotCounts) ? [...slotCounts] : []
        },
        ...(dateStr === state.getLocalDateStr()
          ? { cycleCarryoverOffset: 0, lastCarryoverCheckDate: dateStr }
          : {})
      })),
      removeDayOverride: (dateStr) => set(state => {
        const next = { ...(state.calendarOverrides || {}) };
        const nextCounts = { ...(state.calendarOverrideCounts || {}) };
        delete next[dateStr];
        delete nextCounts[dateStr];
        return { calendarOverrides: next, calendarOverrideCounts: nextCounts };
      }),
      addFutureScheduleRule: ({ fromDate, dayOfWeek, cycleIndex, daySlots, slotCounts = [] }) => set(state => {
        if (!fromDate || !Array.isArray(daySlots)) return state;
        const isWeekly = (state.cycleScheduleType || 'weekly') === 'weekly';
        const nextCycle = isWeekly
          ? Array.from({ length: 7 }, (_, i) => Array.isArray(state.cycle?.[i]) ? [...state.cycle[i]] : [])
          : [...(state.cycle || [])];
        const nextCycleSlotCounts = isWeekly
          ? Array.from({ length: 7 }, (_, i) => Array.isArray(state.cycleSlotCounts?.[i]) ? [...state.cycleSlotCounts[i]] : [])
          : [...(state.cycleSlotCounts || [])];

        const hadPriorRuleForDay = (state.futureScheduleRules || []).some(r => {
          if (!r || r.v !== 2 || !r.fromDate || r.fromDate >= fromDate) return false;
          return (isWeekly && r.dayOfWeek !== undefined && dayOfWeek !== undefined)
            ? r.dayOfWeek === dayOfWeek
            : (r.dayOfWeek === dayOfWeek || r.cycleIndex === cycleIndex);
        });

        const targetIdx = isWeekly
          ? ((state.cycleWeekStart === 'monday' && dayOfWeek !== undefined) ? (dayOfWeek + 6) % 7 : (cycleIndex ?? dayOfWeek))
          : cycleIndex;

        if (targetIdx !== undefined && targetIdx >= 0 && (!nextCycle[targetIdx] || nextCycle[targetIdx].length === 0) && !hadPriorRuleForDay) {
          nextCycle[targetIdx] = [...daySlots];
          nextCycleSlotCounts[targetIdx] = Array.isArray(slotCounts) ? [...slotCounts] : [];
        }

        const todayStr = state.getLocalDateStr();
        return {
          cycle: nextCycle,
          cycleSlotCounts: nextCycleSlotCounts,
          ...(fromDate <= todayStr ? { cycleCarryoverOffset: 0, lastCarryoverCheckDate: todayStr } : {}),
          futureScheduleRules: [
            ...(state.futureScheduleRules || []).filter(r => {
              if (!r || r.v !== 2 || !r.fromDate) return false;
              const sameDay = (isWeekly && r.dayOfWeek !== undefined && dayOfWeek !== undefined)
                ? r.dayOfWeek === dayOfWeek
                : (r.dayOfWeek === dayOfWeek || r.cycleIndex === cycleIndex);
              return !(sameDay && r.fromDate >= fromDate);
            }),
            {
              id: 'rule_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
              v: 2,
              fromDate,
              dayOfWeek,
              cycleIndex,
              daySlots: [...daySlots],
              slotCounts: Array.isArray(slotCounts) ? [...slotCounts] : []
            }
          ]
        };
      }),
      removeFutureScheduleRule: (ruleId) => set(state => ({
        futureScheduleRules: (state.futureScheduleRules || []).filter(r => r && r.v === 2 && r.id !== ruleId)
      })),
      setCycle: (cycle) => set((state) => ({ cycle: typeof cycle === 'function' ? cycle(state.cycle) : cycle })),
      setCycleScheduleType: (cycleScheduleType) => set({ cycleScheduleType }),
      setCycleWeekStart: (cycleWeekStart) => set({ cycleWeekStart }),
      setCycleDayNames: (cycleDayNames) => set((state) => ({ 
        cycleDayNames: typeof cycleDayNames === 'function' ? cycleDayNames(state.cycleDayNames || []) : cycleDayNames 
      })),
      fillFullWeekCycle: (weekStart = null) => {
        const state = get();
        const start = weekStart || state.cycleWeekStart || 'sunday';
        const current = [...(state.cycle || [])];
        const newCycle = [];
        for (let i = 0; i < 7; i++) {
          newCycle.push(current[i] || []);
        }
        set({
          cycle: newCycle,
          cycleScheduleType: 'weekly',
          cycleWeekStart: start
        });
      },
      getWeekdayName: (dayIndex) => {
        const { cycleWeekStart, cycleDayNames } = get();
        if (cycleDayNames && cycleDayNames[dayIndex]) {
          return cycleDayNames[dayIndex];
        }
        const fullNamesSunday = [
          'Domingo',
          'Segunda-feira',
          'Terça-feira',
          'Quarta-feira',
          'Quinta-feira',
          'Sexta-feira',
          'Sábado'
        ];
        const fullNamesMonday = [
          'Segunda-feira',
          'Terça-feira',
          'Quarta-feira',
          'Quinta-feira',
          'Sexta-feira',
          'Sábado',
          'Domingo'
        ];
        const list = cycleWeekStart === 'monday' ? fullNamesMonday : fullNamesSunday;
        return list[dayIndex % 7] || `Dia ${dayIndex + 1}`;
      },
      setCoins: (coins) => set((state) => ({ coins: typeof coins === 'function' ? coins(state.coins) : coins })),
      setUserStats: (userStats) => set((state) => ({ userStats: typeof userStats === 'function' ? userStats(state.userStats) : userStats })),
      setStreakData: (streakData) => set((state) => ({ streakData: typeof streakData === 'function' ? streakData(state.streakData) : streakData })),
      setPushEnabled: (enabled) => set({ pushEnabled: enabled }),
      setPushTime: (time) => set({ pushTime: time }),
      
      getTodayDate: () => {
        const today = get().getLocalDateStr();
        return new Date(`${today}T12:00:00`);
      },

      // --- MOTOR FSRS v6 (21 PARÂMETROS) ---
      // Pesos padrão otimizados para v6
      fsrs_w: [
        0.4025, 1.4612, 3.3458, 15.6965, // S0
        5.8659, 1.3411, 1.0142,          // D0, D_change
        0.2233, 2.3081, 0.1332, 1.0772,  // Success Stability terms
        2.2131, 0.1174, 0.3134, 1.5852,  // Failure Stability terms
        0.2272, 2.8804,                  // Unused/Metadata
        0.449, 1.66,                     // Curve Shape
        0.44, 0.98, 0.58                 // Extra/Revised weights for v6 (21 total)
      ],
      retention_target: 0.88,

      calculateNextInterval: (stability) => {
        const { retention_target } = get();
        // Fórmula de intervalo FSRS: S * ( (R^-1/w18 - 1) / (0.9^-1/w18 - 1) )
        // Simplificada para w18 = -0.5 (padrão): S * (R - 1) / (0.9 - 1)
        // Aqui usamos a fórmula direta de v6
        const interval = stability * (Math.pow(retention_target, 1 / -0.5) - 1) / (Math.pow(0.9, 1 / -0.5) - 1);
        return Math.max(1, Math.round(interval));
      },

      updateFsrsCard: (card, rating) => {
        const { fsrs_w, getTodayDate } = get();
        const w = fsrs_w;
        const g = rating; // 1: Again, 2: Hard, 3: Good, 4: Easy
        
        let s = card.stability || 0;
        let d = card.difficulty || 0;
        const today = getTodayDate();
        const lastDateObj = card.lastReviewDate ? new Date(card.lastReviewDate) : today;
        const lastLocalNoon = isNaN(lastDateObj.getTime())
          ? today
          : new Date(lastDateObj.getFullYear(), lastDateObj.getMonth(), lastDateObj.getDate(), 12, 0, 0);
        const t = Math.max(0, Math.round((today - lastLocalNoon) / (1000 * 60 * 60 * 24)));

        // Probabilidade de Retenção Atual (R) baseado no Fator Exato para 90% em t=S
        const factor = Math.pow(0.9, 1 / -0.5) - 1; 
        const retrievability = s === 0 ? 1 : Math.pow(1 + factor * t / s, -0.5);

        if (s === 0) {
          // Inicialização (Primeira Vez)
          s = w[g - 1];
          d = Math.min(10, Math.max(1, w[4] - w[5] * (g - 3)));
        } else {
          // Atualização de Dificuldade
          d = d - w[6] * (g - 3);
          d = Math.min(10, Math.max(1, d + w[6] * (w[4] - d) / 10)); // Mean reversion

          if (g > 1) {
            // Sucesso (com penalidade Hard w[15] e bônus Easy w[16])
            // Se t === 0 (revisão adiantada ou no mesmo dia), garante ganho mínimo discreto em vez de 0
            const effectiveR = t === 0 ? Math.min(retrievability, 0.92) : retrievability;
            const hardPenalty = g === 2 ? w[15] : 1;
            const easyBonus = g === 4 ? w[16] : 1;
            const s_growth = 1 + Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp(w[10] * (1 - effectiveR)) - 1) * hardPenalty * easyBonus;
            s = s * s_growth;
          } else {
            // Falha (Again)
            const s_forget = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - retrievability));
            s = Math.min(s, s_forget);
          }
        }

        const baseInterval = get().calculateNextInterval(s);
        const { fsrsCalibration, reviews, subjects } = get();
        const subjectLabel = resolveReviewSubjectLabel(card, subjects);
        const subjectKey = normalizeSubjectCalibrationKey(subjectLabel);
        const summary = buildSubjectCalibrationSummary(fsrsCalibration, reviews, subjects);
        const profile = summary.byKey?.[subjectKey] || { multiplier: 1.0, status: summary.enabled ? 'collecting' : 'paused' };
        const multiplier = summary.enabled ? (Number(profile.multiplier) || 1.0) : 1.0;
        const nextInterval = g > 1 ? Math.max(1, Math.round(baseInterval * multiplier)) : 1;

        return {
          stability: s,
          difficulty: d,
          nextInterval,
          baseInterval,
          calibrationMultiplier: multiplier,
          calibrationStatus: profile.status || 'collecting',
          subjectLabel,
          lastReviewDate: today.toISOString()
        };
      },
      setWeeklySprint: (weeklySprint) => set((state) => ({ weeklySprint: typeof weeklySprint === 'function' ? weeklySprint(state.weeklySprint) : weeklySprint })),
      setReviews: (reviews) => set((state) => ({ reviews: typeof reviews === 'function' ? reviews(state.reviews) : reviews })),
      setReviewStats: (reviewStats) => set((state) => ({ reviewStats: typeof reviewStats === 'function' ? reviewStats(state.reviewStats) : reviewStats })),
      setSimulados: (simulados) => {
        set((state) => ({
          simulados: typeof simulados === 'function' ? simulados(state.simulados) : simulados,
        }));
        get().syncSimuladoWeaknessReviews?.();
      },
      setLifeRoutine: (lifeRoutine) => set((state) => ({ lifeRoutine: typeof lifeRoutine === 'function' ? lifeRoutine(state.lifeRoutine) : lifeRoutine })),
      setDiscursivaData: (discursivaData) => set((state) => ({ discursivaData: typeof discursivaData === 'function' ? discursivaData(state.discursivaData) : discursivaData })),
      setTafHistory: (tafHistory) => set((state) => ({ tafHistory: typeof tafHistory === 'function' ? tafHistory(state.tafHistory) : tafHistory })),
      setTafTrainingStatus: (tafTrainingStatus) => set({ tafTrainingStatus }),
      setGlobalModal: (globalModal) => set({ globalModal }),
      setIsDarkMode: (isDarkMode) => {
        set({ isDarkMode });
        try {
          localStorage.setItem('qg_prf_dark_mode', String(Boolean(isDarkMode)));
        } catch (_) {}
      },
      setTargetExamDate: (targetExamDate) => set({ targetExamDate }),
      setActiveTab: (activeTab) => set({ activeTab }),
      setCurrentDayIndex: (currentDayIndex) => set({ currentDayIndex }),
      setCompletedToday: (completedToday) => set((state) => {
        const today = state.getLocalDateStr();
        // Se a data guardada não é hoje, o valor anterior é de outro dia e nunca deve ser considerado.
        const base = state.completedTodayDate === today ? (state.completedToday || []) : [];
        const nextCompleted = typeof completedToday === 'function' ? completedToday(base) : completedToday;
        const baseProgress = state.completedTodayDate === today ? (state.slotProgressToday || {}) : {};
        return {
          completedToday: nextCompleted,
          completedTodayDate: today,
          slotProgressToday: Array.isArray(nextCompleted) && nextCompleted.length === 0 ? {} : baseProgress
        };
      }),
      reopenTodaySlot: (slotIndex) => {
        if (slotIndex === null || slotIndex === undefined) return;
        set((state) => {
          const today = state.getLocalDateStr();
          if (state.completedTodayDate !== today) return state;
          const prevCompleted = Array.isArray(state.completedToday) ? state.completedToday : [];
          const nextCompleted = prevCompleted.filter((idx) => idx !== slotIndex);
          const nextProgress = { ...(state.slotProgressToday || {}) };
          delete nextProgress[slotIndex];
          return {
            completedToday: nextCompleted,
            completedTodayDate: today,
            slotProgressToday: nextProgress,
          };
        });
      },
      resetCycleCarryover: () => set({ cycleCarryoverOffset: 0, lastCarryoverCheckDate: get().getLocalDateStr() }),

      // Detecta a virada do dia real: zera os blocos concluídos de ontem e atualiza a chave de "hoje".
      syncDayRollover: () => {
        const state = get();
        const today = state.getLocalDateStr();
        const patch = {};
        if (state.todayKey !== today) patch.todayKey = today;
        if (state.completedTodayDate !== today) {
          patch.completedToday = [];
          patch.completedTodayDate = today;
          patch.slotProgressToday = {};
        }

        // Carryover automático no modo semanal: se um dia programado não foi estudado, empurra a grade para frente.
        if (state.cycleScheduleType === 'weekly') {
          const {
            lastCarryoverCheckDate,
            cycleCarryoverOffset = 0,
            studyHistory = {},
            calendarOverrides = {},
            futureScheduleRules = [],
            cycle = [],
            cycleWeekStart = 'sunday'
          } = state;

          const formatLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const [ty, tm, td] = today.split('-').map(Number);
          const todayObj = new Date(ty, tm - 1, td);
          const yesterdayObj = new Date(ty, tm - 1, td - 1);
          const yesterdayStr = formatLocal(yesterdayObj);

          const hadScheduledStudyOnDate = (dateObj, dateStr, currentOffset) => {
            if (calendarOverrides && Array.isArray(calendarOverrides[dateStr])) {
              return calendarOverrides[dateStr].length > 0;
            }
            const [dy, dm, dd] = String(dateStr).split('-').map(Number);
            const effDateObj = (currentOffset > 0 && dy && dm && dd)
              ? new Date(dy, dm - 1, dd - currentOffset)
              : dateObj;
            const effDateStr = currentOffset > 0 ? formatLocal(effDateObj) : dateStr;
            if (currentOffset > 0 && calendarOverrides && Array.isArray(calendarOverrides[effDateStr])) {
              return calendarOverrides[effDateStr].length > 0;
            }
            const dow = dateObj.getDay();
            const rawIdx = cycleWeekStart === 'monday' ? (dow + 6) % 7 : dow;
            const effIdx = ((rawIdx - currentOffset) % 7 + 7) % 7;
            const effDow = effDateObj.getDay();
            const matchingRules = (futureScheduleRules || [])
              .filter(r => {
                if (!r || r.v !== 2 || !r.fromDate || r.fromDate > effDateStr) return false;
                if (r.dayOfWeek !== undefined) return r.dayOfWeek === effDow;
                return r.cycleIndex === effIdx;
              })
              .sort((a, b) => b.fromDate.localeCompare(a.fromDate));
            if (matchingRules.length > 0 && Array.isArray(matchingRules[0].daySlots)) {
              return matchingRules[0].daySlots.length > 0;
            }
            return Array.isArray(cycle?.[effIdx]) && cycle[effIdx].length > 0;
          };

          if (!lastCarryoverCheckDate) {
            let nextOffset = cycleCarryoverOffset;
            const hasPriorStudy = Object.entries(studyHistory || {}).some(([d, m]) => d < today && Number(m) > 0);
            if (hasPriorStudy && hadScheduledStudyOnDate(yesterdayObj, yesterdayStr, cycleCarryoverOffset)) {
              if ((studyHistory?.[yesterdayStr] || 0) <= 0) {
                nextOffset = (cycleCarryoverOffset + 1) % 7;
              }
            }
            patch.cycleCarryoverOffset = nextOffset;
            patch.lastCarryoverCheckDate = today;
          } else if (lastCarryoverCheckDate < today) {
            const [ly, lm, ld] = String(lastCarryoverCheckDate).split('-').map(Number);
            let cursor = new Date(ly, lm - 1, ld);
            const minStart = new Date(ty, tm - 1, td - 14);
            if (cursor < minStart) cursor = minStart;

            let nextOffset = cycleCarryoverOffset;
            while (cursor < todayObj) {
              const dStr = formatLocal(cursor);
              if ((studyHistory?.[dStr] || 0) > 0) {
                nextOffset = 0;
              } else if (hadScheduledStudyOnDate(cursor, dStr, nextOffset)) {
                nextOffset = (nextOffset + 1) % 7;
              }
              cursor.setDate(cursor.getDate() + 1);
            }
            patch.cycleCarryoverOffset = nextOffset;
            patch.lastCarryoverCheckDate = today;
          }
        } else if (state.lastCarryoverCheckDate !== today) {
          patch.cycleCarryoverOffset = 0;
          patch.lastCarryoverCheckDate = today;
        }

        if (Object.keys(patch).length === 0) return false;
        set(patch);
        return true;
      },
      setCalendarDate: (calendarDate) => set({ calendarDate }),
      setReviewCalendarDate: (reviewCalendarDate) => set({ reviewCalendarDate }),
      setSeasonalData: (seasonalData) => set((state) => ({ seasonalData: typeof seasonalData === 'function' ? seasonalData(state.seasonalData) : seasonalData })),
      setWeeklyMissions: (weeklyMissions) => set((state) => ({ weeklyMissions: typeof weeklyMissions === 'function' ? weeklyMissions(state.weeklyMissions) : weeklyMissions })),
      setReviewModal: (reviewModal) => set({ reviewModal }),
      setClassConfirmModal: (classConfirmModal) => set({ classConfirmModal }),
      setReplaceSubjectModal: (replaceSubjectModal) => set({ replaceSubjectModal }),
      setEnableSounds: (enableSounds) => set({ enableSounds }),
      addXP: (amount, message = "", dateStrOverride = null) => {
        get().playSound('xp');
        let finalAmount = amount;
        let boostUsed = false;
        
        const activeBoosts = get().activeBoosts || { xpBoostActions: 0, streakShieldActive: false };
        if (activeBoosts.xpBoostActions > 0) {
          finalAmount = amount * 2;
          boostUsed = true;
        }

        const todayStr = dateStrOverride || get().getLocalDateStr();
        set((state) => {
          const stateActiveBoosts = state.activeBoosts || { xpBoostActions: 0, streakShieldActive: false };
          const prevHistory = Array.isArray(state.xpHistory) ? state.xpHistory : [];
          const existingIdx = prevHistory.findIndex(h => h && h.date === todayStr);
          const nextHistory = existingIdx >= 0
            ? prevHistory.map((h, i) => i === existingIdx ? { ...h, xp: (h.xp || 0) + finalAmount } : h)
            : [...prevHistory.slice(-29), { date: todayStr, xp: finalAmount }];

          return {
            userStats: { ...state.userStats, xp: state.userStats.xp + finalAmount },
            seasonalData: { ...state.seasonalData, seasonXp: state.seasonalData.seasonXp + finalAmount },
            xpHistory: nextHistory,
            activeBoosts: boostUsed ? {
              ...stateActiveBoosts,
              xpBoostActions: Math.max(0, stateActiveBoosts.xpBoostActions - 1)
            } : stateActiveBoosts
          };
        });

        if (message) {
          const boostMsg = boostUsed ? ` [Boost 2x Ativo! +${finalAmount - amount} XP]` : "";
          toast.success(`${message}${boostMsg}`);
        }

        // Verifica avanço de temporada
        get().checkAndAdvanceSeason();
      },

      unlockMedal: (medalId) => {
        const { userStats } = get();
        if (!userStats.medals.includes(medalId)) {
          set((state) => ({
            userStats: { ...state.userStats, medals: [...state.userStats.medals, medalId] }
          }));
          return true;
        }
        return false;
      },

      completeTafTraining: () => {
        const { getLocalDateStr, tafTrainingStatus, addXP, setCoins, setTafTrainingStatus, updateMissionProgress } = get();
        const today = getLocalDateStr();
        if (tafTrainingStatus.lastDoneDate === today) return false;

        addXP(50, "Treino Físico do Dia concluído");
        get().playSound('coin');
        setCoins(prev => prev + 30);
        setTafTrainingStatus({ lastDoneDate: today });
        updateMissionProgress('taf', 1);
        get().updateDailyMissionProgress('taf', 1);
        get().boostPetWithStudy('taf');
        return true; 
      },

      toggleFsrsAutoCalibration: (enabled) => set((state) => ({
        fsrsCalibration: {
          ...DEFAULT_FSRS_CALIBRATION,
          ...(state.fsrsCalibration || {}),
          enabled: typeof enabled === 'boolean' ? enabled : !(state.fsrsCalibration?.enabled !== false),
        },
      })),

      setFsrsSubjectManualMultiplier: (subjectKey, subjectLabel, multiplierOrNull) => set((state) => {
        const key = normalizeSubjectCalibrationKey(subjectKey || subjectLabel);
        const prevCal = {
          ...DEFAULT_FSRS_CALIBRATION,
          ...(state.fsrsCalibration || {}),
          subjectStats: { ...(state.fsrsCalibration?.subjectStats || {}) },
        };
        const prevEntry = prevCal.subjectStats[key] || {
          key,
          label: subjectLabel || key,
          total: 0,
          hits: 0,
          luckyHits: 0,
          recentOutcomes: [],
        };
        if (multiplierOrNull === null || multiplierOrNull === undefined) {
          const rest = { ...prevEntry };
          delete rest.manualMultiplier;
          prevCal.subjectStats[key] = { ...rest, updatedAt: new Date().toISOString() };
        } else {
          prevCal.subjectStats[key] = {
            ...prevEntry,
            label: prevEntry.label || subjectLabel || key,
            manualMultiplier: clampCalibrationMultiplier(multiplierOrNull),
            updatedAt: new Date().toISOString(),
          };
        }
        return { fsrsCalibration: prevCal };
      }),

      resetFsrsCalibration: () => set(() => ({
        fsrsCalibration: { ...DEFAULT_FSRS_CALIBRATION, subjectStats: {} },
      })),

      handleReviewSubmit: (reviewId, performance, meta = {}) => {
        const { reviews, getLocalDateStr, addXP, setCoins, updateMissionProgress, setReviews, setReviewStats, updateFsrsCard, subjects } = get();
        const reviewIndex = reviews.findIndex(r => r.id === reviewId);
        if (reviewIndex === -1) return;

        const review = reviews[reviewIndex];
        const isLuckyHit = Boolean(meta?.luckyHit);

        // Mapear Performance para Notas FSRS (1-4); Acerto por Sorte (#21) força revisão curta
        let rating = 3; // Default Good
        if (isLuckyHit) rating = 1;
        else if (performance >= 1.0) rating = 4; // Easy
        else if (performance >= 0.80) rating = 3; // Good
        else if (performance >= 0.60) rating = 2; // Hard
        else rating = 1; // Again

        const fsrsUpdate = updateFsrsCard(review, rating);
        const effectiveStability = isLuckyHit ? Math.min(fsrsUpdate.stability || 1, 1.2) : fsrsUpdate.stability;
        const effectiveInterval = isLuckyHit ? 1 : fsrsUpdate.nextInterval;
        const effectivePerf = isLuckyHit ? 0.25 : performance;
        const nextDate = get().getTodayDate();
        nextDate.setDate(nextDate.getDate() + effectiveInterval);
        const todayStr = getLocalDateStr(get().getTodayDate());

        const newReviews = [...reviews];
        newReviews[reviewIndex] = {
          ...review,
          stability: effectiveStability,
          difficulty: fsrsUpdate.difficulty,
          interval: effectiveInterval,
          nextDateStr: getLocalDateStr(nextDate),
          lastReviewDate: fsrsUpdate.lastReviewDate,
          lastPerformance: effectivePerf,
          trend: effectivePerf - (review.lastPerformance ?? 0.75),
          updatedAt: Date.now(),
          ...(isLuckyHit ? { luckyHitCount: (Number(review.luckyHitCount) || 0) + 1, lastLuckyHitDate: todayStr } : {}),
        };

        setReviews(newReviews);
        try {
          const nowIso = new Date().toISOString();
          writeLocalSnapshot(get(), {
            dirty: true,
            savedAt: nowIso,
            keyTimestamps: { ...(storeRuntime._keyTimestamps || {}), reviews: nowIso },
          });
        } catch (_) {}
        setReviewStats(prev => ({
          ...prev,
          totalDone: prev.totalDone + 1,
          correct: rating > 1 ? prev.correct + 1 : prev.correct,
          streak: rating > 1 ? prev.streak + 1 : 0,
          luckyHits: (Number(prev?.luckyHits) || 0) + (isLuckyHit ? 1 : 0),
        }));

        addXP(rating > 1 ? 30 : 10, isLuckyHit ? 'Auditoria Anti-Sorte FSRS' : 'Auditoria FSRS v6');
        const subjectLabel = fsrsUpdate.subjectLabel || resolveReviewSubjectLabel(review, subjects);
        const defaultMinutesToAdd = meta?.skipDefaultMinutes ? 0 : 2;

        set(state => {
          const dailyReviewStats = state.dailyReviewStats || {};
          const todayStats = dailyReviewStats[todayStr] || { total: 0, correct: 0 };
          const newDailyReviewStats = {
            ...dailyReviewStats,
            [todayStr]: {
              total: todayStats.total + 1,
              correct: rating > 1 ? todayStats.correct + 1 : todayStats.correct
            }
          };

          const newState = {
            ...(defaultMinutesToAdd > 0
              ? {
                  studyHistory: {
                    ...state.studyHistory,
                    [todayStr]: (state.studyHistory?.[todayStr] || 0) + defaultMinutesToAdd
                  },
                  userStats: {
                    ...state.userStats,
                    totalStudyMinutes: (state.userStats?.totalStudyMinutes || 0) + defaultMinutesToAdd
                  },
                  weeklySprint: {
                    ...state.weeklySprint,
                    currentMinutes: (state.weeklySprint?.currentMinutes || 0) + defaultMinutesToAdd
                  },
                }
              : {}),
            dailyReviewStats: newDailyReviewStats,
            fsrsCalibration: recordSubjectReviewOutcome(state.fsrsCalibration, subjectLabel, {
              passed: rating > 1,
              luckyHit: isLuckyHit,
            }),
          };

          return newState;
        });

        get().registerStudyActivity?.(todayStr);

        const activeUser = get().user;
        if (activeUser?.id && !isLocalTestUser(activeUser)) {
          const stNow = get();
          void upsertFsrsReviewRow(supabase, activeUser.id, newReviews[reviewIndex]);
          void upsertStudyActivityDay(supabase, activeUser.id, todayStr, {
            minutes: stNow.studyHistory?.[todayStr] || 0,
            reviewTotal: stNow.dailyReviewStats?.[todayStr]?.total || 0,
            reviewCorrect: stNow.dailyReviewStats?.[todayStr]?.correct || 0,
          });
        }

        // Verifica medalha Muralha (5 dias consecutivos com 100% de acerto nas revisões executadas)
        const dailyReviewStatsAfter = get().dailyReviewStats || {};
        let has5DaysAfter = true;
        for (let i = 0; i < 5; i++) {
          const checkDate = new Date(get().getTodayDate());
          checkDate.setDate(checkDate.getDate() - i);
          const checkDateStr = getLocalDateStr(checkDate);
          const dayStat = dailyReviewStatsAfter[checkDateStr];
          if (!dayStat || dayStat.total === 0 || dayStat.correct !== dayStat.total) {
            has5DaysAfter = false;
            break;
          }
        }
        if (has5DaysAfter) {
          get().unlockMedal('muralha');
        }

        if (rating > 1) {
          get().playSound('coin');
          setCoins(c => c + 5);
          updateMissionProgress('review', 1);
          get().updateDailyMissionProgress('review', 1);
        }
        get().boostPetWithStudy('review');
      },

      handleReplaceSubject: (dayIndex, slotIndex, oldSubjectId, newSubjectId) => {
        if (!newSubjectId) return;
        const dateInfo = get().getRelativeDateInfo?.(dayIndex);
        const rawFullDateStr = dateInfo?.fullDateStr;
        set(state => {
          const isWeekly = (state.cycleScheduleType || 'weekly') === 'weekly';
          const hasExplicitTodayOverride = Boolean(rawFullDateStr && Array.isArray(state.calendarOverrides?.[rawFullDateStr]));
          const carryover = (isWeekly && dateInfo?.isToday && !hasExplicitTodayOverride) ? (state.cycleCarryoverOffset || 0) : 0;
          const targetDayIndex = carryover > 0 ? ((dayIndex - carryover) % 7 + 7) % 7 : dayIndex;
          let fullDateStr = rawFullDateStr;
          if (carryover > 0 && rawFullDateStr) {
            const p = String(rawFullDateStr).split('-').map(Number);
            if (p.length === 3) {
              const effD = new Date(p[0], p[1] - 1, p[2] - carryover);
              fullDateStr = `${effD.getFullYear()}-${String(effD.getMonth() + 1).padStart(2, '0')}-${String(effD.getDate()).padStart(2, '0')}`;
            }
          }

          const baseCycle = isWeekly
            ? Array.from({ length: 7 }, (_, i) => Array.isArray(state.cycle?.[i]) ? [...state.cycle[i]] : [])
            : [...(state.cycle || [])];

          const newCycle = baseCycle.map((daySlots, dIdx) => {
            if (dIdx !== targetDayIndex || !Array.isArray(daySlots)) return daySlots;
            return daySlots.map((subId, sIdx) =>
              sIdx === slotIndex && subId === oldSubjectId ? newSubjectId : subId
            );
          });

          const nextOverrides = { ...(state.calendarOverrides || {}) };
          if (fullDateStr && Array.isArray(nextOverrides[fullDateStr])) {
            nextOverrides[fullDateStr] = nextOverrides[fullDateStr].map((subId, sIdx) =>
              sIdx === slotIndex && subId === oldSubjectId ? newSubjectId : subId
            );
          }

          let nextRules = state.futureScheduleRules || [];
          if (fullDateStr && Array.isArray(nextRules) && nextRules.length > 0) {
            const parts = String(fullDateStr).split('-').map(Number);
            const dayDateObj = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
            const dayOfWeek = dayDateObj.getDay();
            const matchingRules = nextRules
              .filter(r => {
                if (!r || r.v !== 2 || !r.fromDate || r.fromDate > fullDateStr) return false;
                if (isWeekly && r.dayOfWeek !== undefined) return r.dayOfWeek === dayOfWeek;
                return r.dayOfWeek === dayOfWeek || r.cycleIndex === targetDayIndex;
              })
              .sort((a, b) => b.fromDate.localeCompare(a.fromDate));

            if (matchingRules.length > 0) {
              const activeRuleId = matchingRules[0].id;
              nextRules = nextRules.map(r => {
                if (!r || r.id !== activeRuleId || !Array.isArray(r.daySlots)) return r;
                return {
                  ...r,
                  daySlots: r.daySlots.map((subId, sIdx) =>
                    sIdx === slotIndex && subId === oldSubjectId ? newSubjectId : subId
                  )
                };
              });
            }
          }

          return {
            cycle: newCycle,
            calendarOverrides: nextOverrides,
            futureScheduleRules: nextRules
          };
        });
      },

      getLocalDateStr: (date) => {
        const targetDate = date || new Date();
        const offset = targetDate.getTimezoneOffset();
        const localDate = new Date(targetDate.getTime() - (offset * 60 * 1000));
        return localDate.toISOString().split('T')[0];
      },

      getEffectiveStreak: () => {
        const { streakData, activeBoosts, getLocalDateStr } = get();
        const current = streakData?.currentStreak || 0;
        const lastCheckDate = streakData?.lastCheckDate;
        if (!lastCheckDate || current <= 0) return 0;
        const today = getLocalDateStr();
        if (lastCheckDate === today) return current;
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = getLocalDateStr(yesterday);
        if (lastCheckDate === yesterdayStr) return current;
        if (activeBoosts?.streakShieldActive) return current;
        return 0;
      },

      registerStudyActivity: (activityDateStr = null) => {
        const { getLocalDateStr, streakData, setStreakData, setCoins, studyHistory } = get();
        const today = getLocalDateStr();
        const targetDate = (activityDateStr && /^\d{4}-\d{2}-\d{2}$/.test(activityDateStr) && activityDateStr <= today)
          ? activityDateStr
          : today;
        const lastCheckDate = streakData?.lastCheckDate || null;

        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = getLocalDateStr(yesterday);

        if (lastCheckDate && lastCheckDate >= targetDate) {
          // Se o usuário já estudou hoje mas registrou ontem retroativamente e havia estudado anteontem, recupera a continuidade da sequência
          if (targetDate === yesterdayStr && lastCheckDate === today && (streakData?.currentStreak || 0) <= 1) {
            const [yy, ym, yd] = yesterdayStr.split('-').map(Number);
            const dayBeforeYest = new Date(yy, ym - 1, yd);
            dayBeforeYest.setDate(dayBeforeYest.getDate() - 1);
            const dayBeforeYestStr = getLocalDateStr(dayBeforeYest);
            if ((studyHistory?.[dayBeforeYestStr] || 0) > 0) {
              setStreakData({ ...streakData, currentStreak: (streakData?.currentStreak || 1) + 1 });
            }
          }
          return;
        }

        let newStreak = streakData?.currentStreak || 0;
        let newHasHadBreak = Boolean(streakData?.hasHadBreak);

        const [ty, tm, td] = targetDate.split('-').map(Number);
        const prevDay = new Date(ty, tm - 1, td);
        prevDay.setDate(prevDay.getDate() - 1);
        const prevDayStr = getLocalDateStr(prevDay);

        if (lastCheckDate === prevDayStr) {
          newStreak += 1;
        } else if (!lastCheckDate) {
          // Primeiro estudo da conta: inicia ofensiva sem marcar quebra (evita medalha Fênix indevida no dia 7)
          newStreak = 1;
        } else {
          // Havia lastCheckDate anterior ao dia anterior -> houve quebra real
          const activeBoosts = get().activeBoosts || { xpBoostActions: 0, streakShieldActive: false };
          if (activeBoosts.streakShieldActive && targetDate === today) {
            set(state => ({
              activeBoosts: {
                ...(state.activeBoosts || {}),
                streakShieldActive: false
              }
            }));
            toast.success("🛡️ Escudo de Streak consumido! Sua ofensiva foi protegida.");
            newStreak = streakData?.currentStreak || 1;
          } else {
            newStreak = 1;
            newHasHadBreak = true;
          }
        }

        setStreakData({ lastCheckDate: targetDate, currentStreak: newStreak, hasHadBreak: newHasHadBreak });
        if (newStreak === 7) {
          setCoins(c => c + 100);
          if (newHasHadBreak) {
            get().unlockMedal('fenix');
          }
        }
      },

      // Nota: tanto PomodoroTimer (via addStudyMinutes) quanto watchClass somam minutos em studyHistory e weeklySprint.
      addStudyMinutes: (minutes, dateStrOverride = null, { skipXp = false } = {}) => {
        const { getLocalDateStr, setUserStats, setWeeklySprint, addXP } = get();
        if (minutes <= 0) return;
        
        const targetDateStr = dateStrOverride || getLocalDateStr();
        setUserStats(prev => ({ ...prev, totalStudyMinutes: (prev.totalStudyMinutes || 0) + minutes }));
        setWeeklySprint(prev => ({ ...prev, currentMinutes: (prev.currentMinutes || 0) + minutes }));
        
        // XP reward for using pomodoro (2 XP per minute)
        if (!skipXp) {
          addXP(minutes * 2, "Sessão Pomodoro Concluída", targetDateStr);
        }
        
        set(state => ({
          studyHistory: {
            ...state.studyHistory,
            [targetDateStr]: (state.studyHistory?.[targetDateStr] || 0) + minutes
          }
        }));
        get().updateDailyMissionProgress('minutes', minutes);
        get().registerStudyActivity(targetDateStr);

        const activeUser = get().user;
        if (activeUser?.id && !isLocalTestUser(activeUser)) {
          const stNow = get();
          void upsertStudyActivityDay(supabase, activeUser.id, targetDateStr, {
            minutes: stNow.studyHistory?.[targetDateStr] || 0,
            reviewTotal: stNow.dailyReviewStats?.[targetDateStr]?.total || 0,
            reviewCorrect: stNow.dailyReviewStats?.[targetDateStr]?.correct || 0,
          });
        }
      },

      watchClass: (subjectId, slotIndex, amountWatched = 1, speed = null, studyDateStr = null, plannedBlockCount = null, options = null) => {
        const { subjects, getActiveTopic, addXP, setUserStats, setWeeklySprint, setCoins, setCompletedToday, getLocalDateStr, getStartOfWeek, getTodayDate } = get();
        if (!options?.bypassReviewLock) {
          const lockStatus = getPendingReviewsLockStatus({
            reviews: get().reviews,
            progressiveReviews: get().progressiveReviews,
            todayStr: getLocalDateStr(),
          });
          if (lockStatus.isLessonCompletionLocked) {
            toast.error(lockStatus.reason);
            return false;
          }
        }
        const activeTopic = getActiveTopic(subjectId);
        if (!activeTopic) return;
        const skipSlotCompletion = Boolean(options && options.skipSlotCompletion);

        const todayObj = getTodayDate();
        const todayStr = getLocalDateStr(todayObj);
        const targetDateStr = (studyDateStr && /^\d{4}-\d{2}-\d{2}$/.test(studyDateStr) && studyDateStr <= todayStr)
          ? studyDateStr
          : todayStr;
        const isRetroactive = targetDateStr < todayStr;
        const [, tm, td] = targetDateStr.split('-').map(Number);
        const currentWeekStartStr = getLocalDateStr(getStartOfWeek(todayObj));
        const isInCurrentWeek = targetDateStr >= currentWeekStartStr;

        const parsedSpeed = Number(speed);
        const fallbackSpeed = Number(subjects[subjectId]?.speed);
        const effectiveSpeed = (
          speed !== null &&
          speed !== undefined &&
          speed !== '' &&
          Number.isFinite(parsedSpeed) &&
          parsedSpeed > 0
        )
          ? parsedSpeed
          : (Number.isFinite(fallbackSpeed) && fallbackSpeed > 0 ? fallbackSpeed : 1);

        const newSubjects = { ...subjects };
        const subject = { ...newSubjects[subjectId] };
        const topics = [...subject.topics];
        const topicIndex = topics.findIndex(t => t.id === activeTopic.id);
        
        let actualWatched = 0;
        if (topicIndex !== -1) {
          const currentCompleted = topics[topicIndex].completed;
          const total = topics[topicIndex].total;
          const newCompleted = Math.min(total, currentCompleted + amountWatched);
          actualWatched = Math.max(0, newCompleted - currentCompleted);
          
          if (newCompleted > currentCompleted) {
            // Calcular minutos reais: usa duração da aula se disponível (lessons[]), senão 60min por aula
            const topicLessonsArr = topics[topicIndex].lessons || [];
            let addedMinutes = 0;
            for (let i = currentCompleted; i < newCompleted; i++) {
              const lesson = topicLessonsArr[i];
              const origSec = parseDurationToSeconds(lesson?.duration);
              const mins = (origSec > 0 ? origSec : 3600) / 60;
              addedMinutes += (mins / effectiveSpeed);
            }
            addedMinutes = Math.round(addedMinutes);
            if (!Number.isFinite(addedMinutes) || (addedMinutes === 0 && actualWatched > 0)) {
              addedMinutes = Math.round((60 * actualWatched) / effectiveSpeed);
            }
            
            const targetBr = `${String(td).padStart(2, '0')}/${String(tm).padStart(2, '0')}`;
            addXP(
              100 * actualWatched,
              isRetroactive ? `Progresso registrado em ${targetBr}` : "Progresso em disciplina",
              targetDateStr
            );
            setUserStats(prev => ({ ...prev, totalStudyMinutes: (prev.totalStudyMinutes || 0) + addedMinutes }));
            if (isInCurrentWeek) {
              setWeeklySprint(prev => ({ ...prev, currentMinutes: (prev.currentMinutes || 0) + addedMinutes }));
            }
            
            set(state => {
              const prevDayMinutes = state.studyHistory?.[targetDateStr] || 0;
              const shouldReduceCarryover =
                isRetroactive &&
                prevDayMinutes <= 0 &&
                addedMinutes > 0 &&
                state.cycleScheduleType === 'weekly' &&
                (state.cycleCarryoverOffset || 0) > 0;
              return {
                studyHistory: {
                  ...state.studyHistory,
                  [targetDateStr]: prevDayMinutes + addedMinutes
                },
                ...(shouldReduceCarryover
                  ? { cycleCarryoverOffset: Math.max(0, (state.cycleCarryoverOffset || 0) - 1) }
                  : {})
              };
            });
            if (!isRetroactive) {
              get().updateDailyMissionProgress('minutes', addedMinutes);
            }
            // FSRS exclusivo para questões do Caveira: aulas assistidas não geram cards em reviews.
          }

          topics[topicIndex] = { ...topics[topicIndex], completed: newCompleted };
          if (typeof localStorage !== 'undefined') {
            try {
              clearPastCheckedLessonsInStorage(localStorage, {
                subjectId,
                topicId: activeTopic.id,
                completedThreshold: newCompleted,
                todayDateStr: todayStr,
              });
            } catch (_) {}
          }
        }
        subject.topics = topics;
        newSubjects[subjectId] = subject;
        
        set({ subjects: newSubjects });
        if (actualWatched > 0) {
          setCoins(prev => prev + (10 * actualWatched));
          if (isInCurrentWeek) {
            get().updateMissionProgress('study', actualWatched);
          }
          if (!isRetroactive) {
            get().updateDailyMissionProgress('study', actualWatched);
          }
          get().registerStudyActivity(targetDateStr);
        }
        if (!isRetroactive && !skipSlotCompletion && slotIndex !== null && slotIndex !== undefined) {
          const hasMoreLessonsInSubject = topics.some(
            (t) => (Number(t.completed) || 0) < (Number(t.total) || 0)
          );
          const curState = get();
          const baseProgress = curState.completedTodayDate === todayStr && curState.slotProgressToday
            ? curState.slotProgressToday
            : {};
          const existing = baseProgress[slotIndex];
          const isMatchingExisting = existing && (!existing.subjectId || existing.subjectId === subjectId);
          const watchedStep = actualWatched > 0 ? actualWatched : Math.max(1, Math.floor(Number(amountWatched) || 1));
          const targetCount = isMatchingExisting && Number(existing.target) > 0
            ? Math.floor(Number(existing.target))
            : Number(plannedBlockCount) > 0
              ? Math.floor(Number(plannedBlockCount))
              : watchedStep;
          const newWatched = (isMatchingExisting ? Math.max(0, Number(existing.watched) || 0) : 0) + watchedStep;
          const isBlockFullyCompleted = newWatched >= targetCount || !hasMoreLessonsInSubject;

          if (isBlockFullyCompleted) {
            setCompletedToday(prev => !prev.includes(slotIndex) ? [...prev, slotIndex] : prev);
            set((s) => {
              const nextProgress = { ...(s.completedTodayDate === todayStr ? (s.slotProgressToday || {}) : {}) };
              delete nextProgress[slotIndex];
              return { slotProgressToday: nextProgress, completedTodayDate: todayStr };
            });
          } else {
            set((s) => {
              const nextProgress = {
                ...(s.completedTodayDate === todayStr ? (s.slotProgressToday || {}) : {}),
                [slotIndex]: { watched: newWatched, target: targetCount, subjectId }
              };
              const baseCompleted = s.completedTodayDate === todayStr ? (s.completedToday || []) : [];
              return {
                completedToday: baseCompleted,
                completedTodayDate: todayStr,
                slotProgressToday: nextProgress
              };
            });
          }
        }
        get().boostPetWithStudy('class');
      },

      advanceDay: () => {
        const { cycle, currentDayIndex, setCurrentDayIndex, setCompletedToday } = get();
        if (cycle.length === 0) return;
        
        get().registerStudyActivity();

        // Em modo semanal o "dia do ciclo" é sempre o dia real da semana (Ciclo.jsx o resincroniza),
        // então avançar não mexe no índice nem nos blocos concluídos: só streak/moedas acima.
        if ((get().cycleScheduleType || 'weekly') !== 'weekly') {
          const cycleLen = Math.max(1, cycle.length);
          const nextIndex = (currentDayIndex + 1) % cycleLen;
          setCurrentDayIndex(nextIndex);
          setCompletedToday([]);
        }

        // Lógica de verificação semanal e temporada
        get().checkAndResetWeekly();
        get().checkAndAdvanceSeason();
      },

      handleBulkAddConfirm: (subjectId, bulkText) => {
        const topics = bulkText.split('\n')
          .filter(line => line.trim() !== '')
          .map((line, idx) => ({
            id: 't_' + Date.now() + '_' + idx,
            name: line.trim(),
            total: 10,
            completed: 0
          }));

        set(state => {
          const newSubjects = { ...state.subjects };
          if (newSubjects[subjectId]) {
            newSubjects[subjectId] = {
              ...newSubjects[subjectId],
              topics: [...(newSubjects[subjectId].topics || []), ...topics]
            };
          }
          return { subjects: newSubjects };
        });
      },

      executeTacticalReset: async () => {
        const clean = getCleanInitialState();
        set((state) => ({
          ...clean,
          isDarkMode: state.isDarkMode,
          activeTheme: THEME_DEFINITIONS[state.activeTheme] ? state.activeTheme : DEFAULT_THEME_ID,
          unlockedThemes: THEME_LIST.map((t) => t.id),
          unlockedAvatars: state.unlockedAvatars || clean.unlockedAvatars,
          enableSounds: state.enableSounds ?? true,
          targetExamDate: state.targetExamDate || clean.targetExamDate,
          userStats: {
            ...clean.userStats,
            avatar: state.userStats?.avatar || clean.userStats.avatar,
            displayName: state.userStats?.displayName || ''
          }
        }));
        
        // Sincroniza o reset com a nuvem e limpa chave separada de questões
        try { clearLocalCaveiraQuestions(); } catch (_) {}
        try { window.postMessage({ source: 'QG_WEB_APP', type: 'CLEAR_SESSION' }, '*'); } catch (_) {}
        const { saveToCloud } = get();
        await saveToCloud({ allowEmptyOverwrite: true });
      },

      executeSelectiveReset: async (options = {}) => {
        const {
          all,
          subjects,
          watchedLessons,
          calendarSchedule,
          raioXCaveira,
          fsrs,
          dueloCTB,
          career,
          mascot,
          coinsRewards
        } = options;

        if (all) {
          return await get().executeTotalWipe();
        }

        // Snapshot de segurança pré-reset no localStorage caso o usuário resete algo por engano
        const preResetState = get();
        if (hasMeaningfulUserData(preResetState)) {
          const preResetSnapshot = {};
          PERSISTED_KEYS.forEach(key => {
            if (preResetState[key] !== undefined) preResetSnapshot[key] = preResetState[key];
          });
          appendLocalBackup(preResetSnapshot, 'pre_selective_reset');
        }

        const clean = getCleanInitialState();
        const changes = {};
        const summary = [];

        // 1. Apagar somente as disciplinas
        if (subjects) {
          changes.subjects = {};
          changes.cycle = [[], [], [], [], [], [], []];
          changes.cycleSlotCounts = [[], [], [], [], [], [], []];
          changes.currentDayIndex = 0;
          changes.cycleDayNames = [];
          changes.completedToday = [];
          changes.completedTodayDate = null;
          changes.slotProgressToday = {};
          changes.subjectGoals = {};
          changes.subjectTimeGoal = {};
          changes.calendarOverrides = {};
          changes.calendarOverrideCounts = {};
          changes.futureScheduleRules = [];
          changes.studyHistory = {};
          changes.cycleCarryoverOffset = 0;
          changes.lastCarryoverCheckDate = get().getLocalDateStr();
          summary.push('Disciplinas & Ciclo');
        }

        // 1b. Zerar somente as aulas assistidas (mantendo matérias, assuntos e aulas cadastradas)
        if (watchedLessons && !subjects) {
          const currentSubjects = get().subjects || {};
          const resetSubjects = {};
          Object.entries(currentSubjects).forEach(([id, sub]) => {
            resetSubjects[id] = {
              ...sub,
              topics: (sub.topics || []).map(t => ({
                ...t,
                completed: 0,
                ...(Array.isArray(t.lessons)
                  ? { lessons: t.lessons.map(l => ({ ...l, completed: false })) }
                  : {})
              }))
            };
          });
          changes.subjects = resetSubjects;
          changes.completedToday = [];
          changes.completedTodayDate = null;
          changes.slotProgressToday = {};
          changes.cycleCarryoverOffset = 0;
          changes.lastCarryoverCheckDate = get().getLocalDateStr();
          summary.push('Aulas Assistidas');
        }

        // 1c. Remover somente as matérias colocadas no calendário e no ciclo
        if (calendarSchedule && !subjects) {
          const isWeekly = (get().cycleScheduleType || 'weekly') === 'weekly';
          changes.cycle = isWeekly ? [[], [], [], [], [], [], []] : [];
          changes.cycleSlotCounts = isWeekly ? [[], [], [], [], [], [], []] : [];
          changes.currentDayIndex = 0;
          changes.cycleDayNames = [];
          changes.completedToday = [];
          changes.completedTodayDate = null;
          changes.slotProgressToday = {};
          changes.calendarOverrides = {};
          changes.calendarOverrideCounts = {};
          changes.futureScheduleRules = [];
          changes.cycleCarryoverOffset = 0;
          changes.lastCarryoverCheckDate = get().getLocalDateStr();
          summary.push('Calendário & Ciclo');
        }

        // 2. Apagar somente o Raio-X Caveira
        if (raioXCaveira) {
          changes.caveiraQuestions = [];
          const currentReviews = changes.reviews !== undefined ? changes.reviews : (get().reviews || []);
          changes.reviews = currentReviews.filter(r => !(r.isCaveiraQuestion || String(r.id || '').startsWith('rev_caveira_') || String(r.topicName || '').startsWith('[Caveira')));
          try { clearLocalCaveiraQuestions(); } catch (_) {}
          try { window.postMessage({ source: 'QG_WEB_APP', type: 'CLEAR_SESSION' }, '*'); } catch (_) {}
          summary.push('Raio-X Caveira');
        }

        // 3. Apagar somente as revisões FSRS
        if (fsrs) {
          changes.reviews = [];
          changes.progressiveReviews = [];
          changes.reviewStats = { totalDone: 0, correct: 0, streak: 0, luckyHits: 0 };
          changes.dailyReviewStats = {};
          changes.fsrsCalibration = { ...DEFAULT_FSRS_CALIBRATION, subjectStats: {} };
          if (!raioXCaveira) {
            const currentCaveira = changes.caveiraQuestions !== undefined ? changes.caveiraQuestions : (get().caveiraQuestions || []);
            changes.caveiraQuestions = currentCaveira.map(q => ({
              ...q,
              fsrsCreated: false,
              fsrsRequested: false,
              fsrsDismissed: true,
            }));
          }
          summary.push('Revisões FSRS');
        }

        // 4. Apagar somente os dados do Duelo CTB
        if (dueloCTB) {
          try {
            localStorage.removeItem('alvo_legal_seen_statements_v1');
            localStorage.removeItem('alvo_legal_high_score_v1');
            localStorage.removeItem('qg_duelo_fps_topic_stats_v1');
          } catch (_) {}
          if (!raioXCaveira) {
            const currentCaveira = changes.caveiraQuestions !== undefined ? changes.caveiraQuestions : (get().caveiraQuestions || []);
            changes.caveiraQuestions = currentCaveira.filter(q => !(q.source?.includes('Duelo') || q.origin?.includes('FPS') || String(q.id || '').startsWith('fps-') || String(q.id || '').startsWith('duelo_')));
          }
          if (!fsrs) {
            const currentReviews = changes.reviews !== undefined ? changes.reviews : (get().reviews || []);
            changes.reviews = currentReviews.filter(r => !(
              r.origin?.includes('FPS') ||
              r.questionData?.origin?.includes('FPS') ||
              r.questionData?.source?.includes('Duelo') ||
              String(r.id || '').startsWith('rev_fps_') ||
              String(r.id || '').startsWith('rev_caveira_duelo_') ||
              String(r.id || '').startsWith('rev_caveira_fps-') ||
              String(r.caveiraQuestionId || '').startsWith('fps-') ||
              String(r.caveiraQuestionId || '').startsWith('duelo_')
            ));
          }
          summary.push('Duelo CTB / CONTRAN');
        }

        if (!raioXCaveira && changes.caveiraQuestions !== undefined) {
          try {
            persistLocalCaveiraQuestions(changes.caveiraQuestions, get().user?.id || null);
          } catch (_) {}
        }

        // 5. Apagar dados da carreira e começar do zero
        if (career) {
          const prevUserStats = get().userStats || {};
          changes.userStats = {
            xp: 0,
            medals: [],
            totalStudyMinutes: 0,
            avatar: prevUserStats.avatar || '/assets/gamification/avatar_male.png',
            displayName: prevUserStats.displayName || '',
            totalPurchases: coinsRewards ? 0 : (prevUserStats.totalPurchases || 0)
          };
          changes.xpHistory = [];
          changes.streakData = { currentStreak: 0, lastCheckDate: null };
          changes.weeklySprint = { goalHours: 35, currentMinutes: 0, weekStart: new Date().toISOString() };
          changes.weeklyMissions = clean.weeklyMissions;
          changes.dailyMissions = [];
          changes.lastDailyResetDate = null;
          changes.seasonalData = clean.seasonalData;
          changes.syntaxLevel = 0;
          changes.activeBoosts = { xpBoostActions: 0, streakShieldActive: false };
          summary.push('Evolução de Carreira');
        }

        // 6. Resetar o mascote
        if (mascot) {
          changes.petData = clean.petData;
          summary.push('Mascote K9');
        }

        // 7. Resetar as moedas e recompensas
        if (coinsRewards) {
          changes.coins = 250;
          changes.unlockedThemes = THEME_LIST.map((t) => t.id);
          changes.activeTheme = DEFAULT_THEME_ID;
          changes.unlockedAvatars = [
            '/assets/gamification/avatar_male.png',
            '/assets/gamification/avatar_female.png'
          ];
          changes.activeBoosts = { xpBoostActions: 0, streakShieldActive: false };
          if (!career) {
            const prevUserStats = get().userStats || {};
            changes.userStats = { ...prevUserStats, totalPurchases: 0 };
          }
          summary.push('Moedas & Recompensas');
        }

        // Aplica alterações atômicas no estado
        set(changes);

        // Sincroniza com a nuvem (Supabase)
        const { saveToCloud } = get();
        await saveToCloud({ allowEmptyOverwrite: true });

        return summary;
      },

      applySubjectDaysInCalendar: async (subjectId, selectedDaysOfWeek = [], slotCount = 0, fromDate = '') => {
        if (!subjectId) return;
        const st = get();
        if ((st.cycleScheduleType || 'weekly') !== 'weekly') return;
        const todayStr = st.getLocalDateStr ? st.getLocalDateStr() : '';
        const updated = applySubjectDaysToSchedule(st, subjectId, selectedDaysOfWeek, slotCount, todayStr, fromDate);
        if (!updated || Object.keys(updated).length === 0) return;
        set(updated);
        if (st.user?.id) {
          await get().saveToCloud({ allowEmptyOverwrite: true });
        }
      },

      createLocalRestorePoint: (reason = 'manual', label = '') => {
        const st = get();
        const snapshot = extractPersistedData(st);
        return saveLocalRestorePoint(snapshot, {
          reason,
          label,
          userId: st.user?.id || null,
          force: reason === 'manual',
        });
      },

      getLocalRestorePoints: () => {
        return listLocalRestorePoints(get().user?.id || null);
      },

      deleteLocalRestorePoint: (pointId) => {
        removeLocalRestorePoint(pointId);
        return listLocalRestorePoints(get().user?.id || null);
      },

      restoreFromLocalPoint: async (pointId) => {
        const st = get();
        const points = listLocalRestorePoints(st.user?.id || null);
        const target = points.find((p) => p.id === pointId);
        if (!target || !target.data) {
          toast.error('Ponto de restauração não encontrado.');
          return false;
        }
        // Salva ponto preventivo antes da restauração
        if (hasMeaningfulUserData(st)) {
          saveLocalRestorePoint(extractPersistedData(st), {
            reason: 'pre_restore',
            userId: st.user?.id || null,
          });
        }
        const restored = normalizeHydratedState(target.data, target.data.caveiraQuestions || []);
        set({ ...restored });
        get().syncDayRollover?.();
        get().checkAndResetWeekly?.();
        get().checkAndResetDailyMissions?.();
        get().syncAndRepairCaveiraReviews?.();
        try {
          persistLocalCaveiraQuestions(restored.caveiraQuestions || [], get().user?.id || null);
        } catch (_) {}
        await get().saveToCloud({ allowEmptyOverwrite: true });
        toast.success('Ponto de restauração aplicado com sucesso.');
        return true;
      },

      executeTotalWipe: async () => {
        const st = get();
        const { user } = st;
        // Backup preventivo antes de zerar tudo, permitindo desfazer em Backup & Sistema
        if (hasMeaningfulUserData(st)) {
          saveLocalRestorePoint(extractPersistedData(st), {
            reason: 'pre_total_wipe',
            userId: user?.id || null,
          });
        }
        clearTimeout(storeRuntime._debounceTimer);
        clearTimeout(storeRuntime._localDebounceTimer);
        clearTimeout(storeRuntime._retryTimer);
        storeRuntime._keyTimestamps = {};
        try {
          clearLocalCaveiraQuestions();
          localStorage.removeItem(LOCAL_STATE_STORAGE_KEY);
          localStorage.removeItem('alvo_legal_seen_statements_v1');
          localStorage.removeItem('alvo_legal_high_score_v1');
          localStorage.removeItem('qg_duelo_fps_topic_stats_v1');
        } catch (_) {}
        
        const cleanState = getCleanInitialState();

        // 1. Limpa memória e extensão imediatamente
        try { window.postMessage({ source: 'QG_WEB_APP', type: 'CLEAR_SESSION' }, '*'); } catch (_) {}
        set(cleanState);

        // 2. Força sobrescrita na nuvem (Supabase) como fonte da verdade
        if (user && !isLocalTestUser(user)) {
          const persistedCleanState = extractPersistedData(cleanState);
          try {
            const { data: updateData, error: updateError } = await supabase
              .from('profiles')
              .update({ 
                full_data: persistedCleanState, 
                updated_at: new Date().toISOString() 
              })
              .eq('id', user.id)
              .select('updated_at');
            
            if (updateError) throw updateError;
            
            if (!updateData || updateData.length === 0) {
              const { error: insertError } = await supabase
                .from('profiles')
                .insert({
                  id: user.id,
                  full_data: persistedCleanState,
                  updated_at: new Date().toISOString()
                });
                
              if (insertError) throw insertError;
            }
            console.log("✅ Nuvem purificada com sucesso.");
          } catch (error) {
            console.error('❌ Erro crítico ao limpar nuvem:', error);
            toast.error("Erro ao limpar dados na nuvem. Verifique sua conexão.");
            return;
          }
        }

        // 3. Recarregamento limpo para garantir integridade
        window.location.reload();
      },

      updateMissionProgress: (type, amount) => {
        const { weeklyMissions, setWeeklyMissions, setGlobalModal } = get();
        const updatedMissions = weeklyMissions.map(mission => {
          if (mission.type === type && !mission.completed) {
            const newCurrent = Math.min(mission.goal, mission.current + amount);
            const isNowCompleted = newCurrent >= mission.goal;
            
            if (isNowCompleted && !mission.completed) {
              // Notificar via modal global
              setGlobalModal({
                title: "🎯 Missão Cumprida!",
                message: `Você completou a missão: ${mission.title}. Resgate sua recompensa no Painel!`,
                isAlert: true
              });
            }
            
            return { ...mission, current: newCurrent, completed: isNowCompleted };
          }
          return mission;
        });
        setWeeklyMissions(updatedMissions);
      },

      claimMissionReward: (missionId) => {
        const { weeklyMissions, setWeeklyMissions, addXP, setCoins } = get();
        const missionIndex = weeklyMissions.findIndex(m => m.id === missionId);
        if (missionIndex === -1 || !weeklyMissions[missionIndex].completed || weeklyMissions[missionIndex].claimed) return;

        const mission = weeklyMissions[missionIndex];
        addXP(mission.xpReward, `Recompensa de Missão: ${mission.title}`);
        get().playSound('coin');
        setCoins(c => c + mission.coinReward);

        const updatedMissions = [...weeklyMissions];
        updatedMissions[missionIndex] = { ...mission, claimed: true };
        setWeeklyMissions(updatedMissions);
      },

      unlockAvatar: (avatarPath, cost) => {
        const { coins, unlockedAvatars, setCoins, unlockMedal } = get();
        if (coins < cost) {
          toast.error("Moedas insuficientes para desbloquear este avatar!");
          return false;
        }
        if (unlockedAvatars.includes(avatarPath)) {
          toast.error("Avatar já desbloqueado!");
          return false;
        }
        setCoins(c => c - cost);
        set(state => ({
          unlockedAvatars: [...state.unlockedAvatars, avatarPath],
          userStats: {
            ...state.userStats,
            totalPurchases: (state.userStats?.totalPurchases || 0) + 1
          }
        }));
        const newPurchases = (get().userStats?.totalPurchases || 0);
        if (newPurchases >= 5) unlockMedal('investidor');
        toast.success("Avatar desbloqueado com sucesso! 🎉");
        get().playSound('levelUp');
        return true;
      },

      selectAvatar: (avatarPath) => {
        const { unlockedAvatars } = get();
        if (!unlockedAvatars.includes(avatarPath)) {
          toast.error("Você precisa desbloquear este avatar antes de equipá-lo!");
          return false;
        }
        set(state => ({
          userStats: {
            ...state.userStats,
            avatar: avatarPath
          }
        }));
        toast.success("Avatar equipado com sucesso! 🛡️");
        return true;
      },

      checkAndResetDailyMissions: () => {
        const { getLocalDateStr, lastDailyResetDate } = get();
        const todayStr = getLocalDateStr();
        
        if (lastDailyResetDate !== todayStr) {
          // --- MULTA DE PROCRASTINAÇÃO ---
          // Se não é a primeira execução da vida (lastDailyResetDate existe)
          // E o usuário tem mais de 5 revisões estritamente atrasadas (anteriores a hoje)
          if (lastDailyResetDate) {
            const overdueCount = (get().reviews || []).filter(r => r.nextDateStr && r.nextDateStr < todayStr).length;
            if (overdueCount > 5) {
              const penalty = (overdueCount - 5) * 2; // -2 moedas por cada revisão atrasada além de 5
              set(state => ({ coins: Math.max(0, state.coins - penalty) }));
            }
          }

          const defaultDaily = [
            { id: 'd1', title: 'Foco Diário', description: 'Estude por 30 minutos', goal: 30, current: 0, xpReward: 30, coinReward: 10, type: 'minutes', completed: false, claimed: false },
            { id: 'd2', title: 'Aula Concluída', description: 'Marque uma aula como concluída', goal: 1, current: 0, xpReward: 20, coinReward: 5, type: 'study', completed: false, claimed: false },
            { id: 'd3', title: 'Revisão Tática', description: 'Realize 1 revisão FSRS', goal: 1, current: 0, xpReward: 15, coinReward: 5, type: 'review', completed: false, claimed: false },
          ];
          set({
            dailyMissions: defaultDaily,
            lastDailyResetDate: todayStr
          });
          return true;
        }
        return false;
      },

      updateDailyMissionProgress: (type, amount) => {
        const { checkAndResetDailyMissions } = get();
        checkAndResetDailyMissions();
        const currentDailyMissions = get().dailyMissions;
        
        const updated = currentDailyMissions.map(m => {
          if (m.type === type && !m.completed) {
            const newCurrent = Math.min(m.goal, m.current + amount);
            const isCompleted = newCurrent >= m.goal;
            if (isCompleted) {
              toast.success(`Contrato Diário cumprido: ${m.title}! 🎯`);
            }
            return { ...m, current: newCurrent, completed: isCompleted };
          }
          return m;
        });
        set({ dailyMissions: updated });
      },

      claimDailyMissionReward: (missionId) => {
        const { dailyMissions, addXP, setCoins } = get();
        const index = dailyMissions.findIndex(m => m.id === missionId);
        if (index === -1 || !dailyMissions[index].completed || dailyMissions[index].claimed) return;

        const mission = dailyMissions[index];
        addXP(mission.xpReward, `Contrato Cumprido: ${mission.title}`);
        get().playSound('coin');
        setCoins(c => c + mission.coinReward);

        const updated = [...dailyMissions];
        updated[index] = { ...mission, claimed: true };
        set({ dailyMissions: updated });
      },

      // --- HELPERS ---
      getThermometer: (perf) => {
        if (perf === undefined) return { label: 'Inédito', color: 'bg-slate-100 text-slate-400', icon: '❄️' };
        if (perf >= 0.9) return { label: 'Blindado', color: 'bg-emerald-100 text-emerald-600 border-emerald-200', icon: '🔋' };
        if (perf >= 0.7) return { label: 'Estável', color: 'bg-blue-100 text-blue-600 border-blue-200', icon: '📡' };
        return { label: 'Crítico', color: 'bg-red-100 text-red-600 border-red-200', icon: '⚠️' };
      },

      getActiveTopic: (subjectId) => {
        const { subjects } = get();
        const subject = subjects[subjectId];
        if (!subject) return null;
        return (subject.topics || []).find(t => t.completed < t.total) || null;
      },

      getCurrentPatente: () => {
        const { userStats } = get();
        const sorted = [...PATENTES].reverse();
        return sorted.find(p => userStats.xp >= p.minXp) || PATENTES[0];
      },

      getSubjectProgress: (subId) => {
        const { subjects } = get();
        const s = subjects[subId];
        if (!s) return 0;
        let t = 0; let c = 0;
        (s.topics || []).forEach(x => { t += x.total; c += x.completed; });
        return t === 0 ? 0 : Math.round((c / t) * 100);
      },

      getCycleIndexForDate: (targetDateInput, baseTodayInput = null) => {
        const { cycle = [], currentDayIndex = 0, cycleScheduleType = 'weekly', cycleWeekStart = 'sunday', cycleCarryoverOffset = 0 } = get();
        const targetDate = targetDateInput instanceof Date ? targetDateInput : new Date(targetDateInput || Date.now());
        const rawToday = baseTodayInput instanceof Date ? baseTodayInput : get().getTodayDate();
        const t0 = new Date(rawToday.getFullYear(), rawToday.getMonth(), rawToday.getDate());
        const t1 = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
        if (cycleScheduleType === 'weekly') {
          const targetDOW = targetDate.getDay();
          const rawIdx = (cycleWeekStart === 'monday') ? (targetDOW + 6) % 7 : targetDOW;
          if (cycleCarryoverOffset > 0 && t1.getTime() === t0.getTime()) {
            return ((rawIdx - cycleCarryoverOffset) % 7 + 7) % 7;
          }
          return rawIdx;
        }
        const cycleLen = Math.max(1, cycle.length);
        const diffDays = Math.round((t1.getTime() - t0.getTime()) / (1000 * 60 * 60 * 24));
        return ((currentDayIndex + diffDays) % cycleLen + cycleLen) % cycleLen;
      },

      getRelativeDateInfo: (idx) => {
        const { currentDayIndex, cycle, cycleScheduleType, cycleWeekStart = 'sunday' } = get();
        const today = new Date();
        const diasSemana = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
        const nomesCompletosSemana = [
          'DOMINGO',
          'SEGUNDA-FEIRA',
          'TERÇA-FEIRA',
          'QUARTA-FEIRA',
          'QUINTA-FEIRA',
          'SEXTA-FEIRA',
          'SÁBADO'
        ];

        if (cycleScheduleType === 'weekly') {
          const todayDOW = today.getDay();
          const currentWeekIndex = (cycleWeekStart === 'monday') ? (todayDOW + 6) % 7 : todayDOW;
          const dayDiff = idx - currentWeekIndex;
          
          const targetDate = new Date(today);
          targetDate.setDate(today.getDate() + dayDiff);
          const targetDOW = targetDate.getDay();
          
          const isToday = dayDiff === 0;
          const isPast = dayDiff < 0;
          const isFuture = dayDiff > 0;
          const customName = get().cycleDayNames && get().cycleDayNames[idx];
          
          return {
            title: isToday ? 'HOJE' : diasSemana[targetDOW],
            dateStr: `${targetDate.getDate().toString().padStart(2, '0')}/${(targetDate.getMonth() + 1).toString().padStart(2, '0')}`,
            fullDateStr: get().getLocalDateStr(targetDate),
            isToday,
            isPast,
            isFuture,
            dayDiff,
            weekDayName: customName || nomesCompletosSemana[targetDOW],
            shortName: diasSemana[targetDOW]
          };
        }

        let offset = idx - currentDayIndex;
        if (cycle.length > 0 && offset < 0) offset += cycle.length; 
        const targetDate = new Date(today);
        targetDate.setDate(today.getDate() + offset);
        return { 
          title: offset === 0 ? 'HOJE' : diasSemana[targetDate.getDay()], 
          dateStr: `${targetDate.getDate().toString().padStart(2, '0')}/${(targetDate.getMonth() + 1).toString().padStart(2, '0')}`, 
          fullDateStr: get().getLocalDateStr(targetDate),
          isToday: offset === 0,
          isPast: false,
          isFuture: offset > 0,
          dayDiff: offset,
          weekDayName: `DIA ${idx + 1}`,
          shortName: `D${idx + 1}`
        };
      },

      getSubjectEstimates: () => {
        const { subjects, cycle, cycleSlotCounts, completedToday: rawCompletedToday, completedTodayDate, subjectTimeGoal, calendarOverrides, calendarOverrideCounts, futureScheduleRules, cycleScheduleType = 'weekly' } = get();
        // completedToday de outro dia nunca é válido
        const completedToday = completedTodayDate === get().getLocalDateStr() ? (rawCompletedToday || []) : [];
        const estimates = [];
        const remainingClasses = {};
        const remainingMinutesDict = {};
        const remainingAccelMinutesDict = {};
        const remainingLessonsQueue = {};
        const classesPerBlockDict = {};

        Object.values(subjects).forEach(subject => {
          let remaining = 0;
          let remainingMinutes = 0;
          let remainingAccelMinutes = 0;
          const spd = Math.max(0.5, Number(subject.speed) || 1);
          const goalMin = Number(subject.timeGoalMinutes || subjectTimeGoal?.[subject.id]) || 0;
          const queue = [];

          (subject.topics || []).forEach(t => {
            const completed = t.completed || 0;
            remaining += Math.max(0, t.total - completed);
            const topicLessonsArr = t.lessons || [];
            for (let i = completed; i < t.total; i++) {
              const lesson = topicLessonsArr[i];
              const origSec = parseDurationToSeconds(lesson?.duration);
              const mins = (origSec > 0 ? origSec : 3600) / 60;
              const accelMins = mins / spd;
              remainingMinutes += mins;
              remainingAccelMinutes += accelMins;
              queue.push({ duration: lesson?.duration, durationMins: mins, accelMins });
            }
          });

          remainingClasses[subject.id] = remaining;
          remainingMinutesDict[subject.id] = Math.round(remainingMinutes);
          remainingAccelMinutesDict[subject.id] = Math.round(remainingAccelMinutes);
          remainingLessonsQueue[subject.id] = queue;

          // Estimativa de aulas por bloco
          if (Number(subject.lessonsPerBlock) > 0) {
            classesPerBlockDict[subject.id] = Math.floor(Number(subject.lessonsPerBlock));
          } else if (goalMin > 0 && queue.length > 0) {
            const avgAccel = remainingAccelMinutes / queue.length;
            classesPerBlockDict[subject.id] = Math.max(1, Math.round(goalMin / Math.max(1, avgAccel)));
          } else {
            classesPerBlockDict[subject.id] = 1;
          }

          if (remaining === 0) {
            estimates.push({ 
              ...subject, 
              remaining: 0, 
              remainingMinutes: 0, 
              remainingAcceleratedMinutes: 0,
              speed: spd,
              timeGoalMinutes: goalMin,
              classesPerBlock: 1,
              dateStr: 'Concluído', 
              dateObj: new Date(0) 
            });
          }
        });

        const today = get().getTodayDate();
        const todayDateObj = new Date(today.getFullYear(), today.getMonth(), today.getDate());

        const endDaysOffset = {};
        let dayOffset = 0;
        let allDone = false;
        const maxSimulationDays = 1500;
        let consecutiveNoProgressDays = 0; 

        const hasAnySchedule =
          (Array.isArray(cycle) && cycle.some(d => Array.isArray(d) && d.length > 0)) ||
          (Array.isArray(futureScheduleRules) && futureScheduleRules.length > 0) ||
          (calendarOverrides && Object.keys(calendarOverrides).length > 0);

        if (hasAnySchedule) {
          while (!allDone && dayOffset < maxSimulationDays) {
            const targetSimDate = new Date(todayDateObj);
            targetSimDate.setDate(targetSimDate.getDate() + dayOffset);
            const rawSimDateKey = `${targetSimDate.getFullYear()}-${String(targetSimDate.getMonth() + 1).padStart(2, '0')}-${String(targetSimDate.getDate()).padStart(2, '0')}`;
            const hasExplicitTodayOverride = Boolean(calendarOverrides && Array.isArray(calendarOverrides[rawSimDateKey]));
            const simCarryoverOffset = (dayOffset === 0 && !hasExplicitTodayOverride && cycleScheduleType === 'weekly') ? (get().cycleCarryoverOffset || 0) : 0;
            const effectiveSimDate = simCarryoverOffset > 0
              ? new Date(targetSimDate.getFullYear(), targetSimDate.getMonth(), targetSimDate.getDate() - simCarryoverOffset)
              : targetSimDate;
            const simDateKey = simCarryoverOffset > 0
              ? `${effectiveSimDate.getFullYear()}-${String(effectiveSimDate.getMonth() + 1).padStart(2, '0')}-${String(effectiveSimDate.getDate()).padStart(2, '0')}`
              : rawSimDateKey;

            let daySubjects = [];
            let daySlotCounts = [];
            if (hasExplicitTodayOverride) {
              daySubjects = [...calendarOverrides[rawSimDateKey]];
              daySlotCounts = Array.isArray(calendarOverrideCounts?.[rawSimDateKey]) ? [...calendarOverrideCounts[rawSimDateKey]] : [];
            } else if (calendarOverrides && Array.isArray(calendarOverrides[simDateKey])) {
              daySubjects = [...calendarOverrides[simDateKey]];
              daySlotCounts = Array.isArray(calendarOverrideCounts?.[simDateKey]) ? [...calendarOverrideCounts[simDateKey]] : [];
            } else {
              const cycleIndex = get().getCycleIndexForDate(targetSimDate, todayDateObj);
              const targetDayOfWeek = effectiveSimDate.getDay();
              const matchingRules = (futureScheduleRules || [])
                .filter(r => {
                  if (!r || r.v !== 2 || !r.fromDate || r.fromDate > simDateKey) return false;
                  if (cycleScheduleType === 'weekly' && r.dayOfWeek !== undefined) {
                    return r.dayOfWeek === targetDayOfWeek;
                  }
                  return r.dayOfWeek === targetDayOfWeek || r.cycleIndex === cycleIndex;
                })
                .sort((a, b) => b.fromDate.localeCompare(a.fromDate));

              if (matchingRules.length > 0 && Array.isArray(matchingRules[0].daySlots)) {
                daySubjects = [...matchingRules[0].daySlots];
                daySlotCounts = Array.isArray(matchingRules[0].slotCounts) ? [...matchingRules[0].slotCounts] : [];
              } else {
                daySubjects = [...(cycle[cycleIndex] || [])];
                daySlotCounts = Array.isArray(cycleSlotCounts?.[cycleIndex]) ? [...cycleSlotCounts[cycleIndex]] : [];
              }
            }
            
            let progressMadeToday = false;
            daySubjects.forEach((subId, slotIdx) => {
              if (dayOffset === 0 && completedToday.includes(slotIdx)) return; 
              
              let effectiveSubId = subId;
              let q = remainingLessonsQueue[effectiveSubId];
              let wasTransitioned = false;

              // Se a matéria original esgotou suas aulas, verificar a regra de transição explícita (suporta cadeia de substituições)
              const visited = new Set([effectiveSubId]);
              while (!q || q.length === 0) {
                const currentSub = subjects[effectiveSubId];
                const action = currentSub?.onCompleteAction || 'keep_fixed';

                if (action === 'replace' && currentSub?.replacementSubjectId && subjects[currentSub.replacementSubjectId] && !visited.has(currentSub.replacementSubjectId)) {
                  const repId = currentSub.replacementSubjectId;
                  visited.add(repId);
                  effectiveSubId = repId;
                  q = remainingLessonsQueue[repId];
                  wasTransitioned = true;
                } else if (action === 'double_remaining') {
                  const fallbackId = daySubjects.find(sId => !visited.has(sId) && remainingLessonsQueue[sId]?.length > 0);
                  
                  if (fallbackId) {
                    visited.add(fallbackId);
                    effectiveSubId = fallbackId;
                    q = remainingLessonsQueue[fallbackId];
                    wasTransitioned = true;
                  } else {
                    break;
                  }
                } else {
                  break;
                }
              }

              if (q && q.length > 0) {
                const sub = subjects[effectiveSubId];
                const spd = Math.max(0.5, Number(sub?.speed) || 1);
                const customSlotLessons = !wasTransitioned ? Math.floor(Number(daySlotCounts?.[slotIdx]) || 0) : 0;
                const lessonsN = customSlotLessons > 0 ? customSlotLessons : Math.floor(Number(sub?.lessonsPerBlock) || 0);
                const goalMin = customSlotLessons > 0 ? 0 : (Number(sub?.timeGoalMinutes || subjectTimeGoal?.[effectiveSubId]) || 0);
                
                const suggestion = calculateLessonsForGoal(q, 0, spd, goalMin, q.length, lessonsN);
                const slotCount = Math.min(q.length, Math.max(1, suggestion.count || 1));
                q.splice(0, slotCount);
                progressMadeToday = true;

                if (q.length === 0 && endDaysOffset[effectiveSubId] === undefined) {
                  endDaysOffset[effectiveSubId] = dayOffset;
                }
              }
            });

            if (progressMadeToday) {
              consecutiveNoProgressDays = 0;
            } else {
              consecutiveNoProgressDays++;
            }

            const anyRemainingInQueues = Object.keys(remainingLessonsQueue).some(subId => remainingLessonsQueue[subId].length > 0);
            if (!anyRemainingInQueues || consecutiveNoProgressDays >= 60) {
              allDone = true;
            } else {
              dayOffset++;
            }
          }
        }

        Object.values(subjects).forEach(sub => {
          if (remainingClasses[sub.id] > 0) {
            const daysToFinish = endDaysOffset[sub.id] !== undefined ? endDaysOffset[sub.id] : 999;
            const completionDate = new Date(todayDateObj);
            completionDate.setDate(completionDate.getDate() + daysToFinish);

            const mesesNomesShort = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
            const dia = String(completionDate.getDate()).padStart(2, '0');
            const ano = completionDate.getFullYear();

            if (!estimates.some(e => e.id === sub.id)) {
               estimates.push({
                 ...sub,
                 speed: Number(sub.speed) || 1,
                 timeGoalMinutes: Number(sub.timeGoalMinutes || subjectTimeGoal?.[sub.id]) || 0,
                 classesPerBlock: classesPerBlockDict[sub.id] || 1,
                 remaining: remainingClasses[sub.id],
                 remainingMinutes: remainingMinutesDict[sub.id],
                 remainingAcceleratedMinutes: remainingAccelMinutesDict[sub.id],
                 dateStr: `${dia}/${mesesNomesShort[completionDate.getMonth()]}/${ano}`,
                 dateObj: completionDate,
                 isScheduledInCycle: endDaysOffset[sub.id] !== undefined
               });
            }
          }
        });

        return estimates.sort((a, b) => {
          if (a.remaining === 0 && b.remaining === 0) return 0;
          if (a.remaining === 0) return -1;
          if (b.remaining === 0) return 1;
          return a.dateObj - b.dateObj;
        });
      },

      getEstimatedCompletionDate: () => {
        const { getSubjectEstimates, targetExamDate } = get();
        const subjectEstimates = getSubjectEstimates();
        const unfinished = subjectEstimates.filter(e => e.remaining > 0);
        if (unfinished.length === 0) return { short: "Concluído", full: "Edital Concluído", isLate: false };

        const scheduledUnfinished = unfinished.filter(e => e.isScheduledInCycle !== false);
        const targetList = scheduledUnfinished.length > 0 ? scheduledUnfinished : unfinished;
        const lastSubject = targetList[targetList.length - 1];
        const completionDate = lastSubject.dateObj;
        const parsedExam = new Date(`${targetExamDate || '2026-08-15'}T00:00:00`);
        const examDateObj = isNaN(parsedExam.getTime()) ? new Date('2026-08-15T00:00:00') : parsedExam;
        
        const isLate = completionDate > examDateObj;
        const daysDiff = Math.round((completionDate - examDateObj) / (1000 * 60 * 60 * 24));

        const mesesNomesFull = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
        const mesesNomesShort = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

        return {
          short: `${String(completionDate.getDate()).padStart(2, '0')}/${mesesNomesShort[completionDate.getMonth()]}/${completionDate.getFullYear()}`,
          full: `${String(completionDate.getDate()).padStart(2, '0')} de ${mesesNomesFull[completionDate.getMonth()]} de ${completionDate.getFullYear()}`,
          isLate: isLate,
          daysDiff: daysDiff,
          examDateFormatted: `${String(examDateObj.getDate()).padStart(2, '0')}/${mesesNomesShort[examDateObj.getMonth()]}/${examDateObj.getFullYear()}`
        };
      },

      getStartOfWeek: (dateInput) => {
        const date = dateInput ? new Date(dateInput) : new Date();
        const day = date.getDay();
        const diff = date.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(date.setDate(diff));
        monday.setHours(0, 0, 0, 0);
        return monday;
      },

      checkAndResetWeekly: () => {
        const { weeklySprint, getStartOfWeek, getLocalDateStr } = get();
        const now = new Date();
        const currentMonday = getStartOfWeek(now);
        const currentWeekStartStr = getLocalDateStr(currentMonday);
        const sprintWeekStartStr = weeklySprint?.weekStart
          ? getLocalDateStr(getStartOfWeek(new Date(weeklySprint.weekStart)))
          : null;

        if (!sprintWeekStartStr || currentWeekStartStr !== sprintWeekStartStr) {
          set(state => ({
            weeklySprint: {
              ...state.weeklySprint,
              currentMinutes: 0,
              weekStart: currentMonday.toISOString()
            },
            weeklyMissions: state.weeklyMissions.map(m => ({
              ...m,
              current: 0,
              completed: false,
              claimed: false
            }))
          }));
          return true;
        }
        return false;
      },
      setSubjectGoal: (subjectId, minutes) => set(state => ({
        subjectGoals: {
          ...state.subjectGoals,
          [subjectId]: minutes
        }
      })),

      setSubjectTimeGoal: (subjectId, minutes) => set(state => ({
        subjectTimeGoal: {
          ...state.subjectTimeGoal,
          [subjectId]: minutes
        },
        subjects: state.subjects[subjectId] ? {
          ...state.subjects,
          [subjectId]: {
            ...state.subjects[subjectId],
            timeGoalMinutes: minutes,
            // Meta de tempo e quantidade fixa de aulas são mutuamente exclusivas
            lessonsPerBlock: minutes > 0 ? 0 : (state.subjects[subjectId].lessonsPerBlock || 0)
          }
        } : state.subjects
      })),

      // Define uma quantidade fixa de aulas por bloco (0 = desativado). Desliga a meta de tempo quando > 0.
      setSubjectLessonsPerBlock: (subjectId, lessons) => set(state => {
        const n = Math.min(50, Math.max(0, Math.floor(Number(lessons) || 0)));
        if (!state.subjects[subjectId]) return state;
        return {
          subjectTimeGoal: n > 0
            ? { ...state.subjectTimeGoal, [subjectId]: 0 }
            : state.subjectTimeGoal,
          subjects: {
            ...state.subjects,
            [subjectId]: {
              ...state.subjects[subjectId],
              lessonsPerBlock: n,
              timeGoalMinutes: n > 0 ? 0 : (state.subjects[subjectId].timeGoalMinutes || 0)
            }
          }
        };
      }),

      setPushSettings: (pushSettings) => set({ pushSettings }),

      triggerNotification: async (title, options) => {
        const { pushSettings } = get();
        if (!pushSettings.enabled) return;
        if (typeof Notification === 'undefined') return;
        if (Notification.permission === 'granted') {
          try {
            const registration = await navigator.serviceWorker.ready;
            if (registration && registration.showNotification) {
              registration.showNotification(title, options);
            } else {
              new Notification(title, options);
            }
          } catch {
            new Notification(title, options);
          }
        }
      },

      saveTopicNotes: (subjectId, topicId, notes) => {
        set(state => {
          const newSubjects = { ...state.subjects };
          if (newSubjects[subjectId]) {
            const subject = { ...newSubjects[subjectId] };
            const topics = (subject.topics || []).map(t => 
              t.id === topicId ? { ...t, notes } : t
            );
            subject.topics = topics;
            newSubjects[subjectId] = subject;
          }
          return { subjects: newSubjects };
        });
        toast.success("Anotação salva com sucesso!");
      }
});
