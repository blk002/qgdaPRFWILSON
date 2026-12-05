import { decodeHtmlEntities, hasHtmlEntities, getSafeImageUrl } from '../../lib/htmlEntities';
import { isMissionNewerThan } from '../../lib/lessonMastery';
import {
  saveLocalRestorePoint,
  listLocalRestorePoints,
  removeLocalRestorePoint,
  extractPersistedData,
} from '../../lib/backupManager';
import { mergeFsrsReviewsPerCard, mergeProgressiveReviewsPerCard } from '../../lib/reviewSyncMerge';
import { normalizePortuguesCaveiraBinding, sanitizeCaveiraCourseIndexMapForPortugues } from '../../lib/caveiraLessonLinks';
import { DEFAULT_FSRS_CALIBRATION } from '../../lib/fsrsCalibration';
import { DEFAULT_THEME_ID } from '../../lib/themes';
import { sanitizeDifficultyIds } from '../../lib/caveiraDifficulty';
import { getCleanInitialState, PERSISTED_KEYS, THEME_DEFINITIONS, THEME_LIST } from '../storeConfig';
import {
  loadCaveiraQuestionsFromIdb,
  persistLocalCaveiraQuestions,
  clearLocalCaveiraQuestions,
} from '../../lib/localWebDb';

export const storeRuntime = {
  _keyTimestamps: {},
  _debounceTimer: null,
  _localDebounceTimer: null,
  _retryTimer: null,
  _hasPendingCloudTimer: false,
  _savePending: false,
  _savePendingAllowEmpty: false,
  _lastKnownCloudWasMeaningful: false,
  _lastDeltaCheckAt: 0,
  _realtimeChannel: null,
  _realtimeUserId: null,
  _realtimeDebounce: null,
  _suppressSubscribeStamp: false,
  _retryCount: 0,
  _unsyncedToastShown: false,
  _lastMissionSyncFromExtSig: '',
  _pendingSaves: 0,
  _lastSyncedNormalizedSnapshot: null,
  getState: null,
};

export {
  loadCaveiraQuestionsFromIdb,
  persistLocalCaveiraQuestions,
  clearLocalCaveiraQuestions,
  listLocalRestorePoints,
  removeLocalRestorePoint,
  extractPersistedData,
};

const CAVEIRA_OWNER_KEY = 'prf_caveira_owner_id';

const parseIsoMs = (ts) => {
  const n = Date.parse(String(ts || ''));
  return Number.isFinite(n) ? n : 0;
};

const toSortableIsoDate = (raw) => {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

const matchesCaveiraReview = (r, targetId) =>
  Boolean(
    r &&
      targetId &&
      (r.caveiraQuestionId === targetId ||
        r.id === `rev_caveira_${targetId}` ||
        String(r.topicName || '').startsWith(`[Caveira ${targetId}]`))
  );

const mergeAttempts = (prev = null, incoming = {}) => {
  const list = [];
  const pushUnique = (entry) => {
    if (!entry || typeof entry !== 'object') return;
    const ts = entry.timestamp || new Date().toISOString();
    const tsMs = new Date(ts).getTime() || 0;
    const hit = Boolean(entry.hit);
    const userChoice = String(entry.userChoice || '');
    const durationSeconds = Number(entry.durationSeconds) || 0;
    const dup = list.some(existing => {
      const exMs = new Date(existing.timestamp || 0).getTime() || 0;
      return Math.abs(exMs - tsMs) <= 5000 && Boolean(existing.hit) === hit && String(existing.userChoice || '') === userChoice;
    });
    if (!dup) {
      list.push({ timestamp: ts, hit, userChoice, durationSeconds });
    }
  };

  if (prev && typeof prev === 'object') {
    if (Array.isArray(prev.attempts) && prev.attempts.length > 0) {
      prev.attempts.forEach(pushUnique);
    } else if (prev.timestamp || prev.updatedAt || prev.userChoice) {
      pushUnique({
        timestamp: prev.timestamp || prev.updatedAt,
        hit: prev.hit,
        userChoice: prev.userChoice,
        durationSeconds: prev.durationSeconds
      });
    }
  }

  if (Array.isArray(incoming.attempts) && incoming.attempts.length > 0) {
    incoming.attempts.forEach(pushUnique);
  } else if (
    incoming.userChoice !== undefined && String(incoming.userChoice || '').trim() !== '' ||
    (incoming.hit !== undefined && incoming.timestamp)
  ) {
    const incomingTs = incoming.timestamp || incoming.updatedAt || new Date().toISOString();
    const incomingMs = new Date(incomingTs).getTime() || 0;
    const latest = list.length > 0 ? list[list.length - 1] : null;
    const latestMs = latest ? (new Date(latest.timestamp || 0).getTime() || 0) : 0;
    const changedResult = latest && (Boolean(latest.hit) !== Boolean(incoming.hit) || String(latest.userChoice || '') !== String(incoming.userChoice || ''));
    if (!latest || Math.abs(incomingMs - latestMs) > 5000 || (changedResult && incomingMs >= latestMs)) {
      pushUnique({
        timestamp: incomingTs,
        hit: incoming.hit,
        userChoice: incoming.userChoice,
        durationSeconds: incoming.durationSeconds
      });
    }
  }

  return list.sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
};

const pickRicherText = (prevText, incText) => {
  const p = decodeHtmlEntities(String(prevText || ''));
  const i = decodeHtmlEntities(String(incText || ''));
  if (!i) return p;
  if (!p) return i;
  if (hasHtmlEntities(p) && !hasHtmlEntities(i)) return i;
  if (!hasHtmlEntities(p) && hasHtmlEntities(i)) return p;
  return p.length > i.length + 25 ? p : i;
};

const pickRicherHtml = (prevHtml, incHtml) => {
  if (incHtml === null) return '';
  const p = typeof prevHtml === 'string' ? prevHtml.trim() : '';
  const i = typeof incHtml === 'string' ? incHtml.trim() : '';
  if (!i) return p;
  if (!p) return i;
  return p.length > i.length + 25 ? p : i;
};

const mergeAlternativesWithHtml = (prevAlts, incAlts) => {
  const pArr = Array.isArray(prevAlts) ? prevAlts : [];
  const iArr = Array.isArray(incAlts) ? incAlts : [];
  const base = iArr.length > 0 && iArr.length >= pArr.length ? iArr : pArr;
  if (base.length === 0) return incAlts;
  const other = base === iArr ? pArr : iArr;
  return base.map((a) => {
    if (!a) return a;
    const letter = String(a.letter || a.answer || '').trim().toUpperCase();
    const match = other.find((o) => String(o?.letter || o?.answer || '').trim().toUpperCase() === letter);
    const html = a.html || match?.html || '';
    return {
      ...a,
      text: decodeHtmlEntities(a.text || ''),
      ...(html ? { html } : {}),
    };
  });
};

const mergeImageUrlArrays = (a, b, max = 8) => {
  const out = [];
  const seen = new Set();
  [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach((u) => {
    const safe = getSafeImageUrl(u, 500000);
    if (!safe || seen.has(safe) || out.length >= max) return;
    seen.add(safe);
    out.push(safe);
  });
  return out;
};

const resolveQuestionAnsweredDateStr = (question, fallbackTs, getLocalDateStr, todayStr) => {
  const attempts = Array.isArray(question?.attempts) ? question.attempts : [];
  const latestAttemptTs = attempts.length > 0 ? attempts[attempts.length - 1]?.timestamp : null;
  const rawTs = latestAttemptTs || question?.timestamp || fallbackTs || null;
  if (rawTs) {
    const d = new Date(rawTs);
    if (!Number.isNaN(d.getTime())) {
      return getLocalDateStr(d);
    }
  }
  if (typeof question?.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(question.data)) {
    return question.data;
  }
  return todayStr;
};

const enrichCaveiraQuestionPayload = (prev = null, incoming = {}) => {
  const merged = prev ? { ...prev, ...incoming } : { ...incoming };
  const attempts = mergeAttempts(prev, incoming);
  const content = decodeHtmlEntities(merged.content || '');
  const contentHtml = pickRicherHtml(prev?.contentHtml, incoming.contentHtml);
  const supportingContent = pickRicherText(prev?.supportingContent, incoming.supportingContent);
  const supportingHtml = pickRicherHtml(prev?.supportingHtml, incoming.supportingHtml);
  const teacherComment = pickRicherText(prev?.teacherComment, incoming.teacherComment);
  const teacherCommentHtml = pickRicherHtml(prev?.teacherCommentHtml, incoming.teacherCommentHtml);
  const teacherCommentImages = mergeImageUrlArrays(prev?.teacherCommentImages, incoming.teacherCommentImages);
  const supportingImages = mergeImageUrlArrays(prev?.supportingImages, incoming.supportingImages);
  const contentImages = mergeImageUrlArrays(prev?.contentImages, incoming.contentImages);
  const alternatives = mergeAlternativesWithHtml(prev?.alternatives, incoming.alternatives);
  const communityCorrectPct = incoming.communityCorrectPct !== undefined && incoming.communityCorrectPct !== null
    ? Number(incoming.communityCorrectPct)
    : (prev?.communityCorrectPct !== undefined && prev?.communityCorrectPct !== null ? Number(prev.communityCorrectPct) : null);
  const communityErrorPct = incoming.communityErrorPct !== undefined && incoming.communityErrorPct !== null
    ? Number(incoming.communityErrorPct)
    : (communityCorrectPct !== null ? Math.max(0, Math.min(100, Math.round(100 - communityCorrectPct))) : (prev?.communityErrorPct ?? null));
  const hitVal = Boolean(merged.hit);
  return {
    ...merged,
    ...(content ? { content } : {}),
    ...(contentHtml ? { contentHtml } : { contentHtml: '' }),
    ...(supportingContent ? { supportingContent } : {}),
    ...(supportingHtml ? { supportingHtml } : { supportingHtml: '' }),
    ...(teacherComment ? { teacherComment } : {}),
    ...(teacherCommentHtml ? { teacherCommentHtml } : { teacherCommentHtml: '' }),
    ...(teacherCommentImages.length > 0 ? { teacherCommentImages } : {}),
    ...(alternatives !== undefined ? { alternatives } : {}),
    ...(supportingImages.length > 0 ? { supportingImages } : {}),
    ...(contentImages.length > 0 ? { contentImages } : {}),
    attempts,
    ...(communityCorrectPct !== null && Number.isFinite(communityCorrectPct) ? { communityCorrectPct } : {}),
    ...(communityErrorPct !== null && Number.isFinite(communityErrorPct) ? { communityErrorPct } : {}),
    isPegadinha: communityErrorPct !== null && Number.isFinite(communityErrorPct) ? communityErrorPct >= 65 : Boolean(merged.isPegadinha),
    isAvoidableError: !hitVal && communityCorrectPct !== null && Number.isFinite(communityCorrectPct) ? communityCorrectPct >= 65 : false,
    commentSource: incoming.commentSource || prev?.commentSource || (merged.teacherComment ? 'professor' : ''),
    ...(incoming.courseVideoUrl || prev?.courseVideoUrl ? { courseVideoUrl: incoming.courseVideoUrl || prev?.courseVideoUrl } : {}),
    ...(incoming.courseTimestampSec !== undefined || prev?.courseTimestampSec !== undefined
      ? { courseTimestampSec: incoming.courseTimestampSec ?? prev?.courseTimestampSec }
      : {})
  };
};

const getInitialLocalCaveiraQuestions = () => {
  try {
    if (localStorage.getItem('prf_caveira_schema') !== 'v3_strict_clean') {
      localStorage.removeItem('prf_caveira_questions');
      localStorage.removeItem(CAVEIRA_OWNER_KEY);
      localStorage.setItem('prf_caveira_schema', 'v3_strict_clean');
      return [];
    }
    const saved = localStorage.getItem('prf_caveira_questions');
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
};

// Data local (YYYY-MM-DD) usada para detectar a virada de dia.
const localTodayStr = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60 * 1000).toISOString().split('T')[0];
};

const LOCAL_STATE_STORAGE_KEY = 'prf_qg_local_state';

// Normaliza dados vindos da nuvem, snapshot local ou backup local garantindo padrões seguros para campos novos/ausentes
const normalizeHydratedState = (raw, currentCaveira = []) => {
  const defaults = getCleanInitialState();
  const { isSyncing: _s, lastSyncedAt: _l, _keyTimestamps: _kt, ...cleanData } = raw || {};
  delete cleanData.calendarDate;
  delete cleanData.reviewCalendarDate;

  if (cleanData.completedTodayDate === undefined) cleanData.completedTodayDate = null;
  if (!Array.isArray(cleanData.completedToday)) cleanData.completedToday = [];
  if (!cleanData.slotProgressToday || typeof cleanData.slotProgressToday !== 'object' || Array.isArray(cleanData.slotProgressToday)) {
    cleanData.slotProgressToday = {};
  }
  if (!cleanData.studyHistory) cleanData.studyHistory = {};
  if (!cleanData.unlockedAvatars || cleanData.unlockedAvatars.length === 0) {
    cleanData.unlockedAvatars = [...defaults.unlockedAvatars];
  }
  if (!cleanData.dailyMissions) cleanData.dailyMissions = [];
  if (!cleanData.lastDailyResetDate) cleanData.lastDailyResetDate = null;
  cleanData.userStats = {
    ...defaults.userStats,
    ...(cleanData.userStats && typeof cleanData.userStats === 'object' ? cleanData.userStats : {}),
    medals: Array.isArray(cleanData.userStats?.medals) ? cleanData.userStats.medals : [],
  };
  if (!cleanData.userStats.avatar) {
    cleanData.userStats.avatar = '/assets/gamification/avatar_male.png';
  }
  if (cleanData.userStats.totalPurchases === undefined) {
    cleanData.userStats.totalPurchases = 0;
  }
  cleanData.streakData = {
    ...defaults.streakData,
    ...(cleanData.streakData && typeof cleanData.streakData === 'object' ? cleanData.streakData : {}),
  };
  cleanData.reviewStats = {
    ...defaults.reviewStats,
    ...(cleanData.reviewStats && typeof cleanData.reviewStats === 'object' ? cleanData.reviewStats : {}),
    luckyHits: Number(cleanData.reviewStats?.luckyHits) || 0,
  };
  cleanData.fsrsCalibration = {
    ...DEFAULT_FSRS_CALIBRATION,
    ...(cleanData.fsrsCalibration && typeof cleanData.fsrsCalibration === 'object' ? cleanData.fsrsCalibration : {}),
    subjectStats: {
      ...DEFAULT_FSRS_CALIBRATION.subjectStats,
      ...(cleanData.fsrsCalibration?.subjectStats && typeof cleanData.fsrsCalibration.subjectStats === 'object'
        ? cleanData.fsrsCalibration.subjectStats
        : {}),
    },
  };
  if (!cleanData.activeBoosts) {
    cleanData.activeBoosts = { xpBoostActions: 0, streakShieldActive: false };
  }
  if (!cleanData.dailyReviewStats) cleanData.dailyReviewStats = {};
  if (cleanData.syntaxLevel === undefined) cleanData.syntaxLevel = 0;
  if (cleanData.enableSounds === undefined) cleanData.enableSounds = true;
  if (cleanData.streakData && cleanData.streakData.hasHadBreak === undefined) {
    cleanData.streakData.hasHadBreak = false;
  }
  if (!cleanData.activeTheme || !THEME_DEFINITIONS[cleanData.activeTheme]) {
    cleanData.activeTheme = DEFAULT_THEME_ID;
  }
  cleanData.unlockedThemes = THEME_LIST.map((t) => t.id);
  if (cleanData.dailyGoalMinutes === undefined) cleanData.dailyGoalMinutes = 240;
  if (!cleanData.subjectGoals) cleanData.subjectGoals = {};
  if (!cleanData.subjectTimeGoal) cleanData.subjectTimeGoal = {};
  if (!cleanData.pushSettings) {
    cleanData.pushSettings = { enabled: false, streakWarning: true, reviewsPending: true };
  }
  if (!cleanData.petData) cleanData.petData = defaults.petData;
  if ((cleanData.cycleScheduleType || 'weekly') === 'weekly') {
    cleanData.cycle = Array.from({ length: 7 }, (_, i) => Array.isArray(cleanData.cycle?.[i]) ? cleanData.cycle[i] : []);
    cleanData.cycleSlotCounts = Array.from({ length: 7 }, (_, i) => Array.isArray(cleanData.cycleSlotCounts?.[i]) ? cleanData.cycleSlotCounts[i] : []);
    const isCycleCompletelyEmpty = cleanData.cycle.every(d => !Array.isArray(d) || d.length === 0);
    if (isCycleCompletelyEmpty && Array.isArray(cleanData.futureScheduleRules) && cleanData.futureScheduleRules.length > 0) {
      const nowD = new Date();
      const todayLocalNow = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
      const sortedAsc = [...cleanData.futureScheduleRules]
        .filter(r => r && r.v === 2 && (!r.fromDate || r.fromDate <= todayLocalNow) && Array.isArray(r.daySlots) && r.daySlots.length > 0)
        .sort((a, b) => String(a.fromDate || '').localeCompare(String(b.fromDate || '')));
      sortedAsc.forEach(r => {
        const idx = (cleanData.cycleWeekStart === 'monday' && r.dayOfWeek !== undefined)
          ? (r.dayOfWeek + 6) % 7
          : (r.cycleIndex ?? r.dayOfWeek);
        if (idx !== undefined && idx >= 0 && idx < 7 && (!cleanData.cycle[idx] || cleanData.cycle[idx].length === 0)) {
          cleanData.cycle[idx] = [...r.daySlots];
          if (Array.isArray(r.slotCounts)) {
            cleanData.cycleSlotCounts[idx] = [...r.slotCounts];
          }
        }
      });
    }
  }
  if (!cleanData.calendarOverrideCounts) cleanData.calendarOverrideCounts = {};
  if (!cleanData.lifeRoutine || typeof cleanData.lifeRoutine !== 'object') {
    cleanData.lifeRoutine = defaults.lifeRoutine;
  } else {
    const rawDays = cleanData.lifeRoutine.days || {};
    cleanData.lifeRoutine = {
      ...defaults.lifeRoutine,
      ...cleanData.lifeRoutine,
      days: {
        seg: Array.isArray(rawDays.seg) ? rawDays.seg : [],
        ter: Array.isArray(rawDays.ter) ? rawDays.ter : [],
        qua: Array.isArray(rawDays.qua) ? rawDays.qua : [],
        qui: Array.isArray(rawDays.qui) ? rawDays.qui : [],
        sex: Array.isArray(rawDays.sex) ? rawDays.sex : [],
        sab: Array.isArray(rawDays.sab) ? rawDays.sab : [],
        dom: Array.isArray(rawDays.dom) ? rawDays.dom : [],
      },
    };
  }
  if (!cleanData.discursivaData || typeof cleanData.discursivaData !== 'object') {
    cleanData.discursivaData = defaults.discursivaData;
  } else {
    cleanData.discursivaData = {
      favorites: Array.isArray(cleanData.discursivaData.favorites) ? cleanData.discursivaData.favorites : [],
      mastered: Array.isArray(cleanData.discursivaData.mastered) ? cleanData.discursivaData.mastered : [],
      customRepertorios: Array.isArray(cleanData.discursivaData.customRepertorios) ? cleanData.discursivaData.customRepertorios : []
    };
  }

  // Normaliza vínculo de Português para Português do Zero (curso 197 raiz) e recupera módulos do curso 12
  if (cleanData.subjects && typeof cleanData.subjects === 'object') {
    cleanData.subjects = normalizePortuguesCaveiraBinding(cleanData.subjects, cleanData.caveiraCourseIndexMap || {});
  }
  if (cleanData.caveiraCourseIndexMap && typeof cleanData.caveiraCourseIndexMap === 'object') {
    cleanData.caveiraCourseIndexMap = sanitizeCaveiraCourseIndexMapForPortugues(cleanData.caveiraCourseIndexMap);
  }

  // Mescla caveiraQuestions preservando dados da nuvem e locais
  const incomingCaveira = Array.isArray(cleanData.caveiraQuestions) ? cleanData.caveiraQuestions : [];
  const mergedMap = new Map();
  (currentCaveira || []).forEach(q => { if (q && q.id) mergedMap.set(q.id, q); });
  incomingCaveira.forEach(q => {
    if (!q || !q.id) return;
    const prev = mergedMap.get(q.id);
    const fsrsDismissed = Boolean((prev?.fsrsDismissed && !q?.fsrsRequested) || q?.fsrsDismissed);
    mergedMap.set(q.id, {
      ...(prev || {}),
      ...q,
      supportingImages: mergeImageUrlArrays(prev?.supportingImages, q?.supportingImages),
      contentImages: mergeImageUrlArrays(prev?.contentImages, q?.contentImages),
      teacherCommentImages: mergeImageUrlArrays(prev?.teacherCommentImages, q?.teacherCommentImages),
      fsrsDismissed,
    });
  });
  cleanData.caveiraQuestions = Array.from(mergedMap.values());

  return cleanData;
};

const readLocalSnapshot = () => {
  try {
    const raw = localStorage.getItem(LOCAL_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.data) return null;
    return parsed;
  } catch {
    return null;
  }
};

const writeLocalSnapshot = (state, { dirty = true, savedAt = new Date().toISOString(), keyTimestamps = null } = {}) => {
  try {
    const prevSnap = readLocalSnapshot();
    const data = {};
    PERSISTED_KEYS.forEach(key => {
      if (key === 'caveiraQuestions') return; // caveiraQuestions já possui chave própria
      if (state[key] !== undefined) data[key] = state[key];
    });
    const payload = {
      savedAt,
      dirty,
      userId: state.user?.id || prevSnap?.userId || null,
      keyTimestamps: keyTimestamps || prevSnap?.keyTimestamps || {},
      data
    };
    localStorage.setItem(LOCAL_STATE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (err) {
    // Trata QuotaExceededError ou falhas de escrita sem quebrar a aplicação
    console.warn('⚠️ [Snapshot Local] Falha ao gravar estado local:', err?.name || err?.message);
    return false;
  }
};

const appendLocalBackup = (data, reason = 'auto', userId = null, label = '') => {
  return saveLocalRestorePoint(data, {
    reason,
    label,
    userId: userId || storeRuntime.getState?.()?.user?.id || null,
  });
};

const hasMeaningfulUserData = (data) => {
  if (!data || typeof data !== 'object') return false;
  const hasSubjects = data.subjects && Object.keys(data.subjects).length > 0;
  const hasReviews = Array.isArray(data.reviews) && data.reviews.length > 0;
  const hasCycle = Array.isArray(data.cycle) && data.cycle.some(d => Array.isArray(d) && d.length > 0);
  const hasHistory = data.studyHistory && Object.keys(data.studyHistory).length > 0;
  const hasXp = (data.userStats?.xp || 0) > 0 || (data.userStats?.totalStudyMinutes || 0) > 0;
  return Boolean(hasSubjects || hasReviews || hasCycle || hasHistory || hasXp);
};

// Faz merge chave a chave entre nuvem e estado local sem descartar alterações locais genuínas
const mergeCloudAndLocalData = (remoteRaw, localState, localKeyTimestamps = {}, remoteUpdatedAt = null, lastSyncedAt = null) => {
  const merged = { ...(remoteRaw || {}) };
  const remoteKeyTs = (remoteRaw && typeof remoteRaw._keyTimestamps === 'object') ? remoteRaw._keyTimestamps : {};

  // Reutiliza a lógica de merge por ID para caveiraQuestions antes dos cartões FSRS
  const mergedCaveira = new Map();
  (remoteRaw?.caveiraQuestions || []).forEach(q => { if (q && q.id) mergedCaveira.set(q.id, q); });
  (localState?.caveiraQuestions || []).forEach(q => {
    if (!q || !q.id) return;
    const prev = mergedCaveira.get(q.id);
    const fsrsDismissed = Boolean((prev?.fsrsDismissed && !q?.fsrsRequested) || q?.fsrsDismissed);
    mergedCaveira.set(q.id, {
      ...(prev || {}),
      ...q,
      supportingImages: mergeImageUrlArrays(prev?.supportingImages, q?.supportingImages),
      contentImages: mergeImageUrlArrays(prev?.contentImages, q?.contentImages),
      teacherCommentImages: mergeImageUrlArrays(prev?.teacherCommentImages, q?.teacherCommentImages),
      fsrsDismissed,
    });
  });
  const mergedCaveiraList = Array.from(mergedCaveira.values());
  const dismissedQuestionIds = mergedCaveiraList
    .filter(q => q && q.fsrsDismissed)
    .map(q => q.id);

  const mergedTimestamps = { ...remoteKeyTs };
  PERSISTED_KEYS.forEach(key => {
    if (key === 'caveiraQuestions') return;
    const localVal = localState[key];
    const remoteVal = remoteRaw?.[key];
    if (localVal === undefined) return;
    if (remoteVal === undefined) {
      merged[key] = localVal;
      if (localKeyTimestamps?.[key]) mergedTimestamps[key] = localKeyTimestamps[key];
      return;
    }

    const lTs = localKeyTimestamps?.[key] ? new Date(localKeyTimestamps[key]).getTime() : 0;
    const rTs = remoteKeyTs?.[key]
      ? new Date(remoteKeyTs[key]).getTime()
      : (remoteUpdatedAt ? new Date(remoteUpdatedAt).getTime() : 0);

    if (key === 'reviews') {
      merged[key] = mergeFsrsReviewsPerCard(remoteVal, localVal, {
        dismissedQuestionIds,
        todayStr: localTodayStr(),
      });
      const maxTs = Math.max(lTs, rTs);
      if (maxTs > 0) mergedTimestamps[key] = new Date(maxTs).toISOString();
      return;
    }

    if (key === 'progressiveReviews') {
      merged[key] = mergeProgressiveReviewsPerCard(remoteVal, localVal);
      const maxTs = Math.max(lTs, rTs);
      if (maxTs > 0) mergedTimestamps[key] = new Date(maxTs).toISOString();
      return;
    }

    if (key === 'tafAppData') {
      if (remoteVal && typeof remoteVal === 'object' && !(lTs > rTs && localKeyTimestamps?.tafAppData)) {
        merged[key] = remoteVal;
      } else {
        merged[key] = localVal;
      }
      return;
    }

    if (key === 'tafTrainingStatus') {
      const rDate = remoteVal?.lastDoneDate || null;
      const lDate = localVal?.lastDoneDate || null;
      const maxDate = [rDate, lDate].filter(Boolean).sort().pop() || null;
      merged[key] = { ...(remoteVal || {}), ...(localVal || {}), lastDoneDate: maxDate };
      return;
    }

    if (key === 'tafHistory') {
      const deletedIds = new Set([
        ...(Array.isArray(remoteRaw?.tafAppData?.deletedTafIds) ? remoteRaw.tafAppData.deletedTafIds : []),
        ...(Array.isArray(localState?.tafAppData?.deletedTafIds) ? localState.tafAppData.deletedTafIds : []),
      ]);
      const byId = new Map();
      (Array.isArray(remoteVal) ? remoteVal : []).forEach((s) => {
        if (s && s.id != null && !deletedIds.has(s.id)) byId.set(s.id, s);
      });
      (Array.isArray(localVal) ? localVal : []).forEach((s) => {
        if (s && s.id != null && !deletedIds.has(s.id)) byId.set(s.id, s);
      });
      merged[key] = Array.from(byId.values()).sort((a, b) => Number(a.id) - Number(b.id));
      return;
    }

    if (key === 'activePracticeMission') {
      const completedSet = new Set([
        ...(Array.isArray(remoteRaw?.completedMissionIds) ? remoteRaw.completedMissionIds.map(String) : []),
        ...(Array.isArray(localState?.completedMissionIds) ? localState.completedMissionIds.map(String) : []),
      ]);
      const safeLocal = localVal && localVal.id && !completedSet.has(String(localVal.id)) ? localVal : null;
      const safeRemote = remoteVal && remoteVal.id && !completedSet.has(String(remoteVal.id)) ? remoteVal : null;
      if (!safeLocal && !safeRemote) {
        merged[key] = null;
        return;
      }
      if (!safeLocal || !safeRemote) {
        const localWonTs = lTs > rTs;
        merged[key] = safeLocal ? (lTs >= rTs ? safeLocal : null) : (localWonTs ? null : safeRemote);
        return;
      }
      if (String(safeLocal.id) === String(safeRemote.id)) {
        const lIds = Array.isArray(safeLocal.answeredQuestionIds) ? safeLocal.answeredQuestionIds.map(String) : [];
        const rIds = Array.isArray(safeRemote.answeredQuestionIds) ? safeRemote.answeredQuestionIds.map(String) : [];
        const unionIds = Array.from(new Set([...lIds, ...rIds]));
        const unionDiffs = sanitizeDifficultyIds([
          ...(Array.isArray(safeLocal.activeDifficultyIds) ? safeLocal.activeDifficultyIds : []),
          ...(Array.isArray(safeRemote.activeDifficultyIds) ? safeRemote.activeDifficultyIds : []),
        ]);
        merged[key] = {
          ...safeRemote,
          ...safeLocal,
          answeredQuestionIds: unionIds,
          hits: Math.max(Number(safeLocal.hits) || 0, Number(safeRemote.hits) || 0),
          errors: Math.max(Number(safeLocal.errors) || 0, Number(safeRemote.errors) || 0),
          activeDifficultyIds: unionDiffs,
          updatedAt: Math.max(Number(safeLocal.updatedAt) || 0, Number(safeRemote.updatedAt) || 0),
        };
      } else {
        merged[key] = isMissionNewerThan(safeLocal, safeRemote) ? safeLocal : safeRemote;
      }
      return;
    }

    const baseTs = lastSyncedAt ? new Date(lastSyncedAt).getTime() : 0;

    // Nunca sobrescreve dado remoto com uma chave que não foi modificada localmente (lTs === 0)
    if (lTs === 0) {
      merged[key] = remoteVal;
      return;
    }

    const localModifiedSinceSync = baseTs > 0 ? (lTs > baseTs) : (rTs === 0 || lTs >= rTs);
    if (localModifiedSinceSync) {
      if (remoteKeyTs?.[key] && rTs > lTs) {
        merged[key] = remoteVal;
      } else {
        merged[key] = localVal;
        if (localKeyTimestamps?.[key]) mergedTimestamps[key] = localKeyTimestamps[key];
      }
    } else {
      merged[key] = remoteVal;
    }
  });

  merged.caveiraQuestions = mergedCaveiraList;
  merged._keyTimestamps = mergedTimestamps;

  return merged;
};

const getInitialHydratedLocalState = () => {
  const base = getCleanInitialState();
  const snap = readLocalSnapshot();
  if (!snap || !snap.data) return base;
  const normalized = normalizeHydratedState(snap.data, getInitialLocalCaveiraQuestions());
  return { ...base, ...normalized };
};


export {
  CAVEIRA_OWNER_KEY,
  LOCAL_STATE_STORAGE_KEY,
  parseIsoMs,
  toSortableIsoDate,
  matchesCaveiraReview,
  mergeAttempts,
  pickRicherText,
  pickRicherHtml,
  mergeAlternativesWithHtml,
  mergeImageUrlArrays,
  resolveQuestionAnsweredDateStr,
  enrichCaveiraQuestionPayload,
  getInitialLocalCaveiraQuestions,
  localTodayStr,
  normalizeHydratedState,
  readLocalSnapshot,
  writeLocalSnapshot,
  appendLocalBackup,
  hasMeaningfulUserData,
  mergeCloudAndLocalData,
  getInitialHydratedLocalState,
};
