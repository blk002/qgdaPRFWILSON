(() => {
  // extensao-src/content/utils.js
  var PLAYER_SEEK_KEY = "qg_player_pending_seek";
  var PENDING_SIMULADOS_QUEUE_KEY = "qg_pending_simulados_queue";
  var LAST_FILTER_DIAG_KEY = "qg_caveira_last_filter_diag";
  var ACTIVE_MISSION_KEY = "qg_active_practice_mission";
  var DEFAULT_PREFS_KEY = "qg_caveira_default_prefs";
  var PERFORMANCE_SNAPSHOT_KEY = "qg_caveira_performance_snapshot";
  var COURSE_VIDEO_INDEX_SYNC_KEY = "qg_course_video_index_sync";
  var PENDING_MIRROR_PROOF_KEY = "qg_pending_mirror_proof";
  var SIMULADO_QUEUE_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
  var SIMULADO_QUEUE_MAX_ATTEMPTS = 10;
  function normalizeFilterText(str) {
    return String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }
  function normalizeCourseIndexKey(str) {
    return normalizeFilterText(str).replace(/[-–—:|/]+/g, " ").replace(/\s+/g, " ").trim();
  }

  // extensao-src/content/simuladosHelper.js
  function buildSimuladoKey(sim) {
    if (!sim || typeof sim !== "object") return "";
    if (sim.caveiraId) return String(sim.caveiraId);
    const titlePart = normalizeCourseIndexKey(sim.title || "").slice(0, 48);
    return titlePart ? `sim_title_${titlePart}` : `sim_${sim.data || "sem_data"}`;
  }
  function pruneAndNormalizeQueue(rawQueue, now = Date.now()) {
    const rawItems = Array.isArray(rawQueue?.items) ? rawQueue.items : Array.isArray(rawQueue?.simulados) ? rawQueue.simulados.map((simulado) => ({
      caveiraId: buildSimuladoKey(simulado),
      simulado,
      savedAt: Number(rawQueue.savedAt) || now,
      attempts: 0,
      lastAttemptAt: 0,
      status: "saved"
    })) : [];
    const deduped = /* @__PURE__ */ new Map();
    for (const item of rawItems) {
      if (!item || !item.simulado) continue;
      const savedAt = Number(item.savedAt) || now;
      if (now - savedAt > SIMULADO_QUEUE_TTL_MS) continue;
      const key = String(item.caveiraId || buildSimuladoKey(item.simulado));
      if (!key) continue;
      const prev = deduped.get(key);
      if (!prev || savedAt >= prev.savedAt) {
        deduped.set(key, {
          caveiraId: key,
          simulado: { ...item.simulado, caveiraId: item.simulado.caveiraId || key },
          savedAt,
          attempts: Number(item.attempts) || 0,
          lastAttemptAt: Number(item.lastAttemptAt) || 0,
          status: item.status || "saved"
        });
      }
    }
    return {
      items: Array.from(deduped.values()),
      lastStatus: rawQueue?.lastStatus || (deduped.size > 0 ? "saved" : "idle"),
      lastDeliveryId: rawQueue?.lastDeliveryId || null,
      lastConfirmedAt: Number(rawQueue?.lastConfirmedAt) || 0,
      lastConfirmedCount: Number(rawQueue?.lastConfirmedCount) || 0,
      lastConfirmedIds: Array.isArray(rawQueue?.lastConfirmedIds) ? rawQueue.lastConfirmedIds : [],
      lastError: rawQueue?.lastError || null,
      updatedAt: Number(rawQueue?.updatedAt) || now
    };
  }
  function enqueueSimuladosIntoQueue(prevQueue, simulados = [], now = Date.now()) {
    const base = pruneAndNormalizeQueue(prevQueue, now);
    const byKey = new Map(base.items.map((it) => [it.caveiraId, it]));
    (Array.isArray(simulados) ? simulados : []).forEach((sim) => {
      if (!sim || typeof sim !== "object") return;
      const key = buildSimuladoKey(sim);
      if (!key) return;
      byKey.set(key, {
        caveiraId: key,
        simulado: { ...sim, caveiraId: sim.caveiraId || key },
        savedAt: now,
        attempts: 0,
        lastAttemptAt: 0,
        status: "saved"
      });
    });
    return {
      ...base,
      items: Array.from(byKey.values()),
      lastStatus: byKey.size > 0 ? "saved" : base.lastStatus,
      lastError: null,
      updatedAt: now
    };
  }

  // extensao-src/entries/qg_bridge.entry.js
  (function() {
    try {
      window.dispatchEvent(new CustomEvent("qg-bridge-teardown"));
    } catch (_) {
    }
    console.log("💀 [QG Bridge] Inicializado na aplicação web.");
    const STORAGE_KEY = "qg_caveira_questions";
    const SESSION_KEY = "qg_caveira_session";
    const ACTIVE_USER_KEY = "qg_active_user_id";
    const ACTIVE_USER_LABEL_KEY = "qg_active_user_label";
    const USER_BUCKETS_KEY = "qg_caveira_user_buckets";
    const GOAL_KEY = "qg_caveira_daily_goal";
    const PENDING_FILTER_KEY = "qg_pending_caveira_filter";
    const COURSE_INDEX_CACHE_KEY = "qg_caveira_course_index_cache";
    const FILTER_ID_MEMORY_KEY = "qg_caveira_filter_id_memory_v1";
    const FILTER_MEMORY_CLOUD_KEY = "qg_filter_memory_cloud";
    const TODAY_MISSION_KEY = "qg_today_mission";
    const SUBJECT_SPEEDS_KEY = "qg_subject_speeds";
    const MODULE_SPEEDS_KEY = "qg_module_speeds";
    const PENDING_CATALOG_KEY = "qg_pending_course_catalog";
    const PENDING_SIMULADOS_KEY = "qg_pending_simulados_import";
    const PENDING_PDF_KEY = "qg_pending_pdf_study";
    const REMINDER_STATE_KEY = "qg_reminder_state";
    const DISMISSED_MISSIONS_KEY = "qg_dismissed_mission_ids";
    const CROSS_USER_VOLATILE_KEYS = [
      ACTIVE_MISSION_KEY,
      TODAY_MISSION_KEY,
      SUBJECT_SPEEDS_KEY,
      MODULE_SPEEDS_KEY,
      PERFORMANCE_SNAPSHOT_KEY,
      PENDING_FILTER_KEY,
      LAST_FILTER_DIAG_KEY,
      PENDING_CATALOG_KEY,
      PENDING_SIMULADOS_KEY,
      PENDING_SIMULADOS_QUEUE_KEY,
      PENDING_PDF_KEY,
      FILTER_MEMORY_CLOUD_KEY,
      REMINDER_STATE_KEY,
      DISMISSED_MISSIONS_KEY,
      COURSE_VIDEO_INDEX_SYNC_KEY,
      PENDING_MIRROR_PROOF_KEY,
      "qg_pending_course_completion"
    ];
    const MAX_BUCKET_QUESTIONS = 1500;
    const ALLOWED_WEB_HOSTS = /* @__PURE__ */ new Set(["blk002.github.io", "localhost", "127.0.0.1"]);
    const SIM_ACK_TIMEOUT_MS = 5e3;
    const SIM_BACKOFF_DELAYS_MS = [5e3, 15e3, 45e3];
    let suppressFilterEchoUntil = 0;
    let suppressMissionEchoUntil = 0;
    let lastMissionBridgeSig = "";
    let handleStorageChangedRef = null;
    let isBridgeDestroyed = false;
    function getMissionTs(m) {
      if (!m || typeof m !== "object") return 0;
      return Math.max(Number(m.updatedAt) || 0, Number(m.startedAt) || 0);
    }
    function isMissionNewer(candidate, current) {
      if (!candidate || !candidate.id) return false;
      if (!current || !current.id) return true;
      if (String(candidate.id) === String(current.id)) return false;
      const candTs = getMissionTs(candidate);
      const curTs = getMissionTs(current);
      if (candTs !== curTs) return candTs > curTs;
      const candStart = Number(candidate.startedAt) || 0;
      const curStart = Number(current.startedAt) || 0;
      if (candStart !== curStart) return candStart > curStart;
      return String(candidate.id) > String(current.id);
    }
    function getMissionSig(m) {
      if (!m || !m.id) return "";
      const answered = Array.isArray(m.answeredQuestionIds) ? Array.from(new Set(m.answeredQuestionIds.map(String))).sort().join(",") : "";
      const diffs = Array.isArray(m.activeDifficultyIds) ? Array.from(new Set(m.activeDifficultyIds.map(Number).filter(Number.isFinite))).sort((a, b) => a - b).join(",") : "";
      return [
        String(m.id),
        m.status || "active",
        Number(m.hits) || 0,
        Number(m.errors) || 0,
        answered,
        diffs,
        Number(m.targetCount) || 0
      ].join("|");
    }
    let cachedActiveUserId = null;
    let bucketSwitchPromise = Promise.resolve();
    let lastSyncPayloadJson = "";
    let lastSyncPayloadTime = 0;
    let pendingSimAckTimer = null;
    let pendingSimBackoffTimer = null;
    let activeSimDelivery = null;
    let autoBackoffIndex = 0;
    function getTargetOrigin() {
      try {
        return window.location.origin;
      } catch (_) {
        return "https://blk002.github.io";
      }
    }
    function isValidWindowEvent(event) {
      try {
        return Boolean(
          event && event.source === window && event.origin === window.location.origin && ALLOWED_WEB_HOSTS.has(window.location.hostname)
        );
      } catch (_) {
        return false;
      }
    }
    function compactQuestionsForStorage(questions, maxItems = MAX_BUCKET_QUESTIONS) {
      if (!Array.isArray(questions)) return [];
      return questions.slice(0, maxItems).map((q, idx) => {
        if (!q || idx < 150) return q;
        const compacted = { ...q };
        if (typeof compacted.content === "string" && compacted.content.length > 2e3) {
          compacted.content = `${compacted.content.slice(0, 1999)}…`;
        }
        if (typeof compacted.supportingContent === "string" && compacted.supportingContent.length > 3e3) {
          compacted.supportingContent = `${compacted.supportingContent.slice(0, 2999)}…`;
        }
        if (typeof compacted.teacherComment === "string" && compacted.teacherComment.length > 4e3) {
          compacted.teacherComment = `${compacted.teacherComment.slice(0, 3999)}…`;
        }
        if (Array.isArray(compacted.alternatives) && compacted.alternatives.length > 6) {
          compacted.alternatives = compacted.alternatives.slice(0, 6);
        }
        return compacted;
      });
    }
    function postSyncUpdate(questions, userId, extra = {}) {
      if (isBridgeDestroyed || !Array.isArray(questions) || !userId) return;
      const scopedQuestions = questions.filter((q) => q && q.ownerUserId === userId);
      const now = Date.now();
      let payloadJson = "";
      try {
        payloadJson = JSON.stringify({ userId, scopedQuestions, extra });
      } catch (_) {
        payloadJson = `${userId}:${scopedQuestions.length}`;
      }
      if (payloadJson === lastSyncPayloadJson && now - lastSyncPayloadTime < 800) {
        return;
      }
      lastSyncPayloadJson = payloadJson;
      lastSyncPayloadTime = now;
      window.postMessage({
        source: "QG_CAVEIRA_EXTENSION",
        type: "SYNC_UPDATE",
        payload: {
          questions: scopedQuestions,
          userId,
          ...extra.session ? { session: normalizeSession(extra.session) } : {},
          ...extra.dailyGoal ? { dailyGoal: Number(extra.dailyGoal) || 50 } : {}
        }
      }, getTargetOrigin());
    }
    function getTodaySessionDate() {
      const now = /* @__PURE__ */ new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, "0");
      const d = String(now.getDate()).padStart(2, "0");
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
        errors: Number(rawSession.errors) || 0
      };
    }
    document.documentElement.setAttribute("data-qg-caveira-extension-installed", "true");
    try {
      const extVer = chrome.runtime?.getManifest?.()?.version || "3.9.2";
      document.documentElement.setAttribute("data-qg-caveira-extension-version", extVer);
    } catch (_) {
    }
    window.postMessage({ source: "QG_CAVEIRA_EXTENSION", type: "EXTENSION_DETECTED" }, getTargetOrigin());
    let hasWebAppReadySignal = false;
    function deliverCourseIndexCache(explicitCache = null) {
      if (isBridgeDestroyed || !isExtensionContextValid()) return;
      if (explicitCache && typeof explicitCache === "object") {
        window.postMessage({
          source: "QG_CAVEIRA_EXTENSION",
          type: "COURSE_INDEX_SYNC",
          payload: explicitCache
        }, getTargetOrigin());
        return;
      }
      try {
        chrome.storage.local.get([COURSE_INDEX_CACHE_KEY, "qg_pending_course_completion"], (res) => {
          if (chrome.runtime.lastError || isBridgeDestroyed) return;
          const cache = res?.[COURSE_INDEX_CACHE_KEY];
          if (cache && typeof cache === "object") {
            window.postMessage({
              source: "QG_CAVEIRA_EXTENSION",
              type: "COURSE_INDEX_SYNC",
              payload: cache
            }, getTargetOrigin());
          }
          if (hasWebAppReadySignal) {
            const pendingCourse = res?.qg_pending_course_completion;
            if (pendingCourse && pendingCourse.requestedAt && Date.now() - pendingCourse.requestedAt < 12e4) {
              chrome.storage.local.remove(["qg_pending_course_completion"]).catch(() => {
              });
              setTimeout(() => {
                if (!isBridgeDestroyed) {
                  window.postMessage({
                    source: "QG_CAVEIRA_EXTENSION",
                    type: "COURSE_LESSON_COMPLETE_REQUEST",
                    payload: pendingCourse
                  }, getTargetOrigin());
                }
              }, 300);
            }
          }
        });
      } catch (_) {
      }
    }
    deliverCourseIndexCache();
    function clearSimTimers() {
      if (pendingSimAckTimer) {
        clearTimeout(pendingSimAckTimer);
        pendingSimAckTimer = null;
      }
      if (pendingSimBackoffTimer) {
        clearTimeout(pendingSimBackoffTimer);
        pendingSimBackoffTimer = null;
      }
    }
    function acknowledgeSimuladosDelivery(payload = {}) {
      clearSimTimers();
      autoBackoffIndex = 0;
      const rawIds = Array.isArray(payload.ids) ? payload.ids.map(String).filter(Boolean) : [];
      const ackedSet = new Set(rawIds);
      if (ackedSet.size === 0 && activeSimDelivery && (!payload.deliveryId || payload.deliveryId === activeSimDelivery.deliveryId)) {
        activeSimDelivery.keys.forEach((k) => ackedSet.add(String(k)));
      }
      activeSimDelivery = null;
      if (!isExtensionContextValid()) return;
      try {
        chrome.storage.local.get([PENDING_SIMULADOS_QUEUE_KEY, PENDING_SIMULADOS_KEY], (res) => {
          if (chrome.runtime.lastError || isBridgeDestroyed) return;
          let queue = pruneAndNormalizeQueue(res?.[PENDING_SIMULADOS_QUEUE_KEY]);
          const beforeCount = queue.items.length;
          const remaining = ackedSet.size > 0 ? queue.items.filter((it) => !ackedSet.has(String(it.caveiraId)) && !ackedSet.has(String(buildSimuladoKey(it.simulado)))) : [];
          const confirmedCount = Math.max(0, beforeCount - remaining.length) || ackedSet.size;
          const nextQueue = {
            ...queue,
            items: remaining,
            lastStatus: "confirmed",
            lastConfirmedAt: Date.now(),
            lastConfirmedCount: confirmedCount,
            lastConfirmedIds: Array.from(ackedSet),
            lastError: null,
            updatedAt: Date.now()
          };
          chrome.storage.local.set({ [PENDING_SIMULADOS_QUEUE_KEY]: nextQueue }, () => {
            chrome.storage.local.remove([PENDING_SIMULADOS_KEY]);
          });
        });
      } catch (_) {
      }
    }
    function deliverPendingQgEvents(activeUserId, { forceRetry = false } = {}) {
      if (isBridgeDestroyed || !isExtensionContextValid() || !activeUserId) return;
      try {
        chrome.storage.local.get(
          [PENDING_CATALOG_KEY, PENDING_SIMULADOS_KEY, PENDING_SIMULADOS_QUEUE_KEY, PENDING_PDF_KEY, FILTER_ID_MEMORY_KEY, PERFORMANCE_SNAPSHOT_KEY, ACTIVE_MISSION_KEY],
          (res) => {
            if (chrome.runtime.lastError || isBridgeDestroyed) return;
            const keysToRemove = [];
            const catalog = res?.[PENDING_CATALOG_KEY];
            if (hasWebAppReadySignal && catalog && typeof catalog === "object" && Array.isArray(catalog.modules)) {
              keysToRemove.push(PENDING_CATALOG_KEY);
              window.postMessage({
                source: "QG_CAVEIRA_EXTENSION",
                type: "COURSE_CATALOG_SYNC",
                payload: { ...catalog, userId: activeUserId }
              }, getTargetOrigin());
            }
            let simQueue = pruneAndNormalizeQueue(res?.[PENDING_SIMULADOS_QUEUE_KEY]);
            const legacyImport = res?.[PENDING_SIMULADOS_KEY];
            let legacyMerged = false;
            if (legacyImport && Array.isArray(legacyImport.simulados) && legacyImport.simulados.length > 0) {
              simQueue = enqueueSimuladosIntoQueue(simQueue, legacyImport.simulados);
              legacyMerged = true;
              keysToRemove.push(PENDING_SIMULADOS_KEY);
            }
            if (forceRetry) {
              autoBackoffIndex = 0;
              simQueue = {
                ...simQueue,
                items: simQueue.items.map((it) => ({ ...it, attempts: 0, status: "saved" }))
              };
            }
            const eligibleItems = simQueue.items.filter((it) => Number(it.attempts || 0) < SIMULADO_QUEUE_MAX_ATTEMPTS);
            if (eligibleItems.length > 0 && (!activeSimDelivery || forceRetry)) {
              const deliveryId = `dlv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
              const deliveryKeys = eligibleItems.map((it) => it.caveiraId);
              const updatedQueue = {
                ...simQueue,
                lastStatus: "sending",
                lastDeliveryId: deliveryId,
                updatedAt: Date.now()
              };
              chrome.storage.local.set({ [PENDING_SIMULADOS_QUEUE_KEY]: updatedQueue }, () => {
                if (!chrome.runtime?.lastError && keysToRemove.includes(PENDING_SIMULADOS_KEY)) {
                  chrome.storage.local.remove([PENDING_SIMULADOS_KEY]).catch(() => {
                  });
                }
              });
              activeSimDelivery = { deliveryId, keys: deliveryKeys, sentAt: Date.now() };
              window.postMessage({
                source: "QG_CAVEIRA_EXTENSION",
                type: "SIMULADOS_IMPORT",
                payload: {
                  simulados: eligibleItems.map((it) => it.simulado),
                  userId: activeUserId,
                  deliveryId
                }
              }, getTargetOrigin());
              if (pendingSimAckTimer) clearTimeout(pendingSimAckTimer);
              pendingSimAckTimer = setTimeout(() => {
                pendingSimAckTimer = null;
                if (isBridgeDestroyed || !activeSimDelivery || activeSimDelivery.deliveryId !== deliveryId) return;
                activeSimDelivery = null;
                chrome.storage.local.get([PENDING_SIMULADOS_QUEUE_KEY], (qRes) => {
                  if (chrome.runtime.lastError || isBridgeDestroyed) return;
                  const cur = pruneAndNormalizeQueue(qRes?.[PENDING_SIMULADOS_QUEUE_KEY]);
                  const nowMs = Date.now();
                  const sentKeySet = new Set(deliveryKeys);
                  const nextItems = cur.items.map((it) => {
                    if (!sentKeySet.has(it.caveiraId)) return it;
                    const nextAttempts = Number(it.attempts || 0) + 1;
                    return {
                      ...it,
                      attempts: nextAttempts,
                      lastAttemptAt: nowMs,
                      status: nextAttempts >= SIMULADO_QUEUE_MAX_ATTEMPTS ? "failed" : "waiting_qg"
                    };
                  });
                  const hasMoreEligible = nextItems.some((it) => Number(it.attempts || 0) < SIMULADO_QUEUE_MAX_ATTEMPTS);
                  chrome.storage.local.set({
                    [PENDING_SIMULADOS_QUEUE_KEY]: {
                      ...cur,
                      items: nextItems,
                      lastStatus: hasMoreEligible ? "waiting_qg" : "failed",
                      lastError: "Sem ACK do site QG no tempo limite",
                      updatedAt: nowMs
                    }
                  });
                  if (hasMoreEligible && autoBackoffIndex < SIM_BACKOFF_DELAYS_MS.length) {
                    const delayMs = SIM_BACKOFF_DELAYS_MS[autoBackoffIndex++];
                    pendingSimBackoffTimer = setTimeout(() => {
                      pendingSimBackoffTimer = null;
                      if (!isBridgeDestroyed && cachedActiveUserId) {
                        deliverPendingQgEvents(cachedActiveUserId);
                      }
                    }, delayMs);
                  }
                });
              }, SIM_ACK_TIMEOUT_MS);
            } else if (legacyMerged) {
              chrome.storage.local.set({ [PENDING_SIMULADOS_QUEUE_KEY]: { ...simQueue, updatedAt: Date.now() } }, () => {
                if (!chrome.runtime?.lastError) {
                  chrome.storage.local.remove([PENDING_SIMULADOS_KEY]).catch(() => {
                  });
                }
              });
            }
            const pendingPdf = res?.[PENDING_PDF_KEY];
            if (hasWebAppReadySignal && Array.isArray(pendingPdf) && pendingPdf.length > 0) {
              keysToRemove.push(PENDING_PDF_KEY);
              pendingPdf.forEach((pdfEntry) => {
                if (pdfEntry) {
                  window.postMessage({
                    source: "QG_CAVEIRA_EXTENSION",
                    type: "PDF_STUDY_LOG",
                    payload: { ...pdfEntry, userId: activeUserId }
                  }, getTargetOrigin());
                }
              });
            } else if (hasWebAppReadySignal && pendingPdf && typeof pendingPdf === "object" && pendingPdf.minutes) {
              keysToRemove.push(PENDING_PDF_KEY);
              window.postMessage({
                source: "QG_CAVEIRA_EXTENSION",
                type: "PDF_STUDY_LOG",
                payload: { ...pendingPdf, userId: activeUserId }
              }, getTargetOrigin());
            }
            const storedMission = res?.[ACTIVE_MISSION_KEY];
            if (hasWebAppReadySignal && storedMission && storedMission.id && !storedMission.finalizedInQg) {
              window.postMessage({
                source: "QG_CAVEIRA_EXTENSION",
                type: "MISSION_PROGRESS_SYNC",
                payload: { mission: storedMission, userId: activeUserId }
              }, getTargetOrigin());
            }
            const immediateKeys = keysToRemove.filter((k) => k !== PENDING_SIMULADOS_KEY);
            if (immediateKeys.length > 0) {
              chrome.storage.local.remove(immediateKeys).catch(() => {
              });
            }
            const filterMem = res?.[FILTER_ID_MEMORY_KEY];
            if (filterMem && typeof filterMem === "object" && Object.keys(filterMem).length > 0) {
              window.postMessage({
                source: "QG_CAVEIRA_EXTENSION",
                type: "FILTER_MEMORY_SYNC",
                payload: { memory: filterMem, userId: activeUserId }
              }, getTargetOrigin());
            }
            const perfSnap = res?.[PERFORMANCE_SNAPSHOT_KEY];
            if (perfSnap && typeof perfSnap === "object" && perfSnap.subjectsAndTopicsPerformance) {
              window.postMessage({
                source: "QG_CAVEIRA_EXTENSION",
                type: "PERFORMANCE_SNAPSHOT_SYNC",
                payload: { ...perfSnap, userId: activeUserId }
              }, getTargetOrigin());
            }
          }
        );
      } catch (_) {
      }
    }
    function isExtensionContextValid() {
      try {
        return !isBridgeDestroyed && Boolean(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local);
      } catch (_) {
        return false;
      }
    }
    if ("caches" in window) {
      caches.keys().then((names) => {
        const staleCaches = names.filter((n) => {
          if (!n.startsWith("qg-prf-cache-v")) return false;
          const ver = parseInt(n.replace("qg-prf-cache-v", ""), 10);
          return Number.isFinite(ver) && ver < 50;
        });
        if (staleCaches.length > 0) {
          Promise.all(staleCaches.map((n) => caches.delete(n))).then(() => {
            if ("serviceWorker" in navigator) {
              navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.update()));
            }
            if (!sessionStorage.getItem("qg_sw_purged_v50")) {
              sessionStorage.setItem("qg_sw_purged_v50", "true");
              window.location.reload();
            }
          });
        }
      }).catch(() => {
      });
    }
    function switchUserBucket(nextUserId, callback, nextUserLabel = "") {
      if (!isExtensionContextValid()) return;
      try {
        chrome.storage.local.get([ACTIVE_USER_KEY, ACTIVE_USER_LABEL_KEY, STORAGE_KEY, SESSION_KEY, USER_BUCKETS_KEY, GOAL_KEY], (res) => {
          if (chrome.runtime.lastError || isBridgeDestroyed) return;
          const prevUserId = res?.[ACTIVE_USER_KEY] || null;
          const prevUserLabel = res?.[ACTIVE_USER_LABEL_KEY] || "";
          const prevDailyGoal = Number(res?.[GOAL_KEY]) || 50;
          const currentQuestions = Array.isArray(res?.[STORAGE_KEY]) ? res[STORAGE_KEY] : [];
          const currentSession = normalizeSession(res?.[SESSION_KEY]);
          const buckets = res?.[USER_BUCKETS_KEY] && typeof res[USER_BUCKETS_KEY] === "object" ? { ...res[USER_BUCKETS_KEY] } : {};
          if (!nextUserId) {
            if (prevUserId) {
              buckets[prevUserId] = {
                questions: compactQuestionsForStorage(
                  currentQuestions.filter((q) => q && q.ownerUserId === prevUserId).map((q) => ({ ...q, ownerUserId: prevUserId }))
                ),
                session: currentSession,
                dailyGoal: prevDailyGoal,
                userLabel: prevUserLabel || buckets[prevUserId]?.userLabel || ""
              };
            }
            const emptySession = normalizeSession(null);
            cachedActiveUserId = null;
            hasWebAppReadySignal = false;
            lastMissionBridgeSig = "";
            lastSyncPayloadJson = "";
            clearSimTimers();
            activeSimDelivery = null;
            chrome.storage.local.set({
              [STORAGE_KEY]: [],
              [SESSION_KEY]: emptySession,
              [ACTIVE_USER_KEY]: null,
              [ACTIVE_USER_LABEL_KEY]: "",
              [GOAL_KEY]: 50,
              [USER_BUCKETS_KEY]: buckets
            }, () => {
              chrome.storage.local.remove(CROSS_USER_VOLATILE_KEYS, () => {
                const finishSignOut = () => {
                  if (chrome.runtime && chrome.runtime.sendMessage) {
                    chrome.runtime.sendMessage({ type: "UPDATE_BADGE_ONLY", payload: { session: emptySession } }).catch(() => {
                    });
                  }
                  if (callback) callback({ userId: null, questions: [], session: emptySession });
                };
                if (chrome.runtime && chrome.runtime.sendMessage) {
                  chrome.runtime.sendMessage({ type: "CLEAR_CLOUD_AUTH" }, () => {
                    void chrome.runtime?.lastError;
                    finishSignOut();
                  });
                } else {
                  finishSignOut();
                }
              });
            });
            return;
          }
          if (prevUserId === nextUserId) {
            cachedActiveUserId = nextUserId;
            const resolvedLabel = nextUserLabel || prevUserLabel || buckets[nextUserId]?.userLabel || "";
            let changed = resolvedLabel !== prevUserLabel;
            const cleanQuestions = compactQuestionsForStorage(currentQuestions.filter((q) => {
              if (!q || q.ownerUserId !== nextUserId) {
                changed = true;
                return false;
              }
              return true;
            }));
            if (changed) {
              chrome.storage.local.set({
                [STORAGE_KEY]: cleanQuestions,
                ...resolvedLabel ? { [ACTIVE_USER_LABEL_KEY]: resolvedLabel } : {}
              }, () => {
                if (callback) callback({ userId: nextUserId, questions: cleanQuestions, session: currentSession });
              });
            } else if (callback) {
              callback({ userId: nextUserId, questions: cleanQuestions, session: currentSession });
            }
            return;
          }
          if (prevUserId && prevUserId !== nextUserId) {
            buckets[prevUserId] = {
              questions: compactQuestionsForStorage(
                currentQuestions.filter((q) => q && q.ownerUserId === prevUserId).map((q) => ({ ...q, ownerUserId: prevUserId }))
              ),
              session: currentSession,
              dailyGoal: prevDailyGoal,
              userLabel: prevUserLabel || buckets[prevUserId]?.userLabel || ""
            };
            const targetBucket = buckets[nextUserId] || {};
            const nextQuestions = compactQuestionsForStorage(
              (Array.isArray(targetBucket.questions) ? targetBucket.questions : []).filter((q) => q && q.ownerUserId === nextUserId).map((q) => ({ ...q, ownerUserId: nextUserId }))
            );
            const nextSession = normalizeSession(targetBucket.session);
            const nextGoal = Number(targetBucket.dailyGoal) || 50;
            const nextLabel = nextUserLabel || targetBucket.userLabel || "";
            cachedActiveUserId = nextUserId;
            lastMissionBridgeSig = "";
            lastSyncPayloadJson = "";
            clearSimTimers();
            activeSimDelivery = null;
            chrome.storage.local.set({
              [STORAGE_KEY]: nextQuestions,
              [SESSION_KEY]: nextSession,
              [ACTIVE_USER_KEY]: nextUserId,
              [ACTIVE_USER_LABEL_KEY]: nextLabel,
              [GOAL_KEY]: nextGoal,
              [USER_BUCKETS_KEY]: buckets
            }, () => {
              chrome.storage.local.remove(CROSS_USER_VOLATILE_KEYS, () => {
                if (chrome.runtime && chrome.runtime.sendMessage) {
                  chrome.runtime.sendMessage({ type: "CLEAR_CLOUD_AUTH", payload: { onlyIfUserIdNot: nextUserId } }).catch(() => {
                  });
                  chrome.runtime.sendMessage({ type: "UPDATE_BADGE_ONLY", payload: { session: nextSession } }).catch(() => {
                  });
                }
                if (callback) callback({ userId: nextUserId, questions: nextQuestions, session: nextSession });
              });
            });
            return;
          }
          const foreignQuestions = currentQuestions.filter((q) => q && q.ownerUserId && q.ownerUserId !== nextUserId);
          foreignQuestions.forEach((q) => {
            const owner = q.ownerUserId;
            const prevOwnerBucket = buckets[owner] || { questions: [], session: normalizeSession(null) };
            const ownerMap = /* @__PURE__ */ new Map();
            (prevOwnerBucket.questions || []).forEach((item) => {
              if (item?.id) ownerMap.set(item.id, item);
            });
            if (q.id) ownerMap.set(q.id, q);
            buckets[owner] = { ...prevOwnerBucket, questions: compactQuestionsForStorage(Array.from(ownerMap.values())) };
          });
          const ownQuestions = currentQuestions.filter((q) => q && q.ownerUserId === nextUserId);
          const existingBucket = buckets[nextUserId] || {};
          const mergedMap = /* @__PURE__ */ new Map();
          (Array.isArray(existingBucket.questions) ? existingBucket.questions : []).filter((q) => q && q.ownerUserId === nextUserId).forEach((q) => {
            if (q?.id) mergedMap.set(q.id, { ...q, ownerUserId: nextUserId });
          });
          ownQuestions.forEach((q) => {
            if (q?.id) mergedMap.set(q.id, { ...mergedMap.get(q.id) || {}, ...q, ownerUserId: nextUserId });
          });
          const finalQuestions = compactQuestionsForStorage(Array.from(mergedMap.values()));
          const finalSession = existingBucket.session ? normalizeSession(existingBucket.session) : normalizeSession(null);
          const finalGoal = Number(existingBucket.dailyGoal) || 50;
          const finalLabel = nextUserLabel || existingBucket.userLabel || "";
          cachedActiveUserId = nextUserId;
          lastMissionBridgeSig = "";
          lastSyncPayloadJson = "";
          clearSimTimers();
          activeSimDelivery = null;
          chrome.storage.local.set({
            [STORAGE_KEY]: finalQuestions,
            [SESSION_KEY]: finalSession,
            [ACTIVE_USER_KEY]: nextUserId,
            [ACTIVE_USER_LABEL_KEY]: finalLabel,
            [GOAL_KEY]: finalGoal,
            [USER_BUCKETS_KEY]: buckets
          }, () => {
            chrome.storage.local.remove(CROSS_USER_VOLATILE_KEYS, () => {
              if (chrome.runtime && chrome.runtime.sendMessage) {
                chrome.runtime.sendMessage({ type: "CLEAR_CLOUD_AUTH", payload: { onlyIfUserIdNot: nextUserId } }).catch(() => {
                });
                if (finalQuestions.length > 0) {
                  chrome.runtime.sendMessage({
                    type: "DB_BULK_UPSERT_QUESTIONS",
                    payload: { questions: finalQuestions, enqueueOutbox: false }
                  }).catch(() => {
                  });
                }
                chrome.runtime.sendMessage({ type: "UPDATE_BADGE_ONLY", payload: { session: finalSession } }).catch(() => {
                });
              }
              if (callback) callback({ userId: nextUserId, questions: finalQuestions, session: finalSession });
            });
          });
        });
      } catch (_) {
      }
    }
    function deliverDataForActiveUser(activeUserId) {
      if (!isExtensionContextValid() || !activeUserId) return;
      const postFilteredResponse = (rawQuestions, rawSession, rawGoal) => {
        if (isBridgeDestroyed) return;
        const scoped = (Array.isArray(rawQuestions) ? rawQuestions : []).filter(
          (q) => q && q.ownerUserId === activeUserId
        );
        window.postMessage({
          source: "QG_CAVEIRA_EXTENSION",
          type: "CAVEIRA_DATA_RESPONSE",
          payload: {
            userId: activeUserId,
            questions: scoped,
            session: normalizeSession(rawSession),
            dailyGoal: Number(rawGoal) || 50
          }
        }, getTargetOrigin());
      };
      try {
        deliverPendingQgEvents(activeUserId);
        if (chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ type: "GET_CAVEIRA_QUESTIONS" }, (response) => {
            if (!chrome.runtime.lastError && response && Array.isArray(response.questions)) {
              postFilteredResponse(response.questions, response.session, response.dailyGoal);
            } else {
              chrome.storage.local.get([STORAGE_KEY, SESSION_KEY, GOAL_KEY], (res) => {
                if (chrome.runtime.lastError) return;
                postFilteredResponse(res?.[STORAGE_KEY], res?.[SESSION_KEY], res?.[GOAL_KEY]);
              });
            }
          });
        } else {
          chrome.storage.local.get([STORAGE_KEY, SESSION_KEY, GOAL_KEY], (res) => {
            if (chrome.runtime.lastError) return;
            postFilteredResponse(res?.[STORAGE_KEY], res?.[SESSION_KEY], res?.[GOAL_KEY]);
          });
        }
      } catch (_) {
      }
    }
    function sendStoredData(requestedUserId = null) {
      if (!isExtensionContextValid()) return;
      deliverCourseIndexCache();
      if (requestedUserId) {
        switchUserBucket(requestedUserId, ({ userId }) => {
          if (userId) deliverDataForActiveUser(userId);
        });
        return;
      }
      if (cachedActiveUserId) {
        deliverDataForActiveUser(cachedActiveUserId);
        return;
      }
      try {
        chrome.storage.local.get([ACTIVE_USER_KEY], (res) => {
          if (chrome.runtime.lastError || isBridgeDestroyed) return;
          const storedUserId = res?.[ACTIVE_USER_KEY] || null;
          if (storedUserId) {
            cachedActiveUserId = storedUserId;
            deliverDataForActiveUser(storedUserId);
          }
        });
      } catch (_) {
      }
    }
    function handleFocus() {
      if (isBridgeDestroyed) return;
      sendStoredData();
    }
    function handleVisibilityChange() {
      if (isBridgeDestroyed) return;
      if (document.visibilityState === "visible") {
        sendStoredData();
      }
    }
    function handleWindowMessage(event) {
      if (isBridgeDestroyed || !isExtensionContextValid()) return;
      if (!isValidWindowEvent(event)) return;
      if (event.data && event.data.source === "QG_WEB_APP") {
        if (event.data.type === "SIMULADOS_IMPORT_ACK" && event.data.payload) {
          acknowledgeSimuladosDelivery(event.data.payload);
          return;
        }
        if (event.data.type === "SET_ACTIVE_USER") {
          hasWebAppReadySignal = true;
          const nextUserId = event.data.payload?.userId || null;
          const nextUserLabel = event.data.payload?.userLabel || event.data.payload?.userEmail || "";
          cachedActiveUserId = nextUserId;
          deliverCourseIndexCache();
          bucketSwitchPromise = bucketSwitchPromise.then(
            () => new Promise((resolve) => {
              switchUserBucket(
                nextUserId,
                ({ userId }) => {
                  if (userId) deliverDataForActiveUser(userId);
                  resolve();
                },
                nextUserLabel
              );
            })
          ).catch(() => {
          });
        }
        if (event.data.type === "USER_SIGNED_OUT") {
          cachedActiveUserId = null;
          hasWebAppReadySignal = false;
          bucketSwitchPromise = bucketSwitchPromise.then(
            () => new Promise((resolve) => {
              switchUserBucket(null, () => {
                if (!isBridgeDestroyed) {
                  window.postMessage(
                    {
                      source: "QG_CAVEIRA_EXTENSION",
                      type: "USER_SIGNED_OUT_ACK"
                    },
                    getTargetOrigin()
                  );
                }
                resolve();
              });
            })
          ).catch(() => {
          });
        }
        if (event.data.type === "QG_PRF_SYNC_CLOUD_CREDS" && event.data.payload?.userId) {
          const credsPayload = { ...event.data.payload, updatedAt: Date.now() };
          if (cachedActiveUserId && credsPayload.userId !== cachedActiveUserId) return;
          bucketSwitchPromise.then(() => {
            if (isBridgeDestroyed || cachedActiveUserId && credsPayload.userId !== cachedActiveUserId) return;
            try {
              chrome.runtime?.sendMessage?.({
                type: "SET_CLOUD_AUTH",
                payload: credsPayload
              }).catch(() => {
              });
            } catch (_) {
            }
          });
        }
        if (event.data.type === "QG_PRF_SYNC_REMINDER_STATE" && event.data.payload) {
          const reminderPayload = { ...event.data.payload, updatedAt: Date.now() };
          bucketSwitchPromise.then(() => {
            if (isBridgeDestroyed || !cachedActiveUserId) return;
            try {
              chrome.storage.local.set({ [REMINDER_STATE_KEY]: reminderPayload });
            } catch (_) {
            }
          });
        }
        if (event.data.type === "FETCH_CAVEIRA_DATA") {
          hasWebAppReadySignal = true;
          const reqUid = event.data.payload?.userId || null;
          bucketSwitchPromise.then(() => {
            if (!isBridgeDestroyed) sendStoredData(reqUid);
          });
        }
        if (event.data.type === "QG_PRF_SYNC_TODAY_MISSION" && event.data.payload) {
          const todayMissionPayload = event.data.payload;
          bucketSwitchPromise.then(() => {
            if (isBridgeDestroyed || !cachedActiveUserId) return;
            try {
              chrome.storage.local.set({ [TODAY_MISSION_KEY]: todayMissionPayload });
            } catch (_) {
            }
          });
        }
        if (event.data.type === "QG_PRF_SYNC_SUBJECT_SPEEDS" && event.data.payload?.speeds) {
          const speedsPayload = event.data.payload.speeds;
          const moduleSpeedsPayload = event.data.payload.moduleSpeeds && typeof event.data.payload.moduleSpeeds === "object" ? event.data.payload.moduleSpeeds : {};
          bucketSwitchPromise.then(() => {
            if (isBridgeDestroyed || !cachedActiveUserId) return;
            try {
              chrome.storage.local.set({
                [SUBJECT_SPEEDS_KEY]: speedsPayload,
                [MODULE_SPEEDS_KEY]: moduleSpeedsPayload
              });
            } catch (_) {
            }
          });
        }
        if (event.data.type === "QG_PRF_SYNC_COURSE_VIDEO_INDEX" && event.data.payload?.index) {
          const videoIndexPayload = event.data.payload.index;
          bucketSwitchPromise.then(() => {
            if (isBridgeDestroyed || !cachedActiveUserId) return;
            try {
              chrome.storage.local.set({ [COURSE_VIDEO_INDEX_SYNC_KEY]: videoIndexPayload });
            } catch (_) {
            }
          });
        }
        if (event.data.type === "QG_PRF_PREPARE_VIDEO_SEEK" && event.data.payload) {
          const p = event.data.payload;
          const sec = Math.max(0, Math.round(Number(p.seconds) || 0));
          if (sec > 0 && isExtensionContextValid() && chrome?.storage?.local) {
            const nowTs = Date.now();
            try {
              chrome.storage.local.set({
                [PLAYER_SEEK_KEY]: {
                  seconds: sec,
                  courseId: String(p.courseId || ""),
                  lessonTitle: String(p.lessonTitle || ""),
                  topicLabel: String(p.topicLabel || ""),
                  awaitingTargetLesson: Boolean(p.lessonTitle),
                  readyToSeek: !p.lessonTitle,
                  updatedAt: nowTs,
                  savedAt: nowTs
                }
              });
            } catch (_) {
            }
          }
        }
        if (event.data.type === "QG_PRF_SYNC_FILTER_MEMORY" && event.data.payload?.memory) {
          try {
            const cloudMem = event.data.payload.memory;
            chrome.storage.local.get([FILTER_ID_MEMORY_KEY], (res) => {
              if (chrome.runtime.lastError || isBridgeDestroyed) return;
              const localMem = res?.[FILTER_ID_MEMORY_KEY] && typeof res[FILTER_ID_MEMORY_KEY] === "object" ? { ...res[FILTER_ID_MEMORY_KEY] } : {};
              let changed = false;
              Object.entries(cloudMem).forEach(([k, v]) => {
                if (!v || typeof v !== "object") return;
                const prev = localMem[k];
                if (!prev || (Number(v.updatedAt) || 0) > (Number(prev.updatedAt) || 0)) {
                  localMem[k] = v;
                  changed = true;
                }
              });
              suppressFilterEchoUntil = Date.now() + 1500;
              const payload = { [FILTER_MEMORY_CLOUD_KEY]: cloudMem };
              if (changed) payload[FILTER_ID_MEMORY_KEY] = localMem;
              chrome.storage.local.set(payload);
            });
          } catch (_) {
          }
        }
        if (event.data.type === "QG_PRF_SYNC_DEFAULT_PREFS" && event.data.payload?.prefs) {
          try {
            const incoming = event.data.payload.prefs;
            chrome.storage.local.get([DEFAULT_PREFS_KEY], (res) => {
              if (chrome.runtime.lastError || isBridgeDestroyed) return;
              const prev = res?.[DEFAULT_PREFS_KEY] && typeof res[DEFAULT_PREFS_KEY] === "object" ? res[DEFAULT_PREFS_KEY] : { examBoards: ["cebraspe", "caveira_ineditas", "caveira_adaptadas"], numberAlternatives: [2], status: "not_resolved", difficultyIds: [] };
              const allowedBoards = /* @__PURE__ */ new Set(["cebraspe", "caveira_ineditas", "caveira_adaptadas"]);
              const allowedAlts = /* @__PURE__ */ new Set([2, 4, 5]);
              const allowedStatuses = /* @__PURE__ */ new Set(["not_resolved", "resolved", "right", "wrong", ""]);
              const difficultyIds = Array.isArray(incoming.difficultyIds) ? Array.from(new Set(incoming.difficultyIds.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6))).sort((a, b) => a - b) : Array.isArray(prev.difficultyIds) ? prev.difficultyIds : [];
              const status = typeof incoming.status === "string" && allowedStatuses.has(incoming.status) ? incoming.status : typeof prev.status === "string" && allowedStatuses.has(prev.status) ? prev.status : "not_resolved";
              const nextPrefs = incoming.syncBoardsAndAlts ? {
                examBoards: Array.isArray(incoming.examBoards) ? Array.from(new Set(incoming.examBoards.map(String).filter((b) => allowedBoards.has(b)))) : Array.isArray(prev.examBoards) ? prev.examBoards : [],
                numberAlternatives: Array.isArray(incoming.numberAlternatives) ? Array.from(new Set(incoming.numberAlternatives.map(Number).filter((n) => allowedAlts.has(n)))).sort((a, b) => a - b) : Array.isArray(prev.numberAlternatives) ? prev.numberAlternatives : [],
                status,
                difficultyIds
              } : {
                ...prev,
                status,
                difficultyIds
              };
              chrome.storage.local.set({ [DEFAULT_PREFS_KEY]: nextPrefs });
            });
          } catch (_) {
          }
        }
        if (event.data.type === "QG_PRF_SYNC_ACTIVE_MISSION" && event.data.payload?.mission) {
          try {
            const incoming = event.data.payload.mission;
            if (!incoming || !incoming.id) return;
            if (cachedActiveUserId && incoming.ownerUserId && incoming.ownerUserId !== cachedActiveUserId) return;
            const activeUid = cachedActiveUserId || incoming.ownerUserId || null;
            if (!activeUid) return;
            chrome.storage.local.get([ACTIVE_MISSION_KEY, DISMISSED_MISSIONS_KEY], (res) => {
              if (chrome.runtime.lastError || isBridgeDestroyed) return;
              const nowMs = Date.now();
              const rawDismissed = Array.isArray(res?.[DISMISSED_MISSIONS_KEY]) ? res[DISMISSED_MISSIONS_KEY] : [];
              const dismissed = rawDismissed.filter((d) => d && d.id && nowMs - (Number(d.at) || 0) < 6e5);
              if (dismissed.some((d) => String(d.id) === String(incoming.id))) {
                window.postMessage({
                  source: "QG_CAVEIRA_EXTENSION",
                  type: "MISSION_CLEARED_IN_EXTENSION",
                  payload: { missionId: String(incoming.id) }
                }, getTargetOrigin());
                return;
              }
              const rawPrev = res?.[ACTIVE_MISSION_KEY];
              const prev = rawPrev && (!rawPrev.ownerUserId || rawPrev.ownerUserId === activeUid) ? rawPrev : null;
              if (prev && prev.id === incoming.id) {
                if (prev.finalizedInQg) return;
                const prevIds = Array.isArray(prev.answeredQuestionIds) ? prev.answeredQuestionIds.map(String) : [];
                const incIds = Array.isArray(incoming.answeredQuestionIds) ? incoming.answeredQuestionIds.map(String) : [];
                const unionIds = Array.from(/* @__PURE__ */ new Set([...prevIds, ...incIds]));
                const usePrevCounts = prevIds.length >= incIds.length;
                const nextHits = usePrevCounts ? Number(prev.hits) || 0 : Number(incoming.hits) || 0;
                const nextErrors = usePrevCounts ? Number(prev.errors) || 0 : Number(incoming.errors) || 0;
                const prevDiffs = Array.isArray(prev.activeDifficultyIds) ? Array.from(new Set(prev.activeDifficultyIds.map(Number).filter(Number.isFinite))).sort((a, b) => a - b) : [];
                const incDiffs = Array.isArray(incoming.activeDifficultyIds) ? Array.from(new Set(incoming.activeDifficultyIds.map(Number).filter(Number.isFinite))).sort((a, b) => a - b) : [];
                const mergedDiffs = Array.from(/* @__PURE__ */ new Set([...prevDiffs, ...incDiffs])).sort((a, b) => a - b);
                const targetCount = Math.max(1, Number(incoming.targetCount) || Number(prev.targetCount) || 1);
                const isDone = prev.status === "completed" || incoming.status === "completed" || unionIds.length >= targetCount;
                const nextStatus = isDone ? "completed" : "active";
                if (unionIds.length === prevIds.length && nextHits === (Number(prev.hits) || 0) && nextErrors === (Number(prev.errors) || 0) && nextStatus === prev.status && mergedDiffs.join(",") === prevDiffs.join(",")) {
                  lastMissionBridgeSig = getMissionSig(prev);
                  return;
                }
                const nextMission = {
                  ...prev,
                  ...incoming,
                  ownerUserId: activeUid,
                  answeredQuestionIds: unionIds,
                  hits: nextHits,
                  errors: nextErrors,
                  activeDifficultyIds: mergedDiffs,
                  status: nextStatus,
                  finalizedInQg: false,
                  updatedAt: Math.max(Number(prev.updatedAt) || 0, Number(incoming.updatedAt) || 0)
                };
                suppressMissionEchoUntil = Date.now() + 1200;
                lastMissionBridgeSig = getMissionSig(nextMission);
                chrome.storage.local.set({ [ACTIVE_MISSION_KEY]: nextMission });
              } else if (prev && prev.id && prev.id !== incoming.id) {
                if (!isMissionNewer(incoming, prev)) {
                  const prevSig = getMissionSig(prev);
                  if (!prev.finalizedInQg && hasWebAppReadySignal && prevSig && prevSig !== lastMissionBridgeSig) {
                    lastMissionBridgeSig = prevSig;
                    window.postMessage({
                      source: "QG_CAVEIRA_EXTENSION",
                      type: "MISSION_PROGRESS_SYNC",
                      payload: { mission: { ...prev, ownerUserId: prev.ownerUserId || activeUid }, userId: activeUid }
                    }, getTargetOrigin());
                  }
                  return;
                }
                const nextMission = { ...incoming, ownerUserId: activeUid, finalizedInQg: false };
                suppressMissionEchoUntil = Date.now() + 1200;
                lastMissionBridgeSig = getMissionSig(nextMission);
                chrome.storage.local.set({ [ACTIVE_MISSION_KEY]: nextMission });
              } else {
                const nextMission = { ...incoming, ownerUserId: activeUid, finalizedInQg: false };
                suppressMissionEchoUntil = Date.now() + 1200;
                lastMissionBridgeSig = getMissionSig(nextMission);
                chrome.storage.local.set({ [ACTIVE_MISSION_KEY]: nextMission });
              }
            });
          } catch (_) {
          }
        }
        if (event.data.type === "QG_PRF_CLEAR_ACTIVE_MISSION") {
          try {
            suppressMissionEchoUntil = Date.now() + 1200;
            lastMissionBridgeSig = "";
            const missionId = event.data.payload?.missionId ? String(event.data.payload.missionId) : null;
            if (missionId) {
              chrome.storage.local.get([DISMISSED_MISSIONS_KEY], (res) => {
                if (chrome.runtime.lastError || isBridgeDestroyed) return;
                const nowMs = Date.now();
                const prevList = Array.isArray(res?.[DISMISSED_MISSIONS_KEY]) ? res[DISMISSED_MISSIONS_KEY] : [];
                const nextList = [
                  { id: missionId, at: nowMs },
                  ...prevList.filter((d) => d && d.id && String(d.id) !== missionId && nowMs - (Number(d.at) || 0) < 6e5)
                ].slice(0, 20);
                chrome.storage.local.set({ [DISMISSED_MISSIONS_KEY]: nextList }, () => {
                  chrome.storage.local.remove([ACTIVE_MISSION_KEY]);
                });
              });
            } else {
              chrome.storage.local.remove([ACTIVE_MISSION_KEY]);
            }
          } catch (_) {
          }
        }
        if (event.data.type === "QG_PRF_MISSION_FINALIZED" && event.data.payload?.missionId) {
          try {
            const mId = String(event.data.payload.missionId);
            chrome.storage.local.get([ACTIVE_MISSION_KEY], (res) => {
              if (chrome.runtime.lastError || isBridgeDestroyed) return;
              const cur = res?.[ACTIVE_MISSION_KEY];
              if (cur && String(cur.id) === mId) {
                suppressMissionEchoUntil = Date.now() + 1200;
                lastMissionBridgeSig = "";
                chrome.storage.local.set({
                  [ACTIVE_MISSION_KEY]: {
                    ...cur,
                    status: "completed",
                    finalizedInQg: true,
                    updatedAt: Date.now()
                  }
                });
              }
            });
          } catch (_) {
          }
        }
        if (event.data.type === "FETCH_CURATED_FIXATION_BATCH") {
          const requestId = event.data.payload?.requestId || `batch_${Date.now()}`;
          const reply = (resp) => {
            if (isBridgeDestroyed) return;
            window.postMessage({
              source: "QG_CAVEIRA_EXTENSION",
              type: "CURATED_FIXATION_BATCH_RESULT",
              payload: { requestId, ...resp || { ok: false, error: "Sem resposta da extensão." } }
            }, getTargetOrigin());
          };
          try {
            if (chrome.runtime?.sendMessage) {
              chrome.runtime.sendMessage({
                type: "FETCH_CURATED_FIXATION_BATCH",
                payload: event.data.payload || {}
              }, (resp) => {
                if (chrome.runtime.lastError) {
                  reply({ ok: false, error: chrome.runtime.lastError.message || "Erro de comunicação com a extensão." });
                  return;
                }
                reply(resp);
              });
            } else {
              reply({ ok: false, error: "Extensão indisponível nesta aba." });
            }
          } catch (err) {
            reply({ ok: false, error: err?.message || "Erro ao buscar questões." });
          }
          return;
        }
        if (event.data.type === "LIST_CAVEIRA_SIMULADO_TEAMS") {
          const requestId = event.data.payload?.requestId || `teams_${Date.now()}`;
          const reply = (resp) => {
            if (isBridgeDestroyed) return;
            window.postMessage({
              source: "QG_CAVEIRA_EXTENSION",
              type: "CAVEIRA_SIMULADO_TEAMS_RESULT",
              payload: { requestId, ...resp || { ok: false, error: "Sem resposta da extensão." } }
            }, getTargetOrigin());
          };
          try {
            if (chrome.runtime?.sendMessage) {
              chrome.runtime.sendMessage({
                type: "LIST_CAVEIRA_SIMULADO_TEAMS",
                payload: event.data.payload || {}
              }, (resp) => {
                if (chrome.runtime.lastError) {
                  reply({ ok: false, error: chrome.runtime.lastError.message || "Erro de comunicação com a extensão." });
                  return;
                }
                reply(resp);
              });
            } else {
              reply({ ok: false, error: "Extensão indisponível nesta aba." });
            }
          } catch (err) {
            reply({ ok: false, error: err?.message || "Erro ao listar turmas." });
          }
          return;
        }
        if (event.data.type === "SYNC_CAVEIRA_SIMULADO_TOPICS") {
          const requestId = event.data.payload?.requestId || `simtopics_${Date.now()}`;
          const reply = (resp) => {
            if (isBridgeDestroyed) return;
            window.postMessage({
              source: "QG_CAVEIRA_EXTENSION",
              type: "CAVEIRA_SIMULADO_TOPICS_RESULT",
              payload: { requestId, ...resp || { ok: false, error: "Sem resposta da extensão." } }
            }, getTargetOrigin());
          };
          try {
            if (chrome.runtime?.sendMessage) {
              chrome.runtime.sendMessage({
                type: "SYNC_CAVEIRA_SIMULADO_TOPICS",
                payload: { ...event.data.payload || {}, requestId }
              }, (resp) => {
                if (chrome.runtime.lastError) {
                  reply({ ok: false, error: chrome.runtime.lastError.message || "Erro de comunicação com a extensão." });
                  return;
                }
                reply(resp);
              });
            } else {
              reply({ ok: false, error: "Extensão indisponível nesta aba." });
            }
          } catch (err) {
            reply({ ok: false, error: err?.message || "Erro ao sincronizar assuntos." });
          }
          return;
        }
        if (event.data.type === "FETCH_QUESTION_COMMENT") {
          const requestId = event.data.payload?.requestId || `comment_${Date.now()}`;
          const reply = (resp) => {
            if (isBridgeDestroyed) return;
            window.postMessage({
              source: "QG_CAVEIRA_EXTENSION",
              type: "QUESTION_COMMENT_RESULT",
              payload: { requestId, ...resp || { ok: false } }
            }, getTargetOrigin());
          };
          try {
            if (chrome.runtime?.sendMessage) {
              chrome.runtime.sendMessage({
                type: "FETCH_QUESTION_COMMENT",
                payload: event.data.payload || {}
              }, (resp) => {
                if (chrome.runtime.lastError) {
                  reply({ ok: false });
                  return;
                }
                reply(resp);
              });
            } else {
              reply({ ok: false });
            }
          } catch (_) {
            reply({ ok: false });
          }
          return;
        }
        if (event.data.type === "OPEN_CAVEIRA_PRACTICE") {
          const subject = event.data.payload?.subject || "";
          const topic = event.data.payload?.topic || "";
          const lessons = Array.isArray(event.data.payload?.lessons) ? event.data.payload.lessons : [];
          const fallbackTopic = event.data.payload?.fallbackTopic || "";
          const subtopics = Array.isArray(event.data.payload?.subtopics) ? event.data.payload.subtopics : [];
          const rawIndexText = String(event.data.payload?.rawIndexText || "");
          const examBoards = Array.isArray(event.data.payload?.examBoards) ? event.data.payload.examBoards.map(String) : void 0;
          const numberAlternatives = Array.isArray(event.data.payload?.numberAlternatives) ? event.data.payload.numberAlternatives.map(Number).filter(Number.isFinite) : void 0;
          const difficultyIds = Array.isArray(event.data.payload?.difficultyIds) ? Array.from(new Set(event.data.payload.difficultyIds.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6))).sort((a, b) => a - b) : void 0;
          const allowedStatuses = /* @__PURE__ */ new Set(["not_resolved", "resolved", "right", "wrong", ""]);
          const rawStatus = event.data.payload?.status;
          const status = typeof rawStatus === "string" && allowedStatuses.has(rawStatus) ? rawStatus : void 0;
          const filterData = {
            subject,
            topic,
            lessons,
            fallbackTopic,
            subtopics,
            rawIndexText,
            examBoards,
            numberAlternatives,
            ...difficultyIds !== void 0 ? { difficultyIds } : {},
            ...status !== void 0 ? { status } : {},
            createdAt: Date.now()
          };
          try {
            if (chrome.runtime && chrome.runtime.sendMessage) {
              chrome.runtime.sendMessage({
                type: "OPEN_CAVEIRA_PRACTICE",
                payload: filterData
              }, () => {
                if (chrome.runtime.lastError && !isBridgeDestroyed) {
                  chrome.storage.local.set({ [PENDING_FILTER_KEY]: filterData });
                }
              });
            } else {
              chrome.storage.local.set({ [PENDING_FILTER_KEY]: filterData });
            }
          } catch (_) {
          }
        }
        if (event.data.type === "GET_EXTENSION_HEALTH") {
          const requestId = event.data.payload?.requestId || null;
          try {
            if (chrome.runtime?.sendMessage) {
              chrome.runtime.sendMessage({ type: "GET_EXTENSION_HEALTH" }, (resp) => {
                if (chrome.runtime?.lastError || isBridgeDestroyed) {
                  window.postMessage(
                    {
                      source: "QG_CAVEIRA_EXTENSION",
                      type: "EXTENSION_HEALTH_RESULT",
                      payload: { requestId, ok: false }
                    },
                    getTargetOrigin()
                  );
                  return;
                }
                window.postMessage(
                  {
                    source: "QG_CAVEIRA_EXTENSION",
                    type: "EXTENSION_HEALTH_RESULT",
                    payload: { requestId, ...resp || { ok: false } }
                  },
                  getTargetOrigin()
                );
              });
            }
          } catch (_) {
          }
        }
        if (event.data.type === "REQUEST_EXTENSION_FORCE_SYNC") {
          const requestId = event.data.payload?.requestId || null;
          try {
            if (chrome.runtime?.sendMessage) {
              chrome.runtime.sendMessage({ type: "FORCE_DIRECT_SYNC_NOW" }, (resp) => {
                if (chrome.runtime?.lastError || isBridgeDestroyed) {
                  window.postMessage(
                    {
                      source: "QG_CAVEIRA_EXTENSION",
                      type: "EXTENSION_FORCE_SYNC_RESULT",
                      payload: { requestId, ok: false }
                    },
                    getTargetOrigin()
                  );
                  return;
                }
                window.postMessage(
                  {
                    source: "QG_CAVEIRA_EXTENSION",
                    type: "EXTENSION_FORCE_SYNC_RESULT",
                    payload: { requestId, ...resp || { ok: false } }
                  },
                  getTargetOrigin()
                );
              });
            }
          } catch (_) {
          }
        }
        if (event.data.type === "UPDATE_CAVEIRA_QUESTION" && event.data.payload?.id && event.data.payload?.updates) {
          const { id, updates } = event.data.payload;
          try {
            chrome.storage.local.get([STORAGE_KEY, ACTIVE_USER_KEY, USER_BUCKETS_KEY], (res) => {
              if (chrome.runtime.lastError || isBridgeDestroyed) return;
              const list = Array.isArray(res?.[STORAGE_KEY]) ? res[STORAGE_KEY] : [];
              const existing = list.find((q) => q && q.id === id) || null;
              const updatedList = list.map((q) => q && q.id === id ? { ...q, ...updates } : q);
              const activeUserId = res?.[ACTIVE_USER_KEY] || cachedActiveUserId;
              if (chrome.runtime?.sendMessage && (existing || updates.hit !== void 0)) {
                chrome.runtime.sendMessage({
                  type: "DB_UPSERT_QUESTION",
                  payload: {
                    question: {
                      ...existing || {},
                      id,
                      ...updates,
                      ...activeUserId ? { ownerUserId: activeUserId } : {}
                    },
                    enqueueOutbox: false
                  }
                }).catch(() => {
                });
              }
              const payload = { [STORAGE_KEY]: updatedList };
              if (activeUserId && res?.[USER_BUCKETS_KEY] && typeof res[USER_BUCKETS_KEY] === "object") {
                const buckets = { ...res[USER_BUCKETS_KEY] };
                const prevB = buckets[activeUserId] || {};
                const bList = Array.isArray(prevB.questions) ? prevB.questions : updatedList;
                buckets[activeUserId] = {
                  ...prevB,
                  questions: compactQuestionsForStorage(bList.map((q) => q && q.id === id ? { ...q, ...updates } : q))
                };
                payload[USER_BUCKETS_KEY] = buckets;
              }
              chrome.storage.local.set(payload);
            });
          } catch (_) {
          }
        }
        if (event.data.type === "DELETE_CAVEIRA_QUESTION" && event.data.payload?.id) {
          const targetId = event.data.payload.id;
          const shouldEnqueue = event.data.payload.enqueueOutbox !== false;
          try {
            chrome.storage.local.get([STORAGE_KEY, ACTIVE_USER_KEY, USER_BUCKETS_KEY], (res) => {
              if (chrome.runtime.lastError || isBridgeDestroyed) return;
              const list = Array.isArray(res?.[STORAGE_KEY]) ? res[STORAGE_KEY] : [];
              const filtered = list.filter((q) => q && q.id !== targetId);
              const activeUserId = res?.[ACTIVE_USER_KEY] || cachedActiveUserId;
              const payload = { [STORAGE_KEY]: filtered };
              if (activeUserId && res?.[USER_BUCKETS_KEY] && typeof res[USER_BUCKETS_KEY] === "object") {
                const buckets = { ...res[USER_BUCKETS_KEY] };
                const prevB = buckets[activeUserId] || {};
                const bList = Array.isArray(prevB.questions) ? prevB.questions : filtered;
                buckets[activeUserId] = {
                  ...prevB,
                  questions: compactQuestionsForStorage(bList.filter((q) => q && q.id !== targetId))
                };
                payload[USER_BUCKETS_KEY] = buckets;
              }
              const persistAfterDelete = () => {
                if (!isBridgeDestroyed) chrome.storage.local.set(payload).catch(() => {
                });
              };
              if (chrome.runtime?.sendMessage) {
                chrome.runtime.sendMessage({
                  type: "DB_DELETE_QUESTION",
                  payload: { id: targetId, userId: activeUserId || null, enqueueOutbox: shouldEnqueue }
                }, () => {
                  void chrome.runtime?.lastError;
                  persistAfterDelete();
                });
              } else {
                persistAfterDelete();
              }
            });
          } catch (_) {
          }
        }
        if (event.data.type === "REPLACE_CAVEIRA_QUESTIONS" && Array.isArray(event.data.payload?.questions)) {
          const rawQuestions = event.data.payload.questions;
          const today = getTodaySessionDate();
          try {
            chrome.storage.local.get([ACTIVE_USER_KEY, USER_BUCKETS_KEY], (res) => {
              if (chrome.runtime?.lastError || isBridgeDestroyed) return;
              const activeUserId = res?.[ACTIVE_USER_KEY] || cachedActiveUserId;
              if (!activeUserId) return;
              const scopedRaw = rawQuestions.filter((q) => q && q.id).map((q) => ({ ...q, ownerUserId: activeUserId }));
              const newQuestions = compactQuestionsForStorage(scopedRaw);
              const hits = scopedRaw.filter((q) => q && q.hit).length;
              const errors = scopedRaw.length - hits;
              const nextSession = { date: today, total: scopedRaw.length, hits, errors };
              const payload = {
                [STORAGE_KEY]: newQuestions,
                [SESSION_KEY]: nextSession
              };
              if (res?.[USER_BUCKETS_KEY] && typeof res[USER_BUCKETS_KEY] === "object") {
                const buckets = { ...res[USER_BUCKETS_KEY] };
                buckets[activeUserId] = {
                  ...buckets[activeUserId] || {},
                  questions: newQuestions,
                  session: nextSession
                };
                payload[USER_BUCKETS_KEY] = buckets;
              }
              const persistAfterReplace = () => {
                if (!isBridgeDestroyed) chrome.storage.local.set(payload).catch(() => {
                });
              };
              if (chrome.runtime?.sendMessage) {
                chrome.runtime.sendMessage({
                  type: "DB_REPLACE_USER_QUESTIONS",
                  payload: {
                    userId: activeUserId,
                    questions: scopedRaw
                  }
                }, () => {
                  void chrome.runtime?.lastError;
                  persistAfterReplace();
                });
              } else {
                persistAfterReplace();
              }
            });
          } catch (_) {
          }
        }
        if (event.data.type === "SET_CAVEIRA_DAILY_GOAL" && event.data.payload?.dailyGoal) {
          const newGoal = Math.max(5, Math.min(1e3, Number(event.data.payload.dailyGoal) || 50));
          try {
            chrome.storage.local.get([ACTIVE_USER_KEY, USER_BUCKETS_KEY], (res) => {
              const activeUserId = res?.[ACTIVE_USER_KEY] || cachedActiveUserId;
              const payload = { [GOAL_KEY]: newGoal };
              if (activeUserId && res?.[USER_BUCKETS_KEY] && typeof res[USER_BUCKETS_KEY] === "object") {
                const buckets = { ...res[USER_BUCKETS_KEY] };
                buckets[activeUserId] = { ...buckets[activeUserId] || {}, dailyGoal: newGoal };
                payload[USER_BUCKETS_KEY] = buckets;
              }
              chrome.storage.local.set(payload);
            });
          } catch (_) {
          }
        }
        if (event.data.type === "CLEAR_SESSION") {
          const today = getTodaySessionDate();
          const cleanSession = { date: today, hits: 0, errors: 0, total: 0, wasExplicitlyReset: true };
          try {
            chrome.storage.local.get([ACTIVE_USER_KEY, USER_BUCKETS_KEY], (res) => {
              if (chrome.runtime?.lastError || isBridgeDestroyed) return;
              const activeUserId = res?.[ACTIVE_USER_KEY] || cachedActiveUserId;
              const payload = {
                [STORAGE_KEY]: [],
                [SESSION_KEY]: cleanSession
              };
              if (activeUserId && res?.[USER_BUCKETS_KEY] && typeof res[USER_BUCKETS_KEY] === "object") {
                const buckets = { ...res[USER_BUCKETS_KEY] };
                buckets[activeUserId] = {
                  ...buckets[activeUserId] || {},
                  questions: [],
                  session: cleanSession
                };
                payload[USER_BUCKETS_KEY] = buckets;
              }
              const persistClear = () => {
                if (isBridgeDestroyed) return;
                chrome.storage.local.set(payload, () => {
                  window.postMessage({
                    source: "QG_CAVEIRA_EXTENSION",
                    type: "SESSION_CLEARED"
                  }, getTargetOrigin());
                });
              };
              if (chrome.runtime?.sendMessage) {
                chrome.runtime.sendMessage({
                  type: "DB_CLEAR_USER_QUESTIONS",
                  payload: { userId: activeUserId || null }
                }, () => {
                  void chrome.runtime?.lastError;
                  persistClear();
                });
              } else {
                persistClear();
              }
            });
          } catch (_) {
          }
        }
      }
    }
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("message", handleWindowMessage);
    function teardownBridge() {
      isBridgeDestroyed = true;
      clearSimTimers();
      activeSimDelivery = null;
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("message", handleWindowMessage);
      if (handleStorageChangedRef && chrome?.storage?.onChanged) {
        try {
          chrome.storage.onChanged.removeListener(handleStorageChangedRef);
        } catch (_) {
        }
      }
    }
    window.addEventListener("qg-bridge-teardown", teardownBridge, { once: true });
    if (isExtensionContextValid() && chrome.storage.onChanged) {
      try {
        handleStorageChangedRef = (changes, area) => {
          if (isBridgeDestroyed || !isExtensionContextValid()) return;
          if (area === "local") {
            if (changes[ACTIVE_USER_KEY]) {
              cachedActiveUserId = changes[ACTIVE_USER_KEY].newValue || null;
            }
            if (changes[STORAGE_KEY] && cachedActiveUserId) {
              const newQuestions = changes[STORAGE_KEY].newValue || [];
              if (chrome.runtime?.sendMessage) {
                chrome.runtime.sendMessage({
                  type: "DB_GET_ALL_QUESTIONS",
                  payload: { userId: cachedActiveUserId }
                }, (resp) => {
                  if (!chrome.runtime.lastError && resp?.ok && Array.isArray(resp.questions) && resp.questions.length > 0) {
                    postSyncUpdate(resp.questions, cachedActiveUserId);
                  } else {
                    postSyncUpdate(newQuestions, cachedActiveUserId);
                  }
                });
              } else {
                postSyncUpdate(newQuestions, cachedActiveUserId);
              }
            }
            if ((changes[SESSION_KEY] || changes[GOAL_KEY]) && cachedActiveUserId) {
              chrome.storage.local.get([STORAGE_KEY, SESSION_KEY, GOAL_KEY], (res) => {
                if (chrome.runtime.lastError || isBridgeDestroyed) return;
                const fallback = res?.[STORAGE_KEY] || [];
                const extra = { session: res?.[SESSION_KEY], dailyGoal: res?.[GOAL_KEY] };
                if (chrome.runtime?.sendMessage) {
                  chrome.runtime.sendMessage({
                    type: "DB_GET_ALL_QUESTIONS",
                    payload: { userId: cachedActiveUserId }
                  }, (resp) => {
                    const list = !chrome.runtime.lastError && resp?.ok && Array.isArray(resp.questions) && resp.questions.length > 0 ? resp.questions : fallback;
                    postSyncUpdate(list, cachedActiveUserId, extra);
                  });
                } else {
                  postSyncUpdate(fallback, cachedActiveUserId, extra);
                }
              });
            }
            if (changes[COURSE_INDEX_CACHE_KEY]) {
              deliverCourseIndexCache(changes[COURSE_INDEX_CACHE_KEY].newValue || { latest: null, byLesson: {} });
            }
            if (changes[FILTER_ID_MEMORY_KEY] && cachedActiveUserId && Date.now() > suppressFilterEchoUntil) {
              const mem = changes[FILTER_ID_MEMORY_KEY].newValue;
              if (mem && typeof mem === "object") {
                window.postMessage({
                  source: "QG_CAVEIRA_EXTENSION",
                  type: "FILTER_MEMORY_SYNC",
                  payload: { memory: mem, userId: cachedActiveUserId }
                }, getTargetOrigin());
              }
            }
            if (changes[PERFORMANCE_SNAPSHOT_KEY] && cachedActiveUserId) {
              const perfSnap = changes[PERFORMANCE_SNAPSHOT_KEY].newValue;
              if (perfSnap && typeof perfSnap === "object" && perfSnap.subjectsAndTopicsPerformance) {
                window.postMessage({
                  source: "QG_CAVEIRA_EXTENSION",
                  type: "PERFORMANCE_SNAPSHOT_SYNC",
                  payload: { ...perfSnap, userId: cachedActiveUserId }
                }, getTargetOrigin());
              }
            }
            if (changes[ACTIVE_MISSION_KEY]) {
              if (Date.now() < suppressMissionEchoUntil) return;
              const missionVal = changes[ACTIVE_MISSION_KEY].newValue;
              if (cachedActiveUserId && missionVal && missionVal.id && !missionVal.finalizedInQg && (!missionVal.ownerUserId || missionVal.ownerUserId === cachedActiveUserId)) {
                const sig = getMissionSig(missionVal);
                if (sig && sig === lastMissionBridgeSig) return;
                lastMissionBridgeSig = sig;
                window.postMessage({
                  source: "QG_CAVEIRA_EXTENSION",
                  type: "MISSION_PROGRESS_SYNC",
                  payload: { mission: { ...missionVal, ownerUserId: missionVal.ownerUserId || cachedActiveUserId }, userId: cachedActiveUserId }
                }, getTargetOrigin());
              } else if (!missionVal && changes[ACTIVE_MISSION_KEY].oldValue?.id) {
                lastMissionBridgeSig = "";
                window.postMessage({
                  source: "QG_CAVEIRA_EXTENSION",
                  type: "MISSION_CLEARED_IN_EXTENSION",
                  payload: { missionId: String(changes[ACTIVE_MISSION_KEY].oldValue.id) }
                }, getTargetOrigin());
              }
            }
          }
        };
        chrome.storage.onChanged.addListener(handleStorageChangedRef);
      } catch (_) {
      }
    }
    if (isExtensionContextValid() && chrome.runtime.onMessage) {
      try {
        chrome.runtime.onMessage.addListener((msg) => {
          if (isBridgeDestroyed || !isExtensionContextValid()) return;
          if (msg && msg.type === "FLUSH_PENDING_QG_EVENTS") {
            const forceRetry = Boolean(msg.forceRetry);
            if (cachedActiveUserId) {
              deliverPendingQgEvents(cachedActiveUserId, { forceRetry });
            } else {
              chrome.storage.local.get([ACTIVE_USER_KEY], (res) => {
                if (chrome.runtime.lastError || isBridgeDestroyed) return;
                const storedUid = res?.[ACTIVE_USER_KEY] || null;
                if (storedUid) {
                  cachedActiveUserId = storedUid;
                  deliverPendingQgEvents(storedUid, { forceRetry });
                }
              });
            }
          }
          if (msg && msg.type === "PUSH_CAVEIRA_SYNC" && msg.payload && cachedActiveUserId && msg.payload.ownerUserId && msg.payload.ownerUserId === cachedActiveUserId) {
            postSyncUpdate(msg.payload.questions || [], cachedActiveUserId, {
              session: msg.payload.session,
              dailyGoal: msg.payload.dailyGoal
            });
          }
          if (msg && msg.type === "SIMULADO_TOPICS_SYNC_PROGRESS" && msg.payload) {
            window.postMessage({
              source: "QG_CAVEIRA_EXTENSION",
              type: "SIMULADO_TOPICS_SYNC_PROGRESS",
              payload: msg.payload
            }, getTargetOrigin());
          }
          if (msg && msg.type === "PUSH_COURSE_LESSON_COMPLETE" && msg.payload) {
            try {
              chrome.storage.local.remove(["qg_pending_course_completion"]).catch(() => {
              });
            } catch (_) {
            }
            window.postMessage({
              source: "QG_CAVEIRA_EXTENSION",
              type: "COURSE_LESSON_COMPLETE_REQUEST",
              payload: msg.payload
            }, getTargetOrigin());
          }
        });
      } catch (_) {
      }
    }
  })();
})();
