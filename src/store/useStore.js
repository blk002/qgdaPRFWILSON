import { create } from 'zustand';
import {
  cleanAlternativeText,
  cleanAltText,
  THEME_DEFINITIONS,
  THEME_LIST,
  getCleanInitialState,
  PERSISTED_KEYS,
} from './storeConfig';
import {
  storeRuntime,
  getInitialLocalCaveiraQuestions,
  getInitialHydratedLocalState,
  localTodayStr,
  writeLocalSnapshot,
  loadCaveiraQuestionsFromIdb,
  enrichCaveiraQuestionPayload,
} from './helpers/storeHydration';
import { createCloudSyncSlice } from './slices/cloudSyncSlice';
import { createFsrsAndStudySlice } from './slices/fsrsAndStudySlice';
import { createGamificationSlice } from './slices/gamificationSlice';
import { createCaveiraSlice } from './slices/caveiraSlice';
import { createPracticeMissionsSlice } from './slices/practiceMissionsSlice';

export {
  cleanAlternativeText,
  cleanAltText,
  THEME_DEFINITIONS,
  THEME_LIST,
  getCleanInitialState,
  PERSISTED_KEYS,
};

export const useStore = create((set, get) => ({
  // --- ESTADOS INICIAIS (HIDRATADOS DO SNAPSHOT LOCAL + NUVEM) ---
  ...getInitialHydratedLocalState(),
  todayKey: localTodayStr(),
  caveiraQuestions: getInitialLocalCaveiraQuestions(),
  isSyncing: true,
  isLoadingFromCloud: false,
  hasCompletedInitialCloudSync: false,
  isSavingToCloud: false,
  savePending: false,
  hasUnsyncedChanges: Boolean(
    (() => {
      try {
        const raw = localStorage.getItem('prf_qg_local_state');
        return raw ? JSON.parse(raw)?.dirty : false;
      } catch {
        return false;
      }
    })()
  ),
  cloudSyncError: null,
  lastSyncedAt: null,

  // --- ESTADOS VOLÁTEIS (INTERFACE) ---
  globalModal: null,
  reviewModal: null,
  classConfirmModal: null,
  replaceSubjectModal: null,

  ...createCloudSyncSlice(set, get),
  ...createFsrsAndStudySlice(set, get),
  ...createGamificationSlice(set, get),
  ...createCaveiraSlice(set, get),
  ...createPracticeMissionsSlice(set, get),
}));

storeRuntime.getState = useStore.getState;

// Hidrata imagens base64 completas do IndexedDB após o boot síncrono sem bloquear a renderização inicial
if (typeof indexedDB !== 'undefined') {
  Promise.resolve().then(async () => {
    const ownerId = useStore.getState().user?.id || null;
    const idbQuestions = await loadCaveiraQuestionsFromIdb(ownerId);
    if (!Array.isArray(idbQuestions) || idbQuestions.length === 0) return;
    const cur = useStore.getState().caveiraQuestions || [];
    const mergedMap = new Map();
    cur.forEach((q) => { if (q?.id) mergedMap.set(q.id, q); });
    idbQuestions.forEach((q) => {
      if (!q?.id) return;
      const prev = mergedMap.get(q.id);
      mergedMap.set(q.id, prev ? enrichCaveiraQuestionPayload(prev, q) : q);
    });
    const nextList = Array.from(mergedMap.values());
    storeRuntime._suppressSubscribeStamp = true;
    try {
      useStore.setState({ caveiraQuestions: nextList });
    } finally {
      storeRuntime._suppressSubscribeStamp = false;
    }
  }).catch(() => {});
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    const st = useStore.getState();
    if (storeRuntime._pendingSaves > 0 || st.isSavingToCloud || st.savePending) {
      e.preventDefault();
      e.returnValue =
        'Seus dados ainda estão sendo enviados para a Nuvem de forma 100% online. Fechar agora cancelará o envio.';
      return e.returnValue;
    }
    return undefined;
  });
}

useStore.subscribe((state, prevState) => {
  if (state.isLoadingFromCloud || state.isSyncing || storeRuntime._suppressSubscribeStamp) return;

  const changedKeys = PERSISTED_KEYS.filter((key) => state[key] !== prevState[key]);
  if (changedKeys.length === 0) return;
  const isUiThemeOnlyChange = changedKeys.every((k) => k === 'isDarkMode' || k === 'activeTab');

  const nowIso = new Date().toISOString();
  const nextTimestamps = { ...(storeRuntime._keyTimestamps || {}) };
  changedKeys.forEach((key) => {
    nextTimestamps[key] = nowIso;
  });
  storeRuntime._keyTimestamps = nextTimestamps;

  clearTimeout(storeRuntime._localDebounceTimer);
  storeRuntime._localDebounceTimer = setTimeout(() => {
    const latestState = useStore.getState();
    writeLocalSnapshot(latestState, {
      dirty: true,
      savedAt: new Date().toISOString(),
      keyTimestamps: storeRuntime._keyTimestamps || {},
    });
  }, 500);

  if (!state.user || !state.hasCompletedInitialCloudSync || isUiThemeOnlyChange) return;

  clearTimeout(storeRuntime._debounceTimer);
  storeRuntime._hasPendingCloudTimer = true;
  storeRuntime._debounceTimer = setTimeout(() => {
    storeRuntime._hasPendingCloudTimer = false;
    storeRuntime._pendingSaves++;
    useStore
      .getState()
      .saveToCloud()
      .finally(() => {
        storeRuntime._pendingSaves = Math.max(0, storeRuntime._pendingSaves - 1);
      });
  }, 10000);
});
