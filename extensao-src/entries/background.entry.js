import {
  upsertQuestionFull,
  bulkUpsertQuestionsFull,
  deleteQuestionFull,
  clearUserQuestions,
  replaceUserQuestions,
  getAllQuestionsFull,
  searchQuestionsOffline,
  mergeDynamicTreeNodes,
  getAllDynamicTreeNodes,
  getDbStats,
  getPendingOutbox,
  migrateLegacyChromeStorageToDexie,
} from '../db/extensionDb.js';
import {
  flushOutboxToSupabase,
  pullDeltaFromSupabase,
} from '../sync/realtimeSync.js';
import { resolveCuratedLessonScope } from '../content/curatedLessonProfiles.js';
import {
  evaluateQuestionScopeContamination,
  extractRawTextFallbackQuery,
} from '../content/questionScopeGuard.js';
import {
  sanitizeCaveiraHtml,
  normalizeApiQuestion,
  scoreCuratedCandidate,
  selectCuratedBatch,
  deduplicateQuestionCandidates,
  isCebraspeQuestion,
} from '../content/curatedQuestionSelector.js';
import {
  extractResolvedExamPayload,
  extractUnresolvedExamRecord,
  extractUnresolvedExamFromQuestions,
  compactExamsWithSubtopicCatalog,
  isFullSimuladoExam,
} from '../content/simuladoTopicsParser.js';

try {
  if (typeof globalThis.importScripts === 'function' && !globalThis.QGCaveiraResolver) {
    globalThis.importScripts('treeMatcher.js', 'caveiraResolver.js');
  }
} catch (err) {
  console.warn('[QG BG] Falha ao carregar caveiraResolver via importScripts:', err);
}

// Background Service Worker — QG da PRF Rastreador Caveira v3.8.0
const STORAGE_KEY = 'qg_caveira_questions';
const SESSION_KEY = 'qg_caveira_session';
const ACTIVE_USER_KEY = 'qg_active_user_id';
const USER_BUCKETS_KEY = 'qg_caveira_user_buckets';
const GOAL_KEY = 'qg_caveira_daily_goal';
const CLOUD_AUTH_KEY = 'qg_cloud_auth';
const CLOUD_AUTH_META_KEY = 'qg_cloud_auth_meta';
const FILTER_ID_MEMORY_KEY = 'qg_caveira_filter_id_memory_v1';
const FILTER_CORRECTION_MEMORY_KEY = 'qg_caveira_filter_memory';
const REMINDER_STATE_KEY = 'qg_reminder_state';
const NOTIF_ENABLED_KEY = 'qg_notifications_enabled';
const LAST_NOTIF_META_KEY = 'qg_last_notification_meta';
const PENDING_FILTER_KEY = 'qg_pending_caveira_filter';
const CAVEIRA_API_AUTH_SESSION_KEY = 'qg_caveira_api_auth_header';
const CAVEIRA_API_BASE = 'https://api.caveira.com/api/v1/skull';
const PERIODIC_ALARM_NAME = 'qg_periodic_check';
const OUTBOX_FLUSH_ALARM_NAME = 'qg_outbox_flush';
const EXCLUDED_CAVEIRA_HOST_RX = /^(?:loja|checkout|blog|pay|pagamentos?|www)\./i;

function isExcludedCaveiraUrl(urlStr = '') {
  try {
    const u = new URL(String(urlStr || ''));
    return EXCLUDED_CAVEIRA_HOST_RX.test(u.hostname || '');
  } catch (_) {
    return false;
  }
}

let directSyncDebounceTimer = null;

const CAVEIRA_URL_PATTERNS = [
  '*://*.caveira.com/*',
  '*://caveira.com/*',
  '*://*.caveira.com.br/*',
  '*://caveira.com.br/*',
  '*://*.projetocaveira.com.br/*',
  '*://projetocaveira.com.br/*',
  '*://*.projetocaveira.com/*',
  '*://projetocaveira.com/*',
];

const QG_URL_PATTERNS = [
  'https://blk002.github.io/*',
];

async function migrateCloudAuthToSession() {
  try {
    const legacy = await chrome.storage.local.get([CLOUD_AUTH_KEY]);
    const auth = legacy?.[CLOUD_AUTH_KEY];
    if (auth && typeof auth === 'object') {
      if (chrome.storage?.session && (auth.accessToken || auth.refreshToken)) {
        await chrome.storage.session.set({ [CLOUD_AUTH_KEY]: auth });
      }
      await chrome.storage.local.remove([CLOUD_AUTH_KEY]);
      await chrome.storage.local.set({
        [CLOUD_AUTH_META_KEY]: {
          authenticated: Boolean(auth.accessToken && auth.userId),
          userId: auth.userId || null,
          updatedAt: Date.now(),
        },
      });
    }
  } catch (_) {}
}

function getTodaySessionDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeSession(rawSession) {
  const today = getTodaySessionDate();
  if (!rawSession || rawSession.date !== today) {
    return { date: today, total: 0, hits: 0, errors: 0 };
  }
  return {
    date: today,
    total: Number(rawSession.total) || 0,
    hits: Number(rawSession.hits) || 0,
    errors: Number(rawSession.errors) || 0,
    ...(rawSession.wasExplicitlyReset ? { wasExplicitlyReset: true } : {}),
  };
}

async function ensureMigratedFromLegacyStorage() {
  try {
    const res = await chrome.storage.local.get([STORAGE_KEY, USER_BUCKETS_KEY, ACTIVE_USER_KEY]);
    const list = Array.isArray(res?.[STORAGE_KEY]) ? res[STORAGE_KEY] : [];
    const activeId = res?.[ACTIVE_USER_KEY] || null;
    const buckets = res?.[USER_BUCKETS_KEY];
    const bucketCount = buckets && typeof buckets === 'object' ? Object.keys(buckets).length : 0;
    const canAdoptLegacy = bucketCount <= 1 && Boolean(activeId);
    const allLegacy = [
      ...list
        .filter((q) => q && (q.ownerUserId || canAdoptLegacy))
        .map((q) => (q && !q.ownerUserId && canAdoptLegacy ? { ...q, ownerUserId: activeId } : q)),
    ];
    if (buckets && typeof buckets === 'object') {
      Object.entries(buckets).forEach(([uid, b]) => {
        (Array.isArray(b?.questions) ? b.questions : []).forEach((q) => {
          if (q?.id) allLegacy.push({ ...q, ownerUserId: q.ownerUserId || uid });
        });
      });
    }
    await migrateLegacyChromeStorageToDexie(allLegacy);
  } catch (_) {}
}

// Reinjetar scripts automaticamente em abas ativas/carregadas ao instalar/atualizar (ignora descartadas; CSS vai no Shadow DOM)
async function reinjectOpenTabs() {
  if (!chrome.scripting || !chrome.tabs) return;
  try {
    const qgTabs = await chrome.tabs.query({ url: QG_URL_PATTERNS });
    for (const tab of qgTabs) {
      if (tab.id && !tab.discarded && tab.status === 'complete') {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['qg_bridge.js'],
          });
        } catch (_) {}
      }
    }

    const caveiraTabs = await chrome.tabs.query({ url: CAVEIRA_URL_PATTERNS });
    for (const tab of caveiraTabs) {
      if (tab.id && !tab.discarded && tab.status === 'complete' && !isExcludedCaveiraUrl(tab.url)) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['api_sniffer.js'],
            world: 'MAIN',
          });
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['treeMatcher.js', 'caveiraResolver.js', 'content.js'],
          });
        } catch (_) {}
      }
    }
  } catch (_) {}
}

function ensurePeriodicAlarm() {
  if (!chrome.alarms) return;
  try {
    chrome.alarms.get(PERIODIC_ALARM_NAME, (existing) => {
      if (chrome.runtime?.lastError) return;
      if (!existing) {
        chrome.alarms.create(PERIODIC_ALARM_NAME, { delayInMinutes: 5, periodInMinutes: 60 });
      }
    });
  } catch (_) {}
}

function scheduleOutboxFlush() {
  if (directSyncDebounceTimer) clearTimeout(directSyncDebounceTimer);
  directSyncDebounceTimer = setTimeout(() => {
    flushOutboxToSupabase({ onlyWhenQgClosed: true }).catch(() => {});
  }, 4000);
  if (chrome.alarms) {
    try {
      chrome.alarms.create(OUTBOX_FLUSH_ALARM_NAME, { delayInMinutes: 0.5 });
    } catch (_) {}
  }
}

async function broadcastToQgTabs(questions, session, dailyGoal = 50, ownerUserId = null) {
  if (!chrome.tabs || !ownerUserId) return;
  try {
    const qgTabs = await chrome.tabs.query({ url: QG_URL_PATTERNS });
    for (const tab of qgTabs) {
      if (tab.id && !tab.discarded) {
        chrome.tabs.sendMessage(tab.id, {
          type: 'PUSH_CAVEIRA_SYNC',
          payload: { questions, session, dailyGoal, ownerUserId },
        }).catch(() => {});
      }
    }
  } catch (_) {}
}

async function checkAndNotifyUser() {
  if (!chrome.notifications) return;
  try {
    const store = await chrome.storage.local.get([
      NOTIF_ENABLED_KEY,
      LAST_NOTIF_META_KEY,
      REMINDER_STATE_KEY,
      SESSION_KEY,
    ]);
    if (store?.[NOTIF_ENABLED_KEY] === false) return;

    const now = new Date();
    const hour = now.getHours();
    if (hour < 8 || hour > 22) return;

    const today = getTodaySessionDate();
    const lastMeta = store?.[LAST_NOTIF_META_KEY] || {};
    if (lastMeta.sentAt && (Date.now() - Number(lastMeta.sentAt)) < 4 * 3600 * 1000) {
      return;
    }

    const reminder = store?.[REMINDER_STATE_KEY] || {};
    const session = normalizeSession(store?.[SESSION_KEY]);
    const pendingReviews = Number(reminder.pendingReviewsCount) || 0;
    const streakActive = Boolean(reminder.streakActiveToday && reminder.todayDate === today) || session.total > 0;

    let notifKind = null;
    let title = '';
    let message = '';

    if (pendingReviews > 0 && lastMeta.lastReviewDay !== today) {
      notifKind = 'review';
      title = `🧠 QG da PRF: ${pendingReviews} revisão(ões) FSRS pendente(s)`;
      message = 'Mantenha sua retenção alta revisando as questões vencidas hoje no QG!';
    } else if (hour >= 18 && !streakActive && lastMeta.lastStreakDay !== today) {
      notifKind = 'streak';
      title = '🔥 Proteja seu Streak na PRF hoje!';
      message = 'Nenhuma questão ou estudo registrado hoje ainda. Resolva 1 bateria rápida!';
    }

    if (!notifKind) return;

    chrome.notifications.create(`qg_prf_${notifKind}_${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
      priority: 1,
    });

    await chrome.storage.local.set({
      [LAST_NOTIF_META_KEY]: {
        ...lastMeta,
        sentAt: Date.now(),
        ...(notifKind === 'review' ? { lastReviewDay: today } : {}),
        ...(notifKind === 'streak' ? { lastStreakDay: today } : {}),
      },
    });
  } catch (_) {}
}

if (chrome.alarms?.onAlarm) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === OUTBOX_FLUSH_ALARM_NAME) {
      flushOutboxToSupabase({ onlyWhenQgClosed: true }).catch(() => {});
      return;
    }
    if (alarm && alarm.name === PERIODIC_ALARM_NAME) {
      flushOutboxToSupabase({ onlyWhenQgClosed: true })
        .then(() => pullDeltaFromSupabase())
        .then(() => checkAndNotifyUser())
        .catch(() => {});
    }
  });
}

if (chrome.notifications?.onClicked) {
  chrome.notifications.onClicked.addListener(async () => {
    try {
      const targetUrl = 'https://blk002.github.io/qgdaPRFWILSON/#/estudos?tab=hoje';
      const qgTabs = await chrome.tabs.query({ url: QG_URL_PATTERNS });
      if (qgTabs && qgTabs.length > 0 && qgTabs[0].id) {
        await chrome.tabs.update(qgTabs[0].id, { active: true });
        if (qgTabs[0].windowId && chrome.windows) {
          chrome.windows.update(qgTabs[0].windowId, { focused: true }).catch(() => {});
        }
      } else {
        await chrome.tabs.create({ url: targetUrl });
      }
    } catch (_) {}
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    await migrateCloudAuthToSession();
    const res = await chrome.storage.local.get([STORAGE_KEY, SESSION_KEY]);
    if (!res[STORAGE_KEY]) {
      await chrome.storage.local.set({ [STORAGE_KEY]: [] });
    }
    const session = normalizeSession(res[SESSION_KEY]);
    await chrome.storage.local.set({ [SESSION_KEY]: session });
    await ensureMigratedFromLegacyStorage();
    ensurePeriodicAlarm();
    reinjectOpenTabs();
  } catch (_) {}
});

if (chrome.runtime?.onStartup) {
  chrome.runtime.onStartup.addListener(async () => {
    try {
      await migrateCloudAuthToSession();
      await ensureMigratedFromLegacyStorage();
      ensurePeriodicAlarm();
      await flushOutboxToSupabase({ onlyWhenQgClosed: true });
      await pullDeltaFromSupabase();
      await checkAndNotifyUser();
    } catch (_) {}
  });
}

if (chrome.commands?.onCommand) {
  chrome.commands.onCommand.addListener(async (command) => {
    if (command !== 'mark-doubt' && command !== 'mark-guess') return;
    const tag = command === 'mark-doubt' ? 'duvida' : 'chute';
    try {
      const activeTabs = (await chrome.tabs.query({ active: true, currentWindow: true, url: CAVEIRA_URL_PATTERNS }))
        .filter((t) => t?.id && !isExcludedCaveiraUrl(t.url));
      const allTabs = (await chrome.tabs.query({ url: CAVEIRA_URL_PATTERNS }))
        .filter((t) => t?.id && !isExcludedCaveiraUrl(t.url));
      const targetTab = activeTabs[0] || allTabs[0];
      if (targetTab?.id) {
        chrome.tabs.sendMessage(targetTab.id, { type: 'HUD_QUICK_TAG', payload: { tag } }).catch(() => {});
      }
    } catch (_) {}
  });
}

migrateCloudAuthToSession();
ensurePeriodicAlarm();
ensureMigratedFromLegacyStorage();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;

  if (changes[SESSION_KEY]) {
    const session = normalizeSession(changes[SESSION_KEY].newValue);
    const total = Number(session.total) || 0;
    const net = (Number(session.hits) || 0) - (Number(session.errors) || 0);
    if (total > 0) {
      chrome.action.setBadgeText({ text: `${total}` });
      chrome.action.setBadgeBackgroundColor({ color: net >= 0 ? '#10b981' : '#ef4444' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }

  if (changes[STORAGE_KEY] || changes[SESSION_KEY] || changes[GOAL_KEY]) {
    chrome.storage.local.get([STORAGE_KEY, SESSION_KEY, GOAL_KEY, ACTIVE_USER_KEY], async (res) => {
      if (chrome.runtime?.lastError) return;
      try {
        const session = normalizeSession(res?.[SESSION_KEY]);
        const dailyGoal = Number(res?.[GOAL_KEY]) || 50;
        const activeId = res?.[ACTIVE_USER_KEY] || null;
        if (!activeId) return;
        let fullQuestions = [];
        try {
          fullQuestions = await getAllQuestionsFull(activeId);
        } catch (_) {}
        const fallbackScoped = (Array.isArray(res?.[STORAGE_KEY]) ? res[STORAGE_KEY] : [])
          .filter((q) => q && q.ownerUserId === activeId);
        const listToPush = fullQuestions.length > 0 ? fullQuestions : fallbackScoped;
        broadcastToQgTabs(listToPush, session, dailyGoal, activeId);
      } catch (_) {}
    });
  }

  if (changes[FILTER_ID_MEMORY_KEY]) {
    scheduleOutboxFlush();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  // #2 / #5 RPCs do IndexedDB (Dexie + MiniSearch + Outbox)
  if (message.type === 'DB_UPSERT_QUESTION') {
    (async () => {
      await ensureMigratedFromLegacyStorage();
      const merged = await upsertQuestionFull(message.payload?.question, {
        enqueueOutbox: message.payload?.enqueueOutbox !== false,
      });
      scheduleOutboxFlush();
      sendResponse({ ok: Boolean(merged), question: merged });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'DB_BULK_UPSERT_QUESTIONS') {
    (async () => {
      await ensureMigratedFromLegacyStorage();
      const mergedList = await bulkUpsertQuestionsFull(message.payload?.questions || [], {
        enqueueOutbox: Boolean(message.payload?.enqueueOutbox),
      });
      if (message.payload?.enqueueOutbox) scheduleOutboxFlush();
      sendResponse({ ok: true, count: mergedList.length });
    })().catch(() => sendResponse({ ok: false, count: 0 }));
    return true;
  }

  if (message.type === 'DB_DELETE_QUESTION') {
    (async () => {
      const shouldEnqueue = message.payload?.enqueueOutbox !== false;
      await deleteQuestionFull(message.payload?.id, message.payload?.userId || null, {
        enqueueOutbox: shouldEnqueue,
      });
      if (shouldEnqueue) scheduleOutboxFlush();
      sendResponse({ ok: true });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'DB_CLEAR_USER_QUESTIONS') {
    (async () => {
      await clearUserQuestions(message.payload?.userId || null);
      sendResponse({ ok: true });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'DB_REPLACE_USER_QUESTIONS') {
    (async () => {
      const count = await replaceUserQuestions(
        message.payload?.userId || null,
        message.payload?.questions || []
      );
      sendResponse({ ok: true, count });
    })().catch(() => sendResponse({ ok: false, count: 0 }));
    return true;
  }

  if (message.type === 'DB_GET_ALL_QUESTIONS') {
    (async () => {
      await ensureMigratedFromLegacyStorage();
      const questions = await getAllQuestionsFull(message.payload?.userId || null);
      sendResponse({ ok: true, questions });
    })().catch(() => sendResponse({ ok: false, questions: [] }));
    return true;
  }

  if (message.type === 'DB_SEARCH_QUESTIONS') {
    (async () => {
      await ensureMigratedFromLegacyStorage();
      const results = await searchQuestionsOffline(
        message.payload?.query || '',
        message.payload?.userId || null,
        message.payload?.limit || 25
      );
      sendResponse({ ok: true, results });
    })().catch(() => sendResponse({ ok: false, results: [] }));
    return true;
  }

  if (message.type === 'DB_GET_STATS') {
    (async () => {
      await ensureMigratedFromLegacyStorage();
      const stats = await getDbStats(message.payload?.userId || null);
      sendResponse({ ok: true, stats });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'DB_MERGE_TREE_OVERLAY') {
    (async () => {
      const added = await mergeDynamicTreeNodes(message.payload?.nodes || []);
      sendResponse({ ok: true, added });
    })().catch(() => sendResponse({ ok: false, added: 0 }));
    return true;
  }

  if (message.type === 'DB_GET_TREE_OVERLAY') {
    (async () => {
      const nodes = await getAllDynamicTreeNodes();
      sendResponse({ ok: true, nodes });
    })().catch(() => sendResponse({ ok: false, nodes: [] }));
    return true;
  }

  if (message.type === 'FORCE_DIRECT_SYNC_NOW') {
    (async () => {
      const resFlush = await flushOutboxToSupabase({ onlyWhenQgClosed: false });
      const resPull = await pullDeltaFromSupabase({ force: true });
      sendResponse({ ok: true, resFlush, resPull });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'GET_EXTENSION_HEALTH') {
    (async () => {
      const manifestVersion = chrome.runtime?.getManifest?.()?.version || '3.9.10';
      const localStore = await chrome.storage.local.get([
        'qg_active_user_id',
        'qg_last_direct_cloud_sync',
        'qg_sync_mode',
        'qg_last_filter_diag',
        'qg_caveira_session',
      ]);
      const activeUserId = localStore?.qg_active_user_id || null;
      let hasCloudAuth = false;
      let cloudAuthExpiresAt = null;
      try {
        if (chrome.storage?.session) {
          const sess = await chrome.storage.session.get(['qg_cloud_auth']);
          const auth = sess?.qg_cloud_auth;
          hasCloudAuth = Boolean(auth?.accessToken);
          cloudAuthExpiresAt = auth?.expiresAt ? Number(auth.expiresAt) * 1000 : null;
        }
      } catch (_) {}

      const [dbStats, outboxList, allQuestions] = await Promise.all([
        getDbStats(activeUserId).catch(() => ({ totalQuestions: 0 })),
        getPendingOutbox(activeUserId).catch(() => []),
        getAllQuestionsFull(activeUserId).catch(() => []),
      ]);

      let lastCapturedAt = null;
      if (Array.isArray(allQuestions) && allQuestions.length > 0) {
        let maxMs = 0;
        for (const q of allQuestions) {
          const ms = Date.parse(String(q?.updatedAt || q?.timestamp || ''));
          if (Number.isFinite(ms) && ms > maxMs) maxMs = ms;
        }
        if (maxMs > 0) lastCapturedAt = new Date(maxMs).toISOString();
      }

      sendResponse({
        ok: true,
        health: {
          version: manifestVersion,
          activeUserId,
          outboxPendingCount: Array.isArray(outboxList) ? outboxList.length : 0,
          totalIndexedDbQuestions: Number(dbStats?.totalQuestions) || 0,
          lastDirectSyncAt: localStore?.qg_last_direct_cloud_sync || null,
          syncMode: localStore?.qg_sync_mode || null,
          hasCloudAuth,
          cloudAuthExpiresAt,
          lastCapturedAt,
          lastFilterDiag: localStore?.qg_last_filter_diag || null,
          sessionTotalToday: Number(localStore?.qg_caveira_session?.total) || 0,
          checkedAt: Date.now(),
        },
      });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  // Relay iframe <-> top frame (#1)
  if ((message.type === 'APPLY_PLAYER_SPEED' || message.type === 'SEEK_VIDEO_TO') && sender?.tab?.id) {
    chrome.tabs.sendMessage(sender.tab.id, message).catch(() => {});
    sendResponse({ success: true });
    return true;
  }

  if ((message.type === 'PLAYER_VIDEO_ENDED' || message.type === 'PLAYER_BRIDGE_READY') && sender?.tab?.id) {
    chrome.tabs.sendMessage(sender.tab.id, message, { frameId: 0 }).catch(() => {});
    sendResponse({ success: true });
    return true;
  }

  if (message.type === 'UPDATE_BADGE_ONLY') {
    const session = normalizeSession(message.payload?.session);
    const total = Number(session.total) || 0;
    const net = (Number(session.hits) || 0) - (Number(session.errors) || 0);
    chrome.action.setBadgeText({ text: total > 0 ? `${total}` : '' });
    if (total > 0) {
      chrome.action.setBadgeBackgroundColor({ color: net >= 0 ? '#10b981' : '#ef4444' });
    }
    sendResponse({ success: true });
    return true;
  }

  if (message.type === 'GET_CAVEIRA_QUESTIONS') {
    if (chrome.tabs) {
      chrome.tabs.query({ url: CAVEIRA_URL_PATTERNS }).then((tabs) => {
        for (const t of tabs) {
          if (t.id && !t.discarded && !isExcludedCaveiraUrl(t.url)) {
            chrome.tabs.sendMessage(t.id, { type: 'FORCE_SCAN_NOW' }).catch(() => {});
          }
        }
      }).catch(() => {});
    }

    setTimeout(async () => {
      try {
        const res = await chrome.storage.local.get([STORAGE_KEY, SESSION_KEY, GOAL_KEY, ACTIVE_USER_KEY]);
        const session = normalizeSession(res?.[SESSION_KEY]);
        const dailyGoal = Number(res?.[GOAL_KEY]) || 50;
        if (res?.[SESSION_KEY]?.date !== session.date) {
          chrome.storage.local.set({ [SESSION_KEY]: session }).catch(() => {});
        }
        await ensureMigratedFromLegacyStorage();
        const activeId = res?.[ACTIVE_USER_KEY] || null;
        if (!activeId) {
          sendResponse({
            questions: [],
            session: normalizeSession(null),
            dailyGoal: 50,
            ownerUserId: null,
          });
          return;
        }
        const dbQuestions = await getAllQuestionsFull(activeId);
        const fallbackScoped = (Array.isArray(res?.[STORAGE_KEY]) ? res[STORAGE_KEY] : [])
          .filter((q) => q && q.ownerUserId === activeId);
        sendResponse({
          questions: dbQuestions.length > 0 ? dbQuestions : fallbackScoped,
          session,
          dailyGoal,
          ownerUserId: activeId,
        });
      } catch (_) {
        sendResponse({
          questions: [],
          session: normalizeSession(null),
          dailyGoal: 50,
        });
      }
    }, 150);
    return true;
  }

  if (message.type === 'CLEAR_CAVEIRA_SESSION') {
    const today = getTodaySessionDate();
    const cleanSession = { date: today, hits: 0, errors: 0, total: 0, wasExplicitlyReset: true };
    chrome.storage.local.get([ACTIVE_USER_KEY, USER_BUCKETS_KEY], (res) => {
      if (chrome.runtime?.lastError) {
        sendResponse({ success: false });
        return;
      }
      const activeUserId = res?.[ACTIVE_USER_KEY] || null;
      const payload = { [SESSION_KEY]: cleanSession };
      if (activeUserId && res?.[USER_BUCKETS_KEY] && typeof res[USER_BUCKETS_KEY] === 'object') {
        const buckets = { ...res[USER_BUCKETS_KEY] };
        if (buckets[activeUserId]) {
          buckets[activeUserId] = { ...buckets[activeUserId], session: cleanSession };
          payload[USER_BUCKETS_KEY] = buckets;
        }
      }
      chrome.storage.local.set(payload, () => {
        chrome.action.setBadgeText({ text: '' });
        sendResponse({ success: !chrome.runtime?.lastError });
      });
    });
    return true;
  }

  if (message.type === 'OPEN_CAVEIRA_PRACTICE') {
    (async () => {
      try {
        const lastWin = chrome.windows?.getLastFocused
          ? await chrome.windows.getLastFocused().catch(() => null)
          : null;
        const focusedWinId = lastWin?.id || null;
        const rawTabs = chrome.tabs ? await chrome.tabs.query({ url: CAVEIRA_URL_PATTERNS }) : [];
        const tabs = (rawTabs || []).filter((t) => t && t.id && !isExcludedCaveiraUrl(t.url));
        const nonCourseTabs = tabs.filter((t) => !String(t.url || '').includes('/courses'));
        const scoreTab = (t) => (
          (t.active && focusedWinId && t.windowId === focusedWinId ? 1e15 : 0) +
          (t.active ? 1e14 : 0) +
          (Number(t.lastAccessed) || 0)
        );
        const questTabs = nonCourseTabs
          .filter((t) => /\/questions\b/i.test(t.url || ''))
          .sort((a, b) => scoreTab(b) - scoreTab(a));
        const questTab = questTabs[0] || null;
        const fallbackTabs = [...nonCourseTabs].sort((a, b) => scoreTab(b) - scoreTab(a));
        const fallbackTab = fallbackTabs[0] || null;
        let targetOrigin = 'https://app.caveira.com';
        const originSource = questTab?.url || fallbackTab?.url || tabs[0]?.url;
        if (originSource) {
          try {
            targetOrigin = new URL(originSource).origin;
          } catch (_) {}
        }

        const writePendingForTab = async (tabId) => {
          await chrome.storage.local.set({
            [PENDING_FILTER_KEY]: {
              ...(message.payload || {}),
              targetTabId: tabId || null,
              createdAt: Date.now(),
            },
          });
        };

        if (questTab && questTab.id && !questTab.discarded) {
          await chrome.tabs.update(questTab.id, { active: true });
          if (questTab.windowId && chrome.windows) {
            await chrome.windows.update(questTab.windowId, { focused: true }).catch(() => {});
          }
          let delivered = false;
          try {
            const resp = await chrome.tabs.sendMessage(questTab.id, {
              type: 'APPLY_CAVEIRA_FILTER',
              payload: message.payload || {},
            });
            delivered = Boolean(resp && resp.ok);
          } catch (_) {}
          if (delivered) {
            await chrome.storage.local.remove([PENDING_FILTER_KEY]).catch(() => {});
          } else {
            await writePendingForTab(questTab.id);
            await chrome.tabs.update(questTab.id, { active: true, url: `${targetOrigin}/questions` });
          }
        } else if (fallbackTab && fallbackTab.id) {
          await writePendingForTab(fallbackTab.id);
          await chrome.tabs.update(fallbackTab.id, { active: true, url: `${targetOrigin}/questions` });
          if (fallbackTab.windowId && chrome.windows) {
            await chrome.windows.update(fallbackTab.windowId, { focused: true }).catch(() => {});
          }
        } else if (chrome.tabs) {
          const created = await chrome.tabs.create({ url: `${targetOrigin}/questions`, active: true });
          await writePendingForTab(created?.id || null);
          if (created?.windowId && chrome.windows?.update) {
            await chrome.windows.update(created.windowId, { focused: true }).catch(() => {});
          }
        }
        sendResponse({ success: true });
      } catch (_) {
        sendResponse({ success: false });
      }
    })();
    return true;
  }

  if (message.type === 'CONSUME_PENDING_FILTER') {
    (async () => {
      try {
        const res = await chrome.storage.local.get([PENDING_FILTER_KEY]);
        const pending = res?.[PENDING_FILTER_KEY];
        if (!pending) {
          sendResponse({ ok: true, filter: null });
          return;
        }
        if ((Date.now() - (Number(pending.createdAt) || 0)) >= 180000) {
          await chrome.storage.local.remove([PENDING_FILTER_KEY]).catch(() => {});
          sendResponse({ ok: true, filter: null });
          return;
        }
        if (pending.targetTabId && sender?.tab?.id && Number(pending.targetTabId) !== Number(sender.tab.id)) {
          sendResponse({ ok: true, filter: null });
          return;
        }
        await chrome.storage.local.remove([PENDING_FILTER_KEY]).catch(() => {});
        sendResponse({ ok: true, filter: pending });
      } catch (_) {
        sendResponse({ ok: false, filter: null });
      }
    })();
    return true;
  }

  if (message.type === 'OPEN_OR_FOCUS_QG') {
    (async () => {
      try {
        const fallbackUrl = message.payload?.url || 'https://blk002.github.io/qgdaPRFWILSON/#/estudos?tab=caveira';
        const qgTabs = chrome.tabs ? await chrome.tabs.query({ url: QG_URL_PATTERNS }) : [];
        if (qgTabs && qgTabs.length > 0) {
          const sorted = [...qgTabs].sort((a, b) => ((b.active ? 1e14 : 0) + (Number(b.lastAccessed) || 0)) - ((a.active ? 1e14 : 0) + (Number(a.lastAccessed) || 0)));
          const tab = sorted[0];
          if (tab?.id) {
            await chrome.tabs.update(tab.id, { active: true });
            if (tab.windowId && chrome.windows?.update) {
              await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
            }
            sendResponse({ success: true, focused: true });
            return;
          }
        }
        if (chrome.tabs) {
          const created = await chrome.tabs.create({ url: fallbackUrl, active: true });
          if (created?.windowId && chrome.windows?.update) {
            await chrome.windows.update(created.windowId, { focused: true }).catch(() => {});
          }
        }
        sendResponse({ success: true, focused: false });
      } catch (_) {
        sendResponse({ success: false });
      }
    })();
    return true;
  }

  if (message.type === 'SET_CLOUD_AUTH' && message.payload?.userId) {
    (async () => {
      try {
        const authPayload = { ...message.payload, updatedAt: Date.now() };
        if (chrome.storage?.session) {
          await chrome.storage.session.set({ [CLOUD_AUTH_KEY]: authPayload });
        }
        await chrome.storage.local.remove([CLOUD_AUTH_KEY]);
        await chrome.storage.local.set({
          [CLOUD_AUTH_META_KEY]: {
            authenticated: Boolean(authPayload.accessToken && authPayload.userId),
            userId: authPayload.userId || null,
            updatedAt: Date.now(),
          },
        });
        sendResponse({ ok: true });
      } catch (_) {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  if (message.type === 'CLEAR_CLOUD_AUTH') {
    (async () => {
      try {
        const onlyIfUserIdNot = message.payload?.onlyIfUserIdNot || null;
        if (onlyIfUserIdNot) {
          const sess = chrome.storage?.session ? await chrome.storage.session.get([CLOUD_AUTH_KEY]) : {};
          const curAuth = sess?.[CLOUD_AUTH_KEY];
          if (curAuth?.userId === onlyIfUserIdNot) {
            sendResponse({ ok: true, skipped: true });
            return;
          }
        }
        if (chrome.storage?.session) {
          await chrome.storage.session.remove([CLOUD_AUTH_KEY]);
        }
        await chrome.storage.local.remove([CLOUD_AUTH_KEY, CLOUD_AUTH_META_KEY]);
        sendResponse({ ok: true });
      } catch (_) {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  if (message.type === 'GET_CLOUD_AUTH_STATUS') {
    (async () => {
      try {
        await migrateCloudAuthToSession();
        const sess = chrome.storage?.session ? await chrome.storage.session.get([CLOUD_AUTH_KEY]) : {};
        const auth = sess?.[CLOUD_AUTH_KEY];
        sendResponse({
          ok: true,
          authenticated: Boolean(auth?.accessToken && auth?.userId),
          userId: auth?.userId || null,
        });
      } catch (_) {
        sendResponse({ ok: false, authenticated: false, userId: null });
      }
    })();
    return true;
  }

  if (message.type === 'FLUSH_PENDING_QG_EVENTS') {
    (async () => {
      try {
        const qgTabs = chrome.tabs ? await chrome.tabs.query({ url: QG_URL_PATTERNS }) : [];
        for (const tab of (qgTabs || [])) {
          if (tab.id && !tab.discarded) {
            chrome.tabs.sendMessage(tab.id, {
              type: 'FLUSH_PENDING_QG_EVENTS',
              forceRetry: Boolean(message.forceRetry),
            }).catch(() => {});
          }
        }
        sendResponse({ success: true, tabs: (qgTabs || []).length });
      } catch (_) {
        sendResponse({ success: false });
      }
    })();
    return true;
  }

  if (message.type === 'SAVE_CAVEIRA_AUTH_SESSION') {
    (async () => {
      try {
        const raw = String(message.payload?.authHeader || '').trim();
        if (raw && /^Bearer\s+\S+/i.test(raw) && chrome.storage?.session) {
          await chrome.storage.session.set({ [CAVEIRA_API_AUTH_SESSION_KEY]: raw });
        }
        sendResponse({ ok: true });
      } catch (_) {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  if (message.type === 'FETCH_CURATED_FIXATION_BATCH') {
    (async () => {
      try {
        const resp = await handleFetchCuratedFixationBatch(message.payload || {});
        sendResponse(resp);
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Erro interno ao buscar questões.' });
      }
    })();
    return true;
  }

  if (message.type === 'FETCH_QUESTION_COMMENT') {
    (async () => {
      try {
        const resp = await handleFetchQuestionComment(message.payload || {});
        sendResponse(resp);
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Erro ao carregar comentário.' });
      }
    })();
    return true;
  }

  if (message.type === 'LIST_CAVEIRA_SIMULADO_TEAMS') {
    (async () => {
      try {
        const resp = await handleListCaveiraSimuladoTeams();
        sendResponse(resp);
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Erro ao listar turmas do Caveira.' });
      }
    })();
    return true;
  }

  if (message.type === 'SYNC_CAVEIRA_SIMULADO_TOPICS') {
    (async () => {
      try {
        const resp = await handleSyncCaveiraSimuladoTopics(message.payload || {}, sender?.tab?.id || null);
        sendResponse(resp);
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Erro ao sincronizar assuntos de simulados.' });
      }
    })();
    return true;
  }

  if (message.type === 'OPEN_QG_LESSON_COMPLETE') {
    (async () => {
      try {
        const targetUrl = 'https://blk002.github.io/qgdaPRFWILSON/#/estudos?tab=hoje';
        const qgTabs = chrome.tabs ? await chrome.tabs.query({ url: QG_URL_PATTERNS }) : [];
        if (qgTabs && qgTabs.length > 0 && qgTabs[0].id) {
          const tab = qgTabs[0];
          await chrome.tabs.update(tab.id, { active: true });
          if (tab.windowId && chrome.windows) {
            chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
          }
          chrome.tabs.sendMessage(tab.id, {
            type: 'PUSH_COURSE_LESSON_COMPLETE',
            payload: message.payload || {},
          }).catch(() => {});
        } else if (chrome.tabs) {
          await chrome.tabs.create({ url: targetUrl });
        }
        sendResponse({ success: true });
      } catch (_) {
        sendResponse({ success: false });
      }
    })();
    return true;
  }

  return false;
});

let cachedLoadedTree = null;

async function getLoadedCaveiraTree() {
  if (cachedLoadedTree) return cachedLoadedTree;
  try {
    const resolver = globalThis.QGCaveiraResolver;
    if (!resolver || typeof resolver.loadTree !== 'function') return null;
    const url = chrome.runtime.getURL('caveira_arvore.json');
    const resp = await fetch(url);
    if (!resp || !resp.ok) return null;
    const json = await resp.json();
    cachedLoadedTree = resolver.loadTree(json);
    return cachedLoadedTree;
  } catch (_) {
    return null;
  }
}

function normalizeBearerToken(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  return /^Bearer\s+/i.test(s) ? s : `Bearer ${s}`;
}

async function resolveCaveiraAuthHeader({ forceRefresh = false } = {}) {
  if (!forceRefresh && chrome.storage?.session) {
    try {
      const res = await chrome.storage.session.get([CAVEIRA_API_AUTH_SESSION_KEY]);
      const cached = normalizeBearerToken(res?.[CAVEIRA_API_AUTH_SESSION_KEY] || '');
      if (cached) return cached;
    } catch (_) {}
  }

  try {
    const rawTabs = chrome.tabs ? await chrome.tabs.query({ url: CAVEIRA_URL_PATTERNS }) : [];
    const tabs = (rawTabs || [])
      .filter((t) => t && t.id && !t.discarded && !isExcludedCaveiraUrl(t.url))
      .sort((a, b) => (Number(b.lastAccessed) || 0) - (Number(a.lastAccessed) || 0));

    for (const tab of tabs) {
      let authHeader = '';
      try {
        const msgResp = await chrome.tabs.sendMessage(tab.id, { type: 'GET_CAVEIRA_AUTH_FROM_TAB' });
        if (msgResp?.authHeader) authHeader = normalizeBearerToken(msgResp.authHeader);
      } catch (_) {}

      if (!authHeader && chrome.scripting?.executeScript) {
        try {
          const execRes = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
              try {
                const direct = localStorage.getItem('token') || localStorage.getItem('auth_token') || '';
                if (direct) return direct;
                for (const st of [localStorage, sessionStorage]) {
                  for (let i = 0; i < st.length; i++) {
                    const val = st.getItem(st.key(i)) || '';
                    const m = val.match(/\b(\d+\|[A-Za-z0-9]{15,})\b/);
                    if (m) return m[1];
                  }
                }
                return '';
              } catch (_) {
                return '';
              }
            },
          });
          const rawTok = execRes?.[0]?.result || '';
          if (rawTok) authHeader = normalizeBearerToken(rawTok);
        } catch (_) {}
      }

      if (authHeader) {
        if (chrome.storage?.session) {
          chrome.storage.session.set({ [CAVEIRA_API_AUTH_SESSION_KEY]: authHeader }).catch(() => {});
        }
        return authHeader;
      }
    }
  } catch (_) {}

  return '';
}

const questionStatsCache = new Map();
const STATS_CACHE_TTL_MS = 30 * 60 * 1000;
const STATS_CACHE_MAX_SIZE = 600;

function sleepBg(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getCachedQuestionStats(qId) {
  const entry = questionStatsCache.get(Number(qId));
  if (!entry) return null;
  if ((Date.now() - entry.ts) > STATS_CACHE_TTL_MS) {
    questionStatsCache.delete(Number(qId));
    return null;
  }
  return entry.data;
}

function setCachedQuestionStats(qId, data) {
  const numId = Number(qId);
  if (!Number.isFinite(numId) || !data) return;
  if (questionStatsCache.size >= STATS_CACHE_MAX_SIZE) {
    const oldestKey = questionStatsCache.keys().next().value;
    if (oldestKey !== undefined) questionStatsCache.delete(oldestKey);
  }
  questionStatsCache.set(numId, { data, ts: Date.now() });
}

async function caveiraApiGetJson(url, authHeader, { retry429 = true } = {}) {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json, text/plain, */*',
      environment: 'web',
      Authorization: authHeader,
    },
    credentials: 'omit',
  });
  if (res.status === 401 || res.status === 403) {
    const err = new Error('CAVEIRA_AUTH_REQUIRED');
    err.status = res.status;
    throw err;
  }
  if (res.status === 429 && retry429) {
    const retryAfterSec = Number(res.headers?.get?.('Retry-After'));
    const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
      ? Math.min(2500, Math.max(600, retryAfterSec * 1000))
      : 900;
    await sleepBg(waitMs);
    return caveiraApiGetJson(url, authHeader, { retry429: false });
  }
  if (!res.ok) {
    const err = new Error(`HTTP_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function buildQuestionDbUrl({
  subjectId = null,
  subtopicIds = [],
  examBoardIds = [],
  difficultyIds = [2],
  numberAlternatives = [2, 4, 5],
  status = 'not_resolved',
  rawText = '',
  page = 1,
  rowsPerPage = 35,
} = {}) {
  const filters = {
    ids: [],
    raw_text: String(rawText || '').trim(),
    career_id: 'all',
    number_alternatives: Array.isArray(numberAlternatives) && numberAlternatives.length > 0 ? numberAlternatives : [2, 4, 5],
    subtopic_id: '',
    status: typeof status === 'string' ? status : 'not_resolved',
    question_id: '',
    book_ids: [],
    examining_board_ids: Array.isArray(examBoardIds) ? examBoardIds : [],
    years: [],
    education_level_ids: [],
    subject_ids: subjectId ? [Number(subjectId)] : [],
    subtopic_ids: Array.isArray(subtopicIds) ? subtopicIds.map(Number).filter(Number.isFinite) : [],
    situation: [],
    difficulty_ids: Array.isArray(difficultyIds) ? difficultyIds.map(Number).filter(Number.isFinite) : [],
    institution_ids: [],
    occupation_ids: [],
    has_comment: '',
    has_video: '',
    category_ids: [],
  };
  return `${CAVEIRA_API_BASE}/question-database?filters=${encodeURIComponent(JSON.stringify(filters))}&descending=false&page=${page}&rowsPerPage=${rowsPerPage}&rowsNumber=0`;
}

async function inspectQuestionsStats(
  rawList = [],
  authHeader = '',
  treeSubject = null,
  { concurrency = 3, delayMs = 90, minAccuracyPct = 85, stopAfterOver85 = 0 } = {}
) {
  const items = Array.isArray(rawList) ? rawList : [];
  if (items.length === 0) return [];
  const results = new Array(items.length).fill(null);
  let cursor = 0;
  let over85Count = 0;
  let consecutive429 = 0;
  let aborted = false;

  async function worker() {
    while (!aborted && cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const raw = items[idx];
      if (!raw || !raw.id) continue;

      let stats = getCachedQuestionStats(raw.id);
      let hitNetwork = false;
      if (!stats) {
        hitNetwork = true;
        try {
          stats = await caveiraApiGetJson(`${CAVEIRA_API_BASE}/question-database/${raw.id}/statistics`, authHeader);
          if (stats) {
            setCachedQuestionStats(raw.id, stats);
            consecutive429 = 0;
          }
        } catch (err) {
          if (err?.status === 429) {
            consecutive429 += 1;
            if (consecutive429 >= 2) aborted = true;
          }
          stats = null;
        }
      }

      if (stats) {
        const norm = normalizeApiQuestion(raw, stats, { treeSubject });
        if (norm) {
          results[idx] = norm;
          if (typeof norm.communityCorrectPct === 'number' && norm.communityCorrectPct > minAccuracyPct) {
            over85Count += 1;
            if (stopAfterOver85 > 0 && over85Count >= stopAfterOver85) {
              aborted = true;
            }
          }
        }
      }

      if (hitNetwork && !aborted && delayMs > 0) {
        await sleepBg(delayMs);
      }
    }
  }

  const workersCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workersCount }, () => worker()));
  return results.filter(Boolean);
}

async function handleFetchCuratedFixationBatch(payload = {}) {
  let authHeader = await resolveCaveiraAuthHeader();
  if (!authHeader) {
    return {
      ok: false,
      code: 'CAVEIRA_AUTH_REQUIRED',
      error: 'Conecte sua sessão do Projeto Caveira (abra app.caveira.com) para buscar questões.',
    };
  }

  const tree = await getLoadedCaveiraTree();
  const resolver = globalThis.QGCaveiraResolver || null;
  const scope = resolveCuratedLessonScope({
    subjectName: payload.subjectName || '',
    topicName: payload.topicName || '',
    lessonNames: payload.lessonNames || [],
    subtopics: payload.subtopics || [],
    rawIndexText: payload.rawIndexText || '',
    tree,
    resolver,
  });

  if (!scope.subjectId) {
    return {
      ok: false,
      code: 'SCOPE_UNRESOLVED',
      error: 'Não foi possível identificar a disciplina correspondente no banco do Caveira.',
      scope,
    };
  }

  const targetCount = Math.max(1, Math.min(20, Number(payload.targetCount) || 10));
  const desiredWithReserve = targetCount + 4;
  const beginnerMode = payload.beginnerMode !== false;
  const minAccuracyPct = Number(payload.minAccuracyPct) || 85;
  const relaxAccuracy = Boolean(payload.relaxAccuracy);
  const excludeSubtopicSet = new Set((scope.excludeSubtopicIds || []).map(Number));
  const excludeQuestionSet = new Set((payload.excludeQuestionIds || []).map((id) => String(id).trim().toUpperCase()));
  const excludeFingerprints = Array.isArray(payload.excludeFingerprints) ? payload.excludeFingerprints : [];

  const baseDifficultyIds = Array.isArray(payload.difficultyIds) && payload.difficultyIds.length > 0
    ? payload.difficultyIds.map(Number).filter(Number.isFinite)
    : (beginnerMode ? [2] : [3]);
  const queryDifficultyIds = relaxAccuracy && !baseDifficultyIds.includes(3)
    ? [...baseDifficultyIds, 3]
    : baseDifficultyIds;

  const fetchCandidatesSafe = async (queryOpts) => {
    const url = buildQuestionDbUrl(queryOpts);
    try {
      const json = await caveiraApiGetJson(url, authHeader);
      return Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
    } catch (err) {
      if (err?.message === 'CAVEIRA_AUTH_REQUIRED') throw err;
      return [];
    }
  };

  let rawCebraspe = [];
  let rawCaveira = [];
  try {
    [rawCebraspe, rawCaveira] = await Promise.all([
      fetchCandidatesSafe({
        subjectId: scope.subjectId,
        subtopicIds: scope.subtopicIds,
        examBoardIds: [5],
        difficultyIds: queryDifficultyIds,
        numberAlternatives: [2, 4, 5],
        status: 'not_resolved',
        page: 1,
        rowsPerPage: 35,
      }),
      fetchCandidatesSafe({
        subjectId: scope.subjectId,
        subtopicIds: scope.subtopicIds,
        examBoardIds: [2, 12],
        difficultyIds: queryDifficultyIds,
        numberAlternatives: [2, 4, 5],
        status: 'not_resolved',
        page: 1,
        rowsPerPage: 35,
      }),
    ]);
  } catch (err) {
    if (err?.message === 'CAVEIRA_AUTH_REQUIRED') {
      authHeader = await resolveCaveiraAuthHeader({ forceRefresh: true });
      if (!authHeader) {
        return {
          ok: false,
          code: 'CAVEIRA_AUTH_REQUIRED',
          error: 'Sessão do Caveira expirada. Abra app.caveira.com e tente novamente.',
        };
      }
      try {
        [rawCebraspe, rawCaveira] = await Promise.all([
          fetchCandidatesSafe({
            subjectId: scope.subjectId,
            subtopicIds: scope.subtopicIds,
            examBoardIds: [5],
            difficultyIds: queryDifficultyIds,
            numberAlternatives: [2, 4, 5],
            status: 'not_resolved',
            page: 1,
            rowsPerPage: 35,
          }),
          fetchCandidatesSafe({
            subjectId: scope.subjectId,
            subtopicIds: scope.subtopicIds,
            examBoardIds: [2, 12],
            difficultyIds: queryDifficultyIds,
            numberAlternatives: [2, 4, 5],
            status: 'not_resolved',
            page: 1,
            rowsPerPage: 35,
          }),
        ]);
      } catch (_) {
        return {
          ok: false,
          code: 'CAVEIRA_AUTH_REQUIRED',
          error: 'Sessão do Caveira expirada. Abra app.caveira.com e tente novamente.',
        };
      }
    }
  }

  // Fallback amplo se o recorte específico de Cebraspe+Caveira com not_resolved veio quase vazio
  let rawExtra = [];
  if (rawCebraspe.length + rawCaveira.length < targetCount) {
    rawExtra = await fetchCandidatesSafe({
      subjectId: scope.subjectId,
      subtopicIds: scope.subtopicIds,
      examBoardIds: [],
      difficultyIds: queryDifficultyIds,
      numberAlternatives: [2, 4, 5],
      status: '',
      page: 1,
      rowsPerPage: 35,
    });
  }

  const dedupMap = new Map();
  const treeSubject = tree?.subjects?.get?.(scope.subjectId) || null;
  const scopeGuardContext = {
    topicName: payload.topicName || scope.focusLabel || '',
    lessonNames: Array.isArray(payload.lessonNames) ? payload.lessonNames : [],
    rawIndexText: payload.rawIndexText || '',
    subtopics: Array.isArray(payload.subtopics) ? payload.subtopics : [],
    futureLessonTitles: Array.isArray(payload.futureLessonTitles) ? payload.futureLessonTitles : [],
    futureLessonPhrases: Array.isArray(payload.futureLessonPhrases) ? payload.futureLessonPhrases : [],
    allowQuestionIds: Array.isArray(payload.allowQuestionIds) ? payload.allowQuestionIds : [],
  };
  let contaminatedLocalCount = 0;
  const contaminatedReasons = [];
  const blockedLocalQuestions = [];
  const recordContamination = (check, prelim = null) => {
    contaminatedLocalCount += 1;
    if (check?.reason && contaminatedReasons.length < 15 && !contaminatedReasons.includes(check.reason)) {
      contaminatedReasons.push(check.reason);
    }
    if (prelim?.id && blockedLocalQuestions.length < 12 && !blockedLocalQuestions.some((b) => b.id === prelim.id)) {
      blockedLocalQuestions.push({
        id: prelim.id,
        apiId: prelim.apiId,
        subtopic: prelim.subtopic || '',
        subtopicPath: prelim.subtopicPath || '',
        snippet: String(prelim.content || prelim.supportingContent || '').slice(0, 140),
        reason: check?.reason || 'Fora do escopo da aula',
        source: 'extension_guard',
      });
    }
  };
  const pushRaw = (item) => {
    if (!item || !item.id) return;
    if (Boolean(Number(item.outdated)) || Boolean(item.outdated_reason)) return;
    const qIdUpper = `Q${item.id}`;
    if (excludeQuestionSet.has(qIdUpper) || excludeQuestionSet.has(String(item.id))) return;
    if (!dedupMap.has(item.id)) dedupMap.set(item.id, item);
  };
  rawCebraspe.forEach(pushRaw);
  rawCaveira.forEach(pushRaw);
  rawExtra.forEach(pushRaw);

  const filterAndScorePreCandidates = (items = []) => items
    .map((raw) => {
      const prelim = normalizeApiQuestion(raw, null, { treeSubject });
      if (!prelim || prelim.outdated || prelim.situationCanceled) return null;
      if (prelim.subtopicId && excludeSubtopicSet.has(prelim.subtopicId)) return null;
      if (Array.isArray(prelim.subtopicPath) && prelim.subtopicPath.some((n) => excludeSubtopicSet.has(Number(n.id)))) {
        return null;
      }
      const guard = evaluateQuestionScopeContamination(prelim, scopeGuardContext);
      if (guard.contaminated) {
        recordContamination(guard, prelim);
        return null;
      }
      return {
        raw,
        prelim,
        content: prelim.content,
        alternatives: prelim.alternatives,
        prelimScore: scoreCuratedCandidate(prelim, {
          subtopicWeights: scope.subtopicWeights,
          beginnerMode,
        }),
        isCebraspe: isCebraspeQuestion(prelim),
      };
    })
    .filter(Boolean);

  let preScored = filterAndScorePreCandidates(Array.from(dedupMap.values()));

  // Se o filtro anti-contaminação reduziu o pool abaixo da meta e ainda não buscamos todas as bancas, amplia já na Rodada 1
  if (preScored.length < targetCount && rawExtra.length === 0) {
    const rawBroad = await fetchCandidatesSafe({
      subjectId: scope.subjectId,
      subtopicIds: scope.subtopicIds,
      examBoardIds: [],
      difficultyIds: queryDifficultyIds,
      numberAlternatives: [2, 4, 5],
      status: '',
      page: 1,
      rowsPerPage: 35,
    });
    const newlyAdded = [];
    rawBroad.forEach((raw) => {
      if (!raw || !raw.id || dedupMap.has(raw.id)) return;
      pushRaw(raw);
      if (dedupMap.has(raw.id)) newlyAdded.push(raw);
    });
    if (newlyAdded.length > 0) {
      preScored = [...preScored, ...filterAndScorePreCandidates(newlyAdded)];
    }
  }

  preScored.sort((a, b) => b.prelimScore - a.prelimScore);

  const preDedup = deduplicateQuestionCandidates(preScored, { excludeFingerprints });
  const uniquePreScored = preDedup.unique;

  const cebraspeTop = uniquePreScored.filter((x) => x.isCebraspe).slice(0, 18);
  const nonCebraspeTop = uniquePreScored.filter((x) => !x.isCebraspe).slice(0, 10);
  const toInspectMap = new Map();
  [...cebraspeTop, ...nonCebraspeTop].forEach((x) => toInspectMap.set(x.raw.id, x.raw));
  const toInspect = Array.from(toInspectMap.values());

  const enriched = await inspectQuestionsStats(toInspect, authHeader, treeSubject, {
    concurrency: 3,
    delayMs: 90,
    minAccuracyPct,
    stopAfterOver85: beginnerMode ? desiredWithReserve : 0,
  });

  let totalInspectedCount = enriched.length;
  let allEnriched = [...enriched];

  let batch = selectCuratedBatch(allEnriched, {
    targetCount: desiredWithReserve,
    minAccuracyPct,
    beginnerMode,
    subtopicWeights: scope.subtopicWeights,
    excludeSubtopicIds: scope.excludeSubtopicIds,
    excludeQuestionIds: payload.excludeQuestionIds || [],
    excludeFingerprints,
    scopeContext: scopeGuardContext,
  });

  // Rodada 2A: página 2 se ainda faltarem questões limpas ou >85% e houver mais páginas no banco
  if ((batch.questions.length < targetCount || (beginnerMode && batch.meta.over85Count < targetCount)) && (rawCebraspe.length >= 25 || rawCaveira.length >= 25)) {
    const [p2Ceb, p2Cav] = await Promise.all([
      rawCebraspe.length >= 25
        ? fetchCandidatesSafe({
            subjectId: scope.subjectId,
            subtopicIds: scope.subtopicIds,
            examBoardIds: [5],
            difficultyIds: queryDifficultyIds,
            numberAlternatives: [2, 4, 5],
            status: 'not_resolved',
            page: 2,
            rowsPerPage: 25,
          })
        : Promise.resolve([]),
      rawCaveira.length >= 25
        ? fetchCandidatesSafe({
            subjectId: scope.subjectId,
            subtopicIds: scope.subtopicIds,
            examBoardIds: [2, 12],
            difficultyIds: queryDifficultyIds,
            numberAlternatives: [2, 4, 5],
            status: 'not_resolved',
            page: 2,
            rowsPerPage: 25,
          })
        : Promise.resolve([]),
    ]);

    const extraInspect = [];
    [...p2Ceb, ...p2Cav].forEach((raw) => {
      if (!raw || !raw.id || dedupMap.has(raw.id)) return;
      pushRaw(raw);
      if (!dedupMap.has(raw.id)) return;
      const prelim = normalizeApiQuestion(raw, null, { treeSubject });
      if (!prelim || prelim.outdated || prelim.situationCanceled) return;
      if (prelim.subtopicId && excludeSubtopicSet.has(prelim.subtopicId)) return;
      if (Array.isArray(prelim.subtopicPath) && prelim.subtopicPath.some((n) => excludeSubtopicSet.has(Number(n.id)))) return;
      const guard = evaluateQuestionScopeContamination(prelim, scopeGuardContext);
      if (guard.contaminated) {
        recordContamination(guard, prelim);
        return;
      }
      extraInspect.push(raw);
    });

    if (extraInspect.length > 0) {
      const extraEnriched = await inspectQuestionsStats(extraInspect.slice(0, 12), authHeader, treeSubject, {
        concurrency: 3,
        delayMs: 110,
        minAccuracyPct,
        stopAfterOver85: Math.max(2, targetCount - batch.meta.over85Count + 2),
      });
      totalInspectedCount += extraEnriched.length;
      allEnriched = [...allEnriched, ...extraEnriched];
      batch = selectCuratedBatch(allEnriched, {
        targetCount: desiredWithReserve,
        minAccuracyPct,
        beginnerMode,
        subtopicWeights: scope.subtopicWeights,
        excludeSubtopicIds: scope.excludeSubtopicIds,
        excludeQuestionIds: payload.excludeQuestionIds || [],
        excludeFingerprints,
        scopeContext: scopeGuardContext,
      });
    }
  }

  // Rodada 2B: aulas estreitas com poucas questões em difficulty_ids:[2] -> busca complemento na faixa Fácil ([3]) e "A definir" ([1])
  if (beginnerMode && batch.questions.length < targetCount && !queryDifficultyIds.includes(3)) {
    const [easyCeb, easyCav] = await Promise.all([
      fetchCandidatesSafe({
        subjectId: scope.subjectId,
        subtopicIds: scope.subtopicIds,
        examBoardIds: [5],
        difficultyIds: [3, 1],
        numberAlternatives: [2, 4, 5],
        status: 'not_resolved',
        page: 1,
        rowsPerPage: 20,
      }),
      fetchCandidatesSafe({
        subjectId: scope.subjectId,
        subtopicIds: scope.subtopicIds,
        examBoardIds: [2, 12],
        difficultyIds: [3, 1],
        numberAlternatives: [2, 4, 5],
        status: 'not_resolved',
        page: 1,
        rowsPerPage: 20,
      }),
    ]);

    const easyPre = [];
    [...easyCeb, ...easyCav].forEach((raw) => {
      if (!raw || !raw.id || dedupMap.has(raw.id)) return;
      pushRaw(raw);
      if (!dedupMap.has(raw.id)) return;
      const prelim = normalizeApiQuestion(raw, null, { treeSubject });
      if (!prelim || prelim.outdated || prelim.situationCanceled) return;
      if (prelim.subtopicId && excludeSubtopicSet.has(prelim.subtopicId)) return;
      if (Array.isArray(prelim.subtopicPath) && prelim.subtopicPath.some((n) => excludeSubtopicSet.has(Number(n.id)))) return;
      const guard = evaluateQuestionScopeContamination(prelim, scopeGuardContext);
      if (guard.contaminated) {
        recordContamination(guard, prelim);
        return;
      }
      easyPre.push({
        raw,
        content: prelim.content,
        alternatives: prelim.alternatives,
        prelimScore: scoreCuratedCandidate(prelim, { subtopicWeights: scope.subtopicWeights, beginnerMode }),
      });
    });

    const easyDedup = deduplicateQuestionCandidates(
      easyPre.sort((a, b) => b.prelimScore - a.prelimScore),
      { excludeFingerprints: [...excludeFingerprints, ...allEnriched] }
    );

    if (easyDedup.unique.length > 0) {
      const easyEnriched = await inspectQuestionsStats(
        easyDedup.unique.slice(0, 12).map((x) => x.raw),
        authHeader,
        treeSubject,
        {
          concurrency: 3,
          delayMs: 110,
          minAccuracyPct,
          stopAfterOver85: Math.max(2, targetCount - batch.meta.over85Count + 2),
        }
      );
      totalInspectedCount += easyEnriched.length;
      allEnriched = [...allEnriched, ...easyEnriched];
      batch = selectCuratedBatch(allEnriched, {
        targetCount: desiredWithReserve,
        minAccuracyPct,
        beginnerMode,
        subtopicWeights: scope.subtopicWeights,
        excludeSubtopicIds: scope.excludeSubtopicIds,
        excludeQuestionIds: payload.excludeQuestionIds || [],
        excludeFingerprints,
        scopeContext: scopeGuardContext,
      });
    }
  }

  // Rodada 2C: fallback por palavra-chave na disciplina inteira (sem subtópico preso) quando subtópico veio contaminado/escasso
  if (batch.questions.length < targetCount && scope.subjectId) {
    const rawTextQuery = extractRawTextFallbackQuery(scopeGuardContext);
    if (rawTextQuery) {
      const rawByText = await fetchCandidatesSafe({
        subjectId: scope.subjectId,
        subtopicIds: [],
        examBoardIds: [],
        difficultyIds: queryDifficultyIds,
        numberAlternatives: [2, 4, 5],
        status: 'not_resolved',
        rawText: rawTextQuery,
        page: 1,
        rowsPerPage: 25,
      });
      const textPre = [];
      rawByText.forEach((raw) => {
        if (!raw || !raw.id || dedupMap.has(raw.id)) return;
        pushRaw(raw);
        if (!dedupMap.has(raw.id)) return;
        const prelim = normalizeApiQuestion(raw, null, { treeSubject });
        if (!prelim || prelim.outdated || prelim.situationCanceled) return;
        if (prelim.subtopicId && excludeSubtopicSet.has(prelim.subtopicId)) return;
        if (Array.isArray(prelim.subtopicPath) && prelim.subtopicPath.some((n) => excludeSubtopicSet.has(Number(n.id)))) return;
        const guard = evaluateQuestionScopeContamination(prelim, scopeGuardContext);
        if (guard.contaminated) {
          recordContamination(guard, prelim);
          return;
        }
        textPre.push({
          raw,
          content: prelim.content,
          alternatives: prelim.alternatives,
          prelimScore: scoreCuratedCandidate(prelim, { subtopicWeights: scope.subtopicWeights, beginnerMode }),
        });
      });

      const textDedup = deduplicateQuestionCandidates(
        textPre.sort((a, b) => b.prelimScore - a.prelimScore),
        { excludeFingerprints: [...excludeFingerprints, ...allEnriched] }
      );

      if (textDedup.unique.length > 0) {
        const textEnriched = await inspectQuestionsStats(
          textDedup.unique.slice(0, 10).map((x) => x.raw),
          authHeader,
          treeSubject,
          {
            concurrency: 3,
            delayMs: 110,
            minAccuracyPct,
            stopAfterOver85: Math.max(2, targetCount - batch.meta.over85Count + 2),
          }
        );
        totalInspectedCount += textEnriched.length;
        allEnriched = [...allEnriched, ...textEnriched];
        batch = selectCuratedBatch(allEnriched, {
          targetCount: desiredWithReserve,
          minAccuracyPct,
          beginnerMode,
          subtopicWeights: scope.subtopicWeights,
          excludeSubtopicIds: scope.excludeSubtopicIds,
          excludeQuestionIds: payload.excludeQuestionIds || [],
          excludeFingerprints,
          scopeContext: scopeGuardContext,
        });
      }
    }
  }

  const mergedContaminatedReasons = Array.from(
    new Set([...(contaminatedReasons || []), ...(batch.meta.contaminatedReasons || [])])
  ).slice(0, 15);
  const mergedBlockedMap = new Map();
  [...(blockedLocalQuestions || []), ...(batch.meta.blockedQuestions || [])].forEach((item) => {
    if (item?.id && !mergedBlockedMap.has(item.id) && mergedBlockedMap.size < 12) {
      mergedBlockedMap.set(item.id, item);
    }
  });

  return {
    ok: true,
    scope: {
      subjectId: scope.subjectId,
      subjectName: scope.subjectName,
      subtopicIds: scope.subtopicIds,
      subtopicLabels: scope.subtopicLabels,
      focusLabel: scope.focusLabel,
      source: scope.source,
      confidence: scope.confidence,
    },
    questions: batch.questions,
    meta: {
      ...batch.meta,
      inspectedStatsCount: totalInspectedCount,
      contaminatedLocalCount: contaminatedLocalCount + (batch.meta.contaminatedCount || 0),
      contaminatedReasons: mergedContaminatedReasons,
      blockedQuestions: Array.from(mergedBlockedMap.values()),
    },
  };
}

async function handleFetchQuestionComment(payload = {}) {
  const apiId = Number(payload.apiId);
  if (!Number.isFinite(apiId)) {
    return { ok: false, error: 'ID inválido.' };
  }
  const authHeader = await resolveCaveiraAuthHeader();
  if (!authHeader) {
    return { ok: false, code: 'CAVEIRA_AUTH_REQUIRED' };
  }
  try {
    const json = await caveiraApiGetJson(`${CAVEIRA_API_BASE}/question-database/${apiId}/teacher-comment`, authHeader);
    const rawComment = json?.comment || json?.data?.comment || '';
    const clean = sanitizeCaveiraHtml(rawComment, { maxChars: 12000, maxImages: 8 });
    const teacherName = String(json?.teacher?.name || json?.data?.teacher?.name || '').trim();
    return {
      ok: true,
      commentText: clean.text,
      commentHtml: clean.html || '',
      commentImages: clean.images,
      teacherName,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Comentário indisponível.' };
  }
}

function extractTeamYear(name = '') {
  const m = String(name || '').match(/\b(20\d{2})\b/);
  return m ? Number(m[1]) : 0;
}

async function caveiraGetWithAuthRetry(url, authRef) {
  try {
    return await caveiraApiGetJson(url, authRef.value);
  } catch (err) {
    if (err?.message === 'CAVEIRA_AUTH_REQUIRED') {
      const fresh = await resolveCaveiraAuthHeader({ forceRefresh: true });
      if (fresh) {
        authRef.value = fresh;
        return caveiraApiGetJson(url, authRef.value);
      }
    }
    throw err;
  }
}

async function handleListCaveiraSimuladoTeams() {
  const initialAuth = await resolveCaveiraAuthHeader();
  if (!initialAuth) {
    return {
      ok: false,
      code: 'CAVEIRA_AUTH_REQUIRED',
      error: 'Conecte sua sessão do Projeto Caveira (abra app.caveira.com) para listar suas turmas.',
    };
  }
  const authRef = { value: initialAuth };
  let teamsRes = null;
  try {
    teamsRes = await caveiraGetWithAuthRetry(`${CAVEIRA_API_BASE}/teams`, authRef);
  } catch (err) {
    if (err?.message === 'CAVEIRA_AUTH_REQUIRED') {
      return {
        ok: false,
        code: 'CAVEIRA_AUTH_REQUIRED',
        error: 'Sessão do Caveira expirada. Abra app.caveira.com e tente novamente.',
      };
    }
    return { ok: false, error: err?.message || 'Falha ao consultar turmas no Caveira.' };
  }

  const rawTeams = Array.isArray(teamsRes?.teams) ? teamsRes.teams : (Array.isArray(teamsRes?.data) ? teamsRes.data : []);
  const teams = rawTeams
    .filter((t) => t && t.id && !t.locked)
    .map((t) => ({
      id: Number(t.id),
      name: String(t.name || '').trim(),
      isPrf: /\bPRF\b/i.test(String(t.name || '')),
      year: extractTeamYear(t.name),
    }))
    .sort((a, b) => (b.year - a.year) || (b.id - a.id));

  const prfTeams = teams.filter((t) => t.isPrf);
  return { ok: true, teams, prfTeams };
}

async function handleSyncCaveiraSimuladoTopics(payload = {}, senderTabId = null) {
  const initialAuth = await resolveCaveiraAuthHeader();
  if (!initialAuth) {
    return {
      ok: false,
      code: 'CAVEIRA_AUTH_REQUIRED',
      error: 'Conecte sua sessão do Projeto Caveira (abra app.caveira.com) para sincronizar os assuntos.',
    };
  }
  const authRef = { value: initialAuth };
  const requestId = String(payload.requestId || `simtopics_${Date.now()}`);
  const includeUnresolved = payload.includeUnresolved !== false;
  const includeDetailedSubtopics = payload.includeDetailedSubtopics !== false;
  const forceRefresh = Boolean(payload.forceRefresh);
  const cachedResolvedSet = new Set((payload.cachedResolvedExamIds || []).map((id) => Number(id)).filter(Number.isFinite));
  const cachedUnresolvedSet = new Set((payload.cachedUnresolvedExamIds || []).map((id) => Number(id)).filter(Number.isFinite));

  const pushProgress = (phase, current, total, label = '') => {
    if (!senderTabId || !chrome.tabs?.sendMessage) return;
    chrome.tabs.sendMessage(senderTabId, {
      type: 'SIMULADO_TOPICS_SYNC_PROGRESS',
      payload: { requestId, phase, current, total, label },
    }).catch(() => {});
  };

  pushProgress('teams', 0, 1, 'Consultando turmas PRF no Projeto Caveira...');

  let allTeamsList = [];
  try {
    const teamsRes = await caveiraGetWithAuthRetry(`${CAVEIRA_API_BASE}/teams`, authRef);
    const rawTeams = Array.isArray(teamsRes?.teams) ? teamsRes.teams : (Array.isArray(teamsRes?.data) ? teamsRes.data : []);
    allTeamsList = rawTeams
      .filter((t) => t && t.id && !t.locked)
      .map((t) => ({
        id: Number(t.id),
        name: String(t.name || '').trim(),
        isPrf: /\bPRF\b/i.test(String(t.name || '')),
        year: extractTeamYear(t.name),
      }))
      .sort((a, b) => (b.year - a.year) || (b.id - a.id));
  } catch (err) {
    if (err?.message === 'CAVEIRA_AUTH_REQUIRED') {
      return {
        ok: false,
        code: 'CAVEIRA_AUTH_REQUIRED',
        error: 'Sessão do Caveira expirada. Abra app.caveira.com e tente novamente.',
      };
    }
    return { ok: false, error: err?.message || 'Erro ao buscar turmas no Caveira.' };
  }

  const explicitTeamIds = Array.isArray(payload.teamIds)
    ? payload.teamIds.map(Number).filter((id) => Number.isFinite(id) && id > 0)
    : [];

  let targetTeamIds = [];
  if (explicitTeamIds.length > 0) {
    targetTeamIds = explicitTeamIds;
  } else {
    const prfTeams = allTeamsList.filter((t) => t.isPrf);
    const newest3 = prfTeams.slice(0, 3).map((t) => t.id);
    const extraRecent = prfTeams.slice(3, 6).map((t) => t.id);
    targetTeamIds = Array.from(new Set([...newest3, ...extraRecent]));
    if (targetTeamIds.length === 0 && allTeamsList.length > 0) {
      targetTeamIds = allTeamsList.slice(0, 3).map((t) => t.id);
    }
  }

  if (targetTeamIds.length === 0) {
    return { ok: false, error: 'Nenhuma turma encontrada na sua conta do Projeto Caveira.' };
  }

  const teamNameById = new Map(allTeamsList.map((t) => [t.id, t.name]));
  const teamDetailsList = [];

  for (let i = 0; i < targetTeamIds.length; i += 1) {
    const tid = targetTeamIds[i];
    pushProgress('teams', i + 1, targetTeamIds.length, `Lendo turma ${teamNameById.get(tid) || tid}...`);
    try {
      const td = await caveiraGetWithAuthRetry(`${CAVEIRA_API_BASE}/teams/${tid}`, authRef);
      const tName = String(td?.name || teamNameById.get(tid) || `Turma ${tid}`).trim();
      const rawResolvedArr = Array.isArray(td?.practice_exams_resolved) ? td.practice_exams_resolved : [];
      const rawExamsArr = Array.isArray(td?.practice_exams) ? td.practice_exams : [];
      const examMetaMapForTeam = new Map(rawExamsArr.filter((e) => e && e.id).map((e) => [Number(e.id), e]));
      const examsArr = rawExamsArr.filter((e) => isFullSimuladoExam(e));
      const resolvedArr = rawResolvedArr.filter((r) => {
        const eid = Number(r?.practice_exam_id || r?.practice_exam?.id);
        const meta = examMetaMapForTeam.get(eid) || r?.practice_exam || r;
        const qCount = meta?.number_questions ?? meta?.total_questions ?? r?.data?.number_questions;
        return isFullSimuladoExam(meta, qCount);
      });
      // Se não foi seleção explícita e a turma é antiga (> top 3), só incluir se houver simulados completos resolvidos nela
      const isExtraOlderTeam = explicitTeamIds.length === 0 && i >= 3;
      if (!isExtraOlderTeam || resolvedArr.length > 0) {
        teamDetailsList.push({ teamId: tid, teamName: tName, resolvedArr, examsArr });
      }
    } catch (err) {
      if (err?.message === 'CAVEIRA_AUTH_REQUIRED') {
        return {
          ok: false,
          code: 'CAVEIRA_AUTH_REQUIRED',
          error: 'Sessão do Caveira expirada. Abra app.caveira.com e tente novamente.',
        };
      }
    }
    if (i < targetTeamIds.length - 1) await sleepBg(60);
  }

  const queue = [];
  const seenExamIds = new Set();
  const teamsSummary = [];
  let skippedCached = 0;

  teamDetailsList.forEach(({ teamId, teamName, resolvedArr, examsArr }) => {
    const resolvedByExamId = new Map();
    resolvedArr.forEach((r) => {
      const eid = Number(r?.practice_exam_id || r?.practice_exam?.id);
      if (eid > 0) resolvedByExamId.set(eid, r);
    });

    const examMetaById = new Map();
    examsArr.forEach((e) => {
      if (e && e.id) examMetaById.set(Number(e.id), e);
    });

    teamsSummary.push({
      teamId,
      teamName,
      totalExams: examsArr.length,
      resolvedCount: resolvedByExamId.size,
    });

    // Primeiro enfileira todos os simulados completos resolvidos desta turma
    resolvedByExamId.forEach((resolvedEntry, examId) => {
      if (seenExamIds.has(examId)) return;
      const examMeta = examMetaById.get(examId) || resolvedEntry.practice_exam || null;
      const qCount = examMeta?.number_questions ?? examMeta?.total_questions ?? resolvedEntry?.data?.number_questions;
      if (!isFullSimuladoExam(examMeta || resolvedEntry, qCount)) return;
      seenExamIds.add(examId);
      if (!forceRefresh && cachedResolvedSet.has(examId)) {
        skippedCached += 1;
        return;
      }
      queue.push({
        kind: 'resolved',
        teamId,
        teamName,
        examId,
        examMeta,
        resolvedEntry,
      });
    });

    // Depois enfileira simulados completos liberados ainda não resolvidos
    if (includeUnresolved) {
      examsArr.forEach((e) => {
        const examId = Number(e?.id);
        if (!examId || resolvedByExamId.has(examId) || seenExamIds.has(examId)) return;
        if (!isFullSimuladoExam(e)) return;
        const isReleased = Boolean(
          e.download_released ||
          e.answer_key_released ||
          e.performance_released ||
          e.revision_released
        );
        if (!isReleased) return;
        seenExamIds.add(examId);
        if (!forceRefresh && cachedUnresolvedSet.has(examId)) {
          skippedCached += 1;
          return;
        }
        queue.push({
          kind: 'unresolved',
          teamId,
          teamName,
          examId,
          examMeta: e,
          resolvedEntry: null,
        });
      });
    }
  });

  const examsOut = {};
  const resolvedSimulados = [];
  let fetchedExams = 0;
  let failedExams = 0;
  let completedCount = 0;

  pushProgress('exams', 0, queue.length, queue.length > 0 ? `Buscando ${queue.length} simulado(s)...` : 'Todos os simulados já estão em cache.');

  let cursor = 0;
  const workerCount = Math.min(4, Math.max(1, queue.length));

  async function processItem(item) {
    const base = `${CAVEIRA_API_BASE}/teams/${item.teamId}/practice-exam/${item.examId}`;
    if (item.kind === 'resolved') {
      const resolvedTopicsLen = Array.isArray(item.resolvedEntry?.data?.topics)
        ? item.resolvedEntry.data.topics.length
        : 0;
      const needsDetailFallback = resolvedTopicsLen <= 1;
      const revFilters = encodeURIComponent(
        JSON.stringify({
          status: 'all',
          assurance: 'all',
          subject_id: 'all',
          practice_exam_id: Number(item.examId),
        })
      );

      const [enjoyRes, revRes, detailRes] = await Promise.allSettled([
        caveiraGetWithAuthRetry(`${base}/enjoyment`, authRef),
        includeDetailedSubtopics
          ? caveiraGetWithAuthRetry(`${base}/questions/revision?filters=${revFilters}&page=1&rowsPerPage=150&rowsNumber=0`, authRef)
          : Promise.resolve(null),
        needsDetailFallback ? caveiraGetWithAuthRetry(base, authRef) : Promise.resolve(null),
      ]);

      const enjoymentJson = enjoyRes.status === 'fulfilled' ? enjoyRes.value : null;
      const revisionJson = revRes.status === 'fulfilled' ? revRes.value : null;
      const examDetailJson = detailRes.status === 'fulfilled' ? detailRes.value : null;

      const parsed = extractResolvedExamPayload({
        teamId: item.teamId,
        teamName: item.teamName,
        examMeta: item.examMeta,
        resolvedEntry: item.resolvedEntry,
        examDetailJson,
        enjoymentJson,
        revisionJson,
      });

      if (parsed.examRecord?.examId) {
        examsOut[String(parsed.examRecord.examId)] = parsed.examRecord;
        resolvedSimulados.push(parsed.simuladoImportItem);
        fetchedExams += 1;
      } else {
        failedExams += 1;
      }
      return;
    }

    // Unresolved released exam: busca subassuntos via /questions/0 (somente metadados subtopic, sem spoilers), fallback /practice-exam/{id}
    try {
      let record = null;
      if (includeDetailedSubtopics) {
        try {
          const qJson = await caveiraGetWithAuthRetry(`${base}/questions/0`, authRef);
          const candidate = extractUnresolvedExamFromQuestions({
            teamId: item.teamId,
            teamName: item.teamName,
            examMeta: item.examMeta,
            questionsJson: qJson,
          });
          if (candidate?.examId && candidate.topics.length > 0 && candidate.subtopics.length > 0) {
            record = candidate;
          }
        } catch (qErr) {
          if (qErr?.message === 'CAVEIRA_AUTH_REQUIRED') throw qErr;
        }
      }

      if (!record) {
        const detailJson = await caveiraGetWithAuthRetry(base, authRef);
        record = extractUnresolvedExamRecord({
          teamId: item.teamId,
          teamName: item.teamName,
          examMeta: item.examMeta,
          examDetailJson: detailJson,
        });
      }

      if (record?.examId && record.topics.length > 0) {
        examsOut[String(record.examId)] = record;
        fetchedExams += 1;
      } else {
        failedExams += 1;
      }
    } catch (err) {
      if (err?.message === 'CAVEIRA_AUTH_REQUIRED') throw err;
      failedExams += 1;
    }
  }

  async function worker() {
    while (cursor < queue.length) {
      const idx = cursor;
      cursor += 1;
      const item = queue[idx];
      try {
        await processItem(item);
      } catch (err) {
        if (err?.message === 'CAVEIRA_AUTH_REQUIRED') throw err;
        failedExams += 1;
      } finally {
        completedCount += 1;
        pushProgress(
          'exams',
          completedCount,
          queue.length,
          `${item.examMeta?.title || `Simulado ${item.examId}`}`
        );
      }
      if (cursor < queue.length) await sleepBg(70);
    }
  }

  try {
    if (queue.length > 0) {
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }
  } catch (err) {
    if (err?.message === 'CAVEIRA_AUTH_REQUIRED') {
      return {
        ok: false,
        code: 'CAVEIRA_AUTH_REQUIRED',
        error: 'Sessão do Caveira expirada durante a sincronização. Abra app.caveira.com e tente novamente.',
      };
    }
  }

  const compacted = compactExamsWithSubtopicCatalog(examsOut);

  return {
    ok: true,
    version: 2,
    syncedAt: new Date().toISOString(),
    teamsSummary,
    subtopicCatalog: compacted.subtopicCatalog,
    exams: compacted.exams,
    resolvedSimulados,
    stats: {
      fetchedExams,
      skippedCached,
      failedExams,
      resolvedCount: Object.values(compacted.exams).filter((e) => e.resolved).length,
      unresolvedCount: Object.values(compacted.exams).filter((e) => !e.resolved).length,
    },
  };
}
