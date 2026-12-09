import { supabase } from '../../lib/supabaseClient';
import { toast } from 'sonner';
import { slimCloudPayloadForSupabase } from '../../lib/cloudPayloadSlimmer';
import {
  LOCAL_TEST_ACCOUNT,
  createLocalTestSession,
  isLocalTestUser,
  persistLocalTestSession,
} from '../../lib/localTestAuth';
import { getCleanInitialState, PERSISTED_KEYS } from '../storeConfig';
import { mergeFsrsReviewsPerCard } from '../../lib/reviewSyncMerge';
import {
  pullNormalizedDeltas,
  syncChangedNormalizedCollections,
} from '../../lib/normalizedCloudSync';
import {
  storeRuntime,
  CAVEIRA_OWNER_KEY,
  LOCAL_STATE_STORAGE_KEY,
  parseIsoMs,
  enrichCaveiraQuestionPayload,
  normalizeHydratedState,
  readLocalSnapshot,
  writeLocalSnapshot,
  appendLocalBackup,
  hasMeaningfulUserData,
  mergeCloudAndLocalData,
  loadCaveiraQuestionsFromIdb,
  persistLocalCaveiraQuestions,
  clearLocalCaveiraQuestions,
} from '../helpers/storeHydration';

export const createCloudSyncSlice = (set, get) => ({
      session: null,
      user: null,
      setSession: (session) => set((state) => {
        const nextUser = session?.user ?? null;
        const userChanged = state.user?.id !== nextUser?.id;
        let storedOwner = null;
        try { storedOwner = localStorage.getItem(CAVEIRA_OWNER_KEY); } catch (_) {}
        const switchedToDifferentOwner = Boolean(
          nextUser?.id && ((state.user?.id && state.user.id !== nextUser.id) || (storedOwner && storedOwner !== nextUser.id))
        );
        const shouldClearUserData = switchedToDifferentOwner || !nextUser;
        return {
          session,
          user: nextUser,
          ...(userChanged ? { hasCompletedInitialCloudSync: false } : {}),
          ...(shouldClearUserData ? {
            caveiraQuestions: [],
            reviews: [],
            progressiveReviews: [],
            activePracticeMission: null,
            completedMissionIds: [],
            caveiraSessionStats: null,
            caveiraPerformanceSnapshot: null,
            simuladoTopicsIntel: null,
            caveiraFilterMemory: {},
            caveiraCourseIndexMap: {},
          } : {})
        };
      }),
      
      signInLocalTest: async () => {
        persistLocalTestSession(true);
        const localSession = createLocalTestSession();
        get().setSession(localSession);
        await get().loadFromCloud();
        return localSession;
      },

      signOut: async () => {
        const isLocal = isLocalTestUser(get().user);
        persistLocalTestSession(false);
        if (!isLocal) {
          await supabase.auth.signOut();
        }
        set({
          session: null,
          user: null,
          caveiraQuestions: [],
          reviews: [],
          progressiveReviews: [],
          activePracticeMission: null,
          completedMissionIds: [],
          caveiraSessionStats: null,
          caveiraPerformanceSnapshot: null,
          simuladoTopicsIntel: null,
          caveiraFilterMemory: {},
          caveiraCourseIndexMap: {},
          hasCompletedInitialCloudSync: false,
        });
        localStorage.removeItem('prf-qg-storage');
        localStorage.removeItem('prf_qg_backups');
        clearLocalCaveiraQuestions();
        localStorage.removeItem('qg_lesson_index_map_v1');
        localStorage.removeItem(CAVEIRA_OWNER_KEY);
        localStorage.removeItem(LOCAL_STATE_STORAGE_KEY);
        await new Promise((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            window.removeEventListener('message', onAck);
            resolve();
          };
          const onAck = (event) => {
            if (
              event?.source === window &&
              event?.origin === window.location.origin &&
              event?.data?.source === 'QG_CAVEIRA_EXTENSION' &&
              event?.data?.type === 'USER_SIGNED_OUT_ACK'
            ) {
              done();
            }
          };
          window.addEventListener('message', onAck);
          setTimeout(done, 450);
          try {
            window.postMessage({ source: 'QG_WEB_APP', type: 'USER_SIGNED_OUT' }, window.location.origin);
          } catch (_) {
            done();
          }
        });
        window.location.reload();
      },

      loadFromCloud: async (retryCount = 0) => {
        const { user, isLoadingFromCloud } = get();
        if (!user) return false;
        if (isLoadingFromCloud && retryCount === 0) return false;

        // Isolamento por usuário: descarta cache local de Caveira se pertencia a outra conta ou sem dono
        let storedCaveiraOwner = null;
        try { storedCaveiraOwner = localStorage.getItem(CAVEIRA_OWNER_KEY); } catch (_) {}
        const isForeignCaveiraCache = storedCaveiraOwner !== user.id;
        if (isForeignCaveiraCache) {
          try { clearLocalCaveiraQuestions(); } catch (_) {}
          set({ caveiraQuestions: [] });
        }
        try { localStorage.setItem(CAVEIRA_OWNER_KEY, user.id); } catch (_) {}

        // Modo Conta Local de Teste (isolado apenas em localStorage, sem acessar Supabase)
        if (isLocalTestUser(user)) {
          const snap = readLocalSnapshot();
          const hasValidTestSnap = Boolean(snap && snap.userId === user.id && snap.data);
          const safeCaveira = isForeignCaveiraCache ? [] : (get().caveiraQuestions || []);
          const baseState = hasValidTestSnap
            ? normalizeHydratedState(snap.data, safeCaveira)
            : getCleanInitialState();

          if (!baseState.userStats?.displayName || baseState.userStats.displayName === 'Guerreiro PRF') {
            baseState.userStats = {
              ...(baseState.userStats || {}),
              displayName: LOCAL_TEST_ACCOUNT.displayName,
            };
          }

          set({
            ...baseState,
            caveiraQuestions: baseState.caveiraQuestions || safeCaveira,
            isSyncing: false,
            isLoadingFromCloud: false,
            hasCompletedInitialCloudSync: true,
            hasUnsyncedChanges: false,
            lastSyncedAt: new Date().toISOString(),
          });

          get().syncDayRollover();
          get().checkAndResetWeekly();
          get().checkAndAdvanceSeason();
          get().checkAndResetDailyMissions();
          get().syncAndRepairCaveiraReviews?.();
          get().syncSimuladoWeaknessReviews?.();
          writeLocalSnapshot(get(), { dirty: false, savedAt: new Date().toISOString() });
          try {
            window.postMessage(
              {
                source: 'QG_WEB_APP',
                type: 'SET_ACTIVE_USER',
                payload: {
                  userId: user.id,
                  userEmail: user.email || '',
                  userLabel: LOCAL_TEST_ACCOUNT.displayName,
                },
              },
              '*'
            );
          } catch (_) {}
          return true;
        }

        // Cancela timers pendentes de pré-carga para impedir gravação do estado inicial vazio
        clearTimeout(storeRuntime._localDebounceTimer);
        clearTimeout(storeRuntime._debounceTimer);
        clearTimeout(storeRuntime._retryTimer);

        if (retryCount === 0) {
          console.log('☁️ [Nuvem] Iniciando carregamento de dados seguros...');
          set({ isSyncing: true, isLoadingFromCloud: true });
        }

        const findRecoverableLocalBackup = (sameUserId) => {
          const snap = readLocalSnapshot();
          if (snap && snap.userId === sameUserId && hasMeaningfulUserData(snap.data)) {
            return {
              data: snap.data,
              label: snap.savedAt ? `snapshot local (${new Date(snap.savedAt).toLocaleString()})` : 'snapshot local'
            };
          }
          try {
            const backupsJson = localStorage.getItem('prf_qg_backups');
            const backups = backupsJson ? JSON.parse(backupsJson) : [];
            const validBackup = (backups || []).find(b => b?.data && b.userId === sameUserId && hasMeaningfulUserData(b.data));
            if (validBackup) {
              return {
                data: validBackup.data,
                label: `backup local (${new Date(validBackup.timestamp).toLocaleString()})`
              };
            }
          } catch (_) {}
          return null;
        };

        const applyHydratedCloudRecord = (rawFullData, remoteUpdatedAt) => {
          const currentCaveira = isForeignCaveiraCache ? [] : (get().caveiraQuestions || []);
          let cleanData = normalizeHydratedState(rawFullData, currentCaveira);

          // Recuperação automática caso a nuvem tenha sido sobrescrita com dados vazios mas exista backup local íntegro
          let recoveredFromBackup = null;
          if (!hasMeaningfulUserData(cleanData)) {
            recoveredFromBackup = findRecoverableLocalBackup(user.id);
            if (recoveredFromBackup) {
              console.warn(`⚠️ [Recuperação] Nuvem vazia detectada, restaurando do ${recoveredFromBackup.label}!`);
              cleanData = normalizeHydratedState(recoveredFromBackup.data, currentCaveira);
            }
          }

          // A1: Compara snapshot local com a nuvem — só mescla se o snapshot for estritamente do mesmo usuário, tiver alterações com timestamp real e não for estado inicial vazio
          const localSnap = readLocalSnapshot();
          const isSameUser = Boolean(localSnap?.userId && localSnap.userId === user.id);
          const localHasRealKeyChanges = localSnap?.keyTimestamps && Object.keys(localSnap.keyTimestamps).length > 0;
          const localIsNewerAndDirty = Boolean(
            !recoveredFromBackup &&
            localSnap &&
            isSameUser &&
            localSnap.dirty &&
            localHasRealKeyChanges &&
            localSnap.savedAt &&
            (hasMeaningfulUserData(localSnap.data) || !hasMeaningfulUserData(cleanData)) &&
            (!remoteUpdatedAt || new Date(localSnap.savedAt) > new Date(remoteUpdatedAt))
          );

          if (localIsNewerAndDirty) {
            console.log('💾 [Snapshot Local] Estado local mais recente que a nuvem detectado. Mesclando alterações pendentes...');
            const mergedRaw = mergeCloudAndLocalData(
              rawFullData,
              { ...localSnap.data, caveiraQuestions: currentCaveira },
              localSnap.keyTimestamps || {},
              remoteUpdatedAt,
              get().lastSyncedAt
            );
            cleanData = normalizeHydratedState(mergedRaw, currentCaveira);
          }

          storeRuntime._lastKnownCloudWasMeaningful = hasMeaningfulUserData(rawFullData);
          if (rawFullData?._keyTimestamps && !localIsNewerAndDirty) {
            storeRuntime._keyTimestamps = { ...rawFullData._keyTimestamps };
          } else if (localIsNewerAndDirty && localSnap?.keyTimestamps) {
            storeRuntime._keyTimestamps = { ...(rawFullData?._keyTimestamps || {}), ...localSnap.keyTimestamps };
          }

          try { persistLocalCaveiraQuestions(cleanData.caveiraQuestions, get().user?.id || null); } catch (_) {}

          set({
            ...cleanData,
            lastSyncedAt: remoteUpdatedAt,
            hasUnsyncedChanges: Boolean(localIsNewerAndDirty || recoveredFromBackup),
            hasCompletedInitialCloudSync: true,
            ...(recoveredFromBackup ? {
              globalModal: {
                title: 'Backup Local Recuperado!',
                message: `Detectamos que o perfil na nuvem veio vazio, mas encontramos seus dados salvos no ${recoveredFromBackup.label} e os restauramos na tela. Clique abaixo para regravá-los na nuvem agora!`,
                onConfirm: () => {
                  get().saveToCloud({ allowEmptyOverwrite: true });
                }
              }
            } : {})
          });
          set({ isSyncing: false, isLoadingFromCloud: false });
          get().syncDayRollover();
          get().checkAndResetWeekly();
          get().checkAndAdvanceSeason();
          get().checkAndResetDailyMissions();
          get().syncAndRepairCaveiraReviews?.();
          get().syncSimuladoWeaknessReviews?.();

          if (localIsNewerAndDirty) {
            writeLocalSnapshot(get(), {
              dirty: true,
              savedAt: localSnap.savedAt,
              keyTimestamps: localSnap.keyTimestamps
            });
            setTimeout(() => { get().saveToCloud(); }, 150);
          } else if (recoveredFromBackup) {
            writeLocalSnapshot(get(), {
              dirty: true,
              savedAt: new Date().toISOString(),
              keyTimestamps: storeRuntime._keyTimestamps || {}
            });
          } else {
            writeLocalSnapshot(get(), {
              dirty: false,
              savedAt: remoteUpdatedAt || new Date().toISOString(),
              keyTimestamps: rawFullData?._keyTimestamps || {}
            });
          }

          try { const st = get(); const userLabel = (st.userStats?.displayName || user.user_metadata?.display_name || user.email?.split('@')[0] || user.email || '').trim(); window.postMessage({ source: 'QG_WEB_APP', type: 'SET_ACTIVE_USER', payload: { userId: user.id, userEmail: user.email || '', userLabel } }, '*'); } catch (_) {}
          return true;
        };

        try {
          // Timeout ultra-rápido de 2.5 segundos para não travar o usuário
          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          let timerId;
          const timeoutPromise = new Promise((_, reject) => {
            timerId = setTimeout(() => {
              controller?.abort();
              reject(new Error("Timeout"));
            }, 2500);
          });

          let fetchQuery = supabase.from('profiles').select('full_data, updated_at').eq('id', user.id).limit(1);
          if (controller && typeof fetchQuery.abortSignal === 'function') {
            fetchQuery = fetchQuery.abortSignal(controller.signal);
          }
          const { data, error } = await Promise.race([fetchQuery, timeoutPromise]).finally(() => clearTimeout(timerId));

          if (get().user?.id !== user.id) return false;
          if (error) throw error;

          // Reidrata imagens base64 locais do IndexedDB e eventuais deltas das tabelas normalizadas
          let patchedRaw = data && data.length > 0 && data[0].full_data ? { ...data[0].full_data } : null;
          if (patchedRaw) {
            try {
              const [idbList, normDeltas] = await Promise.all([
                loadCaveiraQuestionsFromIdb(user.id),
                pullNormalizedDeltas(supabase, user.id),
              ]);
              if (Array.isArray(idbList) && idbList.length > 0) {
                const map = new Map();
                idbList.forEach((q) => { if (q?.id) map.set(q.id, q); });
                (patchedRaw.caveiraQuestions || []).forEach((q) => {
                  if (!q?.id) return;
                  const prev = map.get(q.id);
                  map.set(q.id, prev ? enrichCaveiraQuestionPayload(prev, q) : q);
                });
                patchedRaw.caveiraQuestions = Array.from(map.values());
              }
              if (Array.isArray(normDeltas?.reviews) && normDeltas.reviews.length > 0) {
                patchedRaw.reviews = mergeFsrsReviewsPerCard(
                  patchedRaw.reviews || [],
                  normDeltas.reviews
                );
              }
              if (Array.isArray(normDeltas?.simulados) && normDeltas.simulados.length > 0) {
                const simMap = new Map();
                (patchedRaw.simulados || []).forEach((s) => { if (s?.id) simMap.set(s.id, s); });
                normDeltas.simulados.forEach((s) => { if (s?.id) simMap.set(s.id, s); });
                patchedRaw.simulados = Array.from(simMap.values());
              }
              if (Array.isArray(normDeltas?.studyDays) && normDeltas.studyDays.length > 0) {
                const nextHist = { ...(patchedRaw.studyHistory || {}) };
                const nextDaily = { ...(patchedRaw.dailyReviewStats || {}) };
                normDeltas.studyDays.forEach((d) => {
                  if (!d?.study_date) return;
                  nextHist[d.study_date] = Math.max(Number(nextHist[d.study_date]) || 0, Number(d.minutes) || 0);
                  const prevD = nextDaily[d.study_date] || { total: 0, correct: 0 };
                  nextDaily[d.study_date] = {
                    total: Math.max(Number(prevD.total) || 0, Number(d.review_total) || 0),
                    correct: Math.max(Number(prevD.correct) || 0, Number(d.review_correct) || 0),
                  };
                });
                patchedRaw.studyHistory = nextHist;
                patchedRaw.dailyReviewStats = nextDaily;
              }
              storeRuntime._lastSyncedNormalizedSnapshot = {
                reviews: patchedRaw.reviews || [],
                simulados: patchedRaw.simulados || [],
                studyHistory: patchedRaw.studyHistory || {},
                dailyReviewStats: patchedRaw.dailyReviewStats || {},
              };
            } catch (_) {}

            console.log("✅ [Nuvem] Dados sincronizados com sucesso.");
            return applyHydratedCloudRecord(patchedRaw, data[0].updated_at || null);
          }

          // A4: Segurança contra falso "nova conta" (ex.: sessão expirada ou RLS retornando [] sem erro)
          // 1) Verifica se a sessão de autenticação está realmente válida
          const { data: sessionCheck, error: sessionErr } = await supabase.auth.getSession();
          if (get().user?.id !== user.id) return false;
          const activeSession = sessionCheck?.session;
          if (sessionErr || !activeSession || activeSession.user?.id !== user.id) {
            throw new Error("Sessão expirada ou inválida durante leitura do perfil.");
          }

          // 2) Segunda leitura de confirmação para garantir que a linha realmente não existe
          const { data: confirmData, error: confirmErr } = await supabase
            .from('profiles')
            .select('full_data, updated_at')
            .eq('id', user.id)
            .limit(1);
          if (get().user?.id !== user.id) return false;
          if (confirmErr) throw confirmErr;

          if (confirmData && confirmData.length > 0 && confirmData[0].full_data) {
            console.log("✅ [Nuvem] Dados confirmados na segunda leitura.");
            return applyHydratedCloudRecord(confirmData[0].full_data, confirmData[0].updated_at || null);
          }

          // 3) NUNCA apaga prf_qg_backups nem prf_caveira_questions aqui.
          // Se houver snapshot local ou backup com dados reais, oferece restaurá-lo em vez de criar perfil vazio por cima.
          const localSnap = readLocalSnapshot();
          let candidateLocalData = (!localSnap?.userId || localSnap.userId === user.id) && hasMeaningfulUserData(localSnap?.data)
            ? localSnap.data
            : null;
          let candidateSourceLabel = 'snapshot local';

          if (!candidateLocalData) {
            try {
              const backupsJson = localStorage.getItem('prf_qg_backups');
              const backups = backupsJson ? JSON.parse(backupsJson) : [];
              const validBackup = (backups || []).find(b => b?.data && (!b.userId || b.userId === user.id) && hasMeaningfulUserData(b.data));
              if (validBackup) {
                candidateLocalData = validBackup.data;
                candidateSourceLabel = `backup local (${new Date(validBackup.timestamp).toLocaleString()})`;
              }
            } catch (_) {}
          }

          if (candidateLocalData) {
            console.warn(`⚠️ [Nuvem] Perfil remoto vazio, mas há dados no ${candidateSourceLabel}. Preservando dados locais.`);
            const safeCaveira = isForeignCaveiraCache ? [] : (get().caveiraQuestions || []);
            const restored = normalizeHydratedState(candidateLocalData, safeCaveira);
            try {
              persistLocalCaveiraQuestions(restored.caveiraQuestions || [], get().user?.id || null);
              localStorage.setItem(CAVEIRA_OWNER_KEY, user.id);
            } catch (_) {}
            set({
              ...restored,
              lastSyncedAt: null,
              isSyncing: false,
              isLoadingFromCloud: false,
              hasCompletedInitialCloudSync: true,
              hasUnsyncedChanges: true,
              globalModal: {
                title: 'Dados Locais Encontrados',
                message: `Sua conta na nuvem ainda não possui dados salvos, mas encontramos seu progresso no ${candidateSourceLabel}. Deseja restaurar e sincronizar esses dados na nuvem agora?`,
                onConfirm: () => {
                  get().saveToCloud({ allowEmptyOverwrite: true });
                }
              }
            });
            get().syncDayRollover();
            get().checkAndResetWeekly();
            get().checkAndAdvanceSeason();
            get().checkAndResetDailyMissions();
            get().syncAndRepairCaveiraReviews?.();
            try { const st = get(); const userLabel = (st.userStats?.displayName || user.user_metadata?.display_name || user.email?.split('@')[0] || user.email || '').trim(); window.postMessage({ source: 'QG_WEB_APP', type: 'SET_ACTIVE_USER', payload: { userId: user.id, userEmail: user.email || '', userLabel } }, '*'); } catch (_) {}
            return true;
          }

          // Conta genuinamente nova e sem dados locais prévios
          console.log('ℹ️ [Nuvem] Nova conta confirmada! Inicializando perfil limpo para uso.');
          const freshState = getCleanInitialState();
          const initialFreshCaveira = isForeignCaveiraCache ? [] : (get().caveiraQuestions || []);
          try {
            persistLocalCaveiraQuestions(initialFreshCaveira, get().user?.id || null);
            localStorage.setItem(CAVEIRA_OWNER_KEY, user.id);
          } catch (_) {}
          set({
            ...freshState,
            caveiraQuestions: initialFreshCaveira,
            lastSyncedAt: null,
            isSyncing: false,
            isLoadingFromCloud: false,
            hasCompletedInitialCloudSync: true
          });
          get().syncDayRollover();
          get().checkAndResetWeekly();
          get().checkAndAdvanceSeason();
          get().checkAndResetDailyMissions();
          get().syncAndRepairCaveiraReviews?.();
          await get().saveToCloud({ allowEmptyOverwrite: true });
          try { const st = get(); const userLabel = (st.userStats?.displayName || user.user_metadata?.display_name || user.email?.split('@')[0] || user.email || '').trim(); window.postMessage({ source: 'QG_WEB_APP', type: 'SET_ACTIVE_USER', payload: { userId: user.id, userEmail: user.email || '', userLabel } }, '*'); } catch (_) {}
          return true;
        } catch (error) {
          if (retryCount < 2) {
            console.warn(`⚠️ [Nuvem] Tentativa ${retryCount + 1} falhou (ou timeout). Tentando novamente...`);
            return await get().loadFromCloud(retryCount + 1);
          }
          console.error('❌ [Nuvem] Falha após retentativas:', error.message);
          
          // Tentar carregar do snapshot local mais recente ou do backup local
          try {
            const localSnap = readLocalSnapshot();
            const safeSnap = (!localSnap?.userId || localSnap.userId === user.id) ? localSnap : null;
            const backupsJson = localStorage.getItem('prf_qg_backups');
            const backups = backupsJson ? JSON.parse(backupsJson) : [];
            const userBackups = (backups || []).filter(b => !b?.userId || b.userId === user.id);
            const latestBackup = userBackups.find(b => b?.data && hasMeaningfulUserData(b.data)) || userBackups?.[0] || null;

            const snapTs = safeSnap?.savedAt ? new Date(safeSnap.savedAt).getTime() : 0;
            const backupTs = latestBackup?.timestamp ? Number(latestBackup.timestamp) : 0;

            const snapMeaningful = hasMeaningfulUserData(safeSnap?.data);
            const backupMeaningful = hasMeaningfulUserData(latestBackup?.data);

            let chosenRaw = null;
            let chosenDateStr = null;
            if (snapMeaningful && (!backupMeaningful || snapTs >= backupTs)) {
              chosenRaw = safeSnap.data;
              chosenDateStr = safeSnap.savedAt ? new Date(safeSnap.savedAt).toLocaleString() : null;
            } else if (backupMeaningful) {
              chosenRaw = latestBackup.data;
              chosenDateStr = latestBackup.timestamp ? new Date(latestBackup.timestamp).toLocaleString() : null;
            } else if (safeSnap?.data || latestBackup?.data) {
              chosenRaw = (snapTs >= backupTs && safeSnap?.data) ? safeSnap.data : latestBackup?.data;
              chosenDateStr = (snapTs >= backupTs && safeSnap?.savedAt)
                ? new Date(safeSnap.savedAt).toLocaleString()
                : (latestBackup ? new Date(latestBackup.timestamp).toLocaleString() : null);
            }

            if (chosenRaw) {
              console.log(`💡 [Estado Offline] Carregando dados locais de ${chosenDateStr}`);
              const safeCaveira = isForeignCaveiraCache ? [] : (get().caveiraQuestions || []);
              const cleanData = normalizeHydratedState(chosenRaw, safeCaveira);
              set({ ...cleanData, isSyncing: false, isLoadingFromCloud: false, hasCompletedInitialCloudSync: true, cloudSyncError: 'Sem conexão com a nuvem. Usando dados salvos no dispositivo.' });
              get().syncDayRollover();
              get().checkAndResetWeekly();
              get().checkAndAdvanceSeason();
              get().checkAndResetDailyMissions();
              get().syncAndRepairCaveiraReviews?.();
              try { const st = get(); const userLabel = (st.userStats?.displayName || user.user_metadata?.display_name || user.email?.split('@')[0] || user.email || '').trim(); window.postMessage({ source: 'QG_WEB_APP', type: 'SET_ACTIVE_USER', payload: { userId: user.id, userEmail: user.email || '', userLabel } }, '*'); } catch (_) {}

              toast.info(`Usando dados salvos localmente (${chosenDateStr}) devido a falha de conexão.`);
              return true;
            }
          } catch (backupErr) {
            console.error("Falha ao restaurar dados locais:", backupErr);
          }

          set({ cloudSyncError: 'Não foi possível conectar à nuvem. Tente sincronizar novamente.' });
          toast.error("Não foi possível carregar da nuvem. Tente sincronizar novamente.");
        } finally {
          if (retryCount === 0 || retryCount >= 2 || !get().isLoadingFromCloud) {
             set({ isSyncing: false, isLoadingFromCloud: false });
          }
        }
        return false;
      },

      saveToCloud: async (options = {}) => {
        const { allowEmptyOverwrite = false } = options || {};
        const { user, isLoadingFromCloud, isSavingToCloud, hasCompletedInitialCloudSync, lastSyncedAt, ...state } = get();
        if (!user || isLoadingFromCloud) return false;
        if (isLocalTestUser(user)) {
          const nowIso = new Date().toISOString();
          writeLocalSnapshot(get(), { dirty: false, savedAt: nowIso });
          try {
            localStorage.setItem('prf_caveira_questions', JSON.stringify(get().caveiraQuestions || []));
            localStorage.setItem(CAVEIRA_OWNER_KEY, user.id);
          } catch (_) {}
          set({
            isSavingToCloud: false,
            savePending: false,
            hasUnsyncedChanges: false,
            lastSyncedAt: nowIso,
          });
          return true;
        }
        if (!hasCompletedInitialCloudSync && !allowEmptyOverwrite) {
          console.warn('🛑 [Nuvem] Auto-save bloqueado antes da sincronização inicial concluir.');
          return false;
        }

        // A2: Se um save já está em andamento, não descarta: marca savePending para rodar logo após o término
        if (isSavingToCloud) {
          storeRuntime._savePending = true;
          storeRuntime._savePendingAllowEmpty = Boolean(storeRuntime._savePendingAllowEmpty || allowEmptyOverwrite);
          set({ savePending: true, hasUnsyncedChanges: true });
          return false;
        }

        clearTimeout(storeRuntime._localDebounceTimer);
        clearTimeout(storeRuntime._debounceTimer);
        storeRuntime._hasPendingCloudTimer = false;
        clearTimeout(storeRuntime._retryTimer);

        const buildPayload = (srcState) => {
          const payload = {};
          PERSISTED_KEYS.forEach(key => { if (srcState[key] !== undefined) payload[key] = srcState[key]; });
          payload._keyTimestamps = { ...(storeRuntime._keyTimestamps || {}) };
          return slimCloudPayloadForSupabase(payload);
        };

        let dataToSave = buildPayload(state);
        if (!allowEmptyOverwrite && storeRuntime._lastKnownCloudWasMeaningful && !hasMeaningfulUserData(dataToSave)) {
          console.error('🛑 [Proteção de Dados] Bloqueada gravação automática vazia sobre nuvem com dados!');
          toast.error('Proteção ativada: evitamos sobrescrever seus dados na nuvem com um estado vazio.');
          return;
        }

        set({ isSavingToCloud: true });
        console.log('📤 [Nuvem] Despachando dados para o servidor...');
        const newUpdatedAt = new Date().toISOString();
        let finalSyncedAt = newUpdatedAt;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timeoutId;

        try {
          // Timeout de 5 segundos com AbortController
          const timeoutPromise = new Promise((_, reject) => {
            timeoutId = setTimeout(() => {
              controller?.abort();
              reject(new Error("Timeout Nuvem"));
            }, 5000);
          });

          const savePromise = (async () => {
            // A3: Trava otimista usando .eq('updated_at', lastSyncedAt) quando já temos lastSyncedAt
            let updateQuery = supabase
              .from('profiles')
              .update({ full_data: dataToSave, updated_at: newUpdatedAt })
              .eq('id', user.id);
            if (lastSyncedAt) {
              updateQuery = updateQuery.eq('updated_at', lastSyncedAt);
            }
            if (controller && typeof updateQuery.abortSignal === 'function') {
              updateQuery = updateQuery.abortSignal(controller.signal);
            }

            const { data: updateData, error: updateError } = await updateQuery.select('updated_at');
            if (updateError) throw updateError;
            if (updateData && updateData.length > 0 && updateData[0]?.updated_at) {
              finalSyncedAt = updateData[0].updated_at;
            }

            // Se 0 linhas foram afetadas: ou o perfil ainda não existe, ou houve conflito de concorrência
            if (!updateData || updateData.length === 0) {
              let checkQuery = supabase
                .from('profiles')
                .select('full_data, updated_at')
                .eq('id', user.id)
                .limit(1);
              if (controller && typeof checkQuery.abortSignal === 'function') {
                checkQuery = checkQuery.abortSignal(controller.signal);
              }
              const { data: existingRows, error: checkErr } = await checkQuery;
              if (checkErr) throw checkErr;

              if (!existingRows || existingRows.length === 0) {
                // Perfil ainda não existe: faz o insert inicial
                let insertQuery = supabase
                  .from('profiles')
                  .insert({ id: user.id, full_data: dataToSave, updated_at: newUpdatedAt })
                  .select('updated_at');
                if (controller && typeof insertQuery.abortSignal === 'function') {
                  insertQuery = insertQuery.abortSignal(controller.signal);
                }
                const { data: insData, error: insertError } = await insertQuery;
                if (insertError) throw insertError;
                if (insData?.[0]?.updated_at) finalSyncedAt = insData[0].updated_at;
              } else {
                // Conflito real: outro dispositivo atualizou updated_at. Faz merge por chave sem descartar alterações locais!
                const remoteRow = existingRows[0];
                const remoteUpdatedAt = remoteRow.updated_at || null;
                const mergedRaw = mergeCloudAndLocalData(
                  remoteRow.full_data || {},
                  dataToSave,
                  storeRuntime._keyTimestamps || {},
                  remoteUpdatedAt,
                  lastSyncedAt
                );
                const normalizedMerged = normalizeHydratedState(mergedRaw, get().caveiraQuestions || []);
                dataToSave = {
                  ...normalizedMerged,
                  _keyTimestamps: mergedRaw._keyTimestamps || {}
                };
                finalSyncedAt = new Date().toISOString();

                let conflictUpdateQuery = supabase
                  .from('profiles')
                  .update({ full_data: dataToSave, updated_at: finalSyncedAt })
                  .eq('id', user.id);
                if (remoteUpdatedAt) {
                  conflictUpdateQuery = conflictUpdateQuery.eq('updated_at', remoteUpdatedAt);
                }
                if (controller && typeof conflictUpdateQuery.abortSignal === 'function') {
                  conflictUpdateQuery = conflictUpdateQuery.abortSignal(controller.signal);
                }
                const { data: conflictData, error: conflictErr } = await conflictUpdateQuery.select('updated_at');
                if (conflictErr) throw conflictErr;
                if (!conflictData || conflictData.length === 0) {
                  throw new Error('Conflito concorrente durante merge na nuvem');
                }
                if (conflictData?.[0]?.updated_at) finalSyncedAt = conflictData[0].updated_at;

                storeRuntime._suppressSubscribeStamp = true;
                try {
                  set({ ...normalizedMerged });
                } finally {
                  storeRuntime._suppressSubscribeStamp = false;
                }
                toast.info('🔄 Sincronizado com outro dispositivo preservando suas alterações locais.', { id: 'sync-merge-toast' });
              }
            }
          })();

          await Promise.race([savePromise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
          if (get().user?.id !== user.id) return false;

          // Atualiza a baseline de sincronização após gravação bem-sucedida
          storeRuntime._retryCount = 0;
          storeRuntime._unsyncedToastShown = false;
          if (hasMeaningfulUserData(dataToSave)) {
            storeRuntime._lastKnownCloudWasMeaningful = true;
          }
          const stillDirty = Boolean(storeRuntime._savePending);
          set({ lastSyncedAt: finalSyncedAt, hasUnsyncedChanges: stillDirty, cloudSyncError: null });
          writeLocalSnapshot(get(), {
            dirty: stillDirty,
            savedAt: finalSyncedAt,
            keyTimestamps: storeRuntime._keyTimestamps || {}
          });

          // Backup local automático (só adiciona se tiver dados reais, preservando últimos pontos íntegros)
          appendLocalBackup(dataToSave, 'cloud_sync');

          // Espelha deltas alterados nas tabelas normalizadas quando habilitadas no Supabase
          void syncChangedNormalizedCollections(
            supabase,
            user.id,
            storeRuntime._lastSyncedNormalizedSnapshot || {},
            dataToSave
          ).then(() => {
            storeRuntime._lastSyncedNormalizedSnapshot = {
              reviews: dataToSave.reviews || [],
              simulados: dataToSave.simulados || [],
              studyHistory: dataToSave.studyHistory || {},
              dailyReviewStats: dataToSave.dailyReviewStats || {},
            };
          }).catch(() => {});

          toast.success("Nuvem atualizada!", { id: 'cloud-sync-toast', duration: 1200 });
          return true;
        } catch (error) {
          clearTimeout(timeoutId);
          // A3: Em caso de timeout/abort, relê o updated_at remoto para checar se o servidor concluiu a gravação
          let recoveredFromTimeout = false;
          try {
            const { data: verifyData } = await supabase
              .from('profiles')
              .select('updated_at')
              .eq('id', user.id)
              .limit(1);
            const verifyTs = verifyData?.[0]?.updated_at ? new Date(verifyData[0].updated_at).getTime() : 0;
            const sentTs = newUpdatedAt ? new Date(newUpdatedAt).getTime() : 0;
            if (verifyTs > 0 && sentTs > 0 && verifyTs === sentTs && get().user?.id === user.id) {
              finalSyncedAt = verifyData[0].updated_at;
              recoveredFromTimeout = true;
              storeRuntime._retryCount = 0;
              storeRuntime._unsyncedToastShown = false;
              const stillDirty = Boolean(storeRuntime._savePending);
              set({ lastSyncedAt: finalSyncedAt, hasUnsyncedChanges: stillDirty, cloudSyncError: null });
              writeLocalSnapshot(get(), {
                dirty: stillDirty,
                savedAt: finalSyncedAt,
                keyTimestamps: storeRuntime._keyTimestamps || {}
              });
            }
          } catch (_) {}

          if (!recoveredFromTimeout) {
            if (get().user?.id !== user.id) return false;
            console.error('❌ [Nuvem] Erro no Upload:', error.message);
            set({
              hasUnsyncedChanges: true,
              cloudSyncError: 'Alterações salvas no dispositivo, mas pendentes de envio para a nuvem.',
            });
            writeLocalSnapshot(get(), {
              dirty: true,
              savedAt: new Date().toISOString(),
              keyTimestamps: storeRuntime._keyTimestamps || {}
            });

            // A2: Backoff de retentativa automática (5 s, 15 s, 60 s) e aviso discreto único
            const retryDelays = [5000, 15000, 60000];
            const attempt = Math.min(storeRuntime._retryCount || 0, retryDelays.length - 1);
            const delayMs = retryDelays[attempt];
            storeRuntime._retryCount = (storeRuntime._retryCount || 0) + 1;

            if (!storeRuntime._unsyncedToastShown) {
              storeRuntime._unsyncedToastShown = true;
              toast.warning('⚠️ Alterações não sincronizadas (salvas no dispositivo). Tentando reenviar...', {
                id: 'unsynced-changes-toast',
                duration: 4000
              });
            }

            clearTimeout(storeRuntime._retryTimer);
            storeRuntime._retryTimer = setTimeout(() => {
              get().saveToCloud();
            }, delayMs);
            return false;
          }
          return true;
        } finally {
          set({ isSavingToCloud: false });
          // A2: Se houve alteração enquanto salvava, dispara novo save imediatamente
          if (storeRuntime._savePending) {
            storeRuntime._savePending = false;
            const retryAllowEmpty = Boolean(storeRuntime._savePendingAllowEmpty);
            storeRuntime._savePendingAllowEmpty = false;
            set({ savePending: false });
            clearTimeout(storeRuntime._debounceTimer);
            storeRuntime._debounceTimer = setTimeout(() => {
              get().saveToCloud({ allowEmptyOverwrite: retryAllowEmpty });
            }, 100);
          }
        }
      },

      unsubscribeFromCloudRealtime: () => {
        if (storeRuntime._realtimeDebounce) {
          clearTimeout(storeRuntime._realtimeDebounce);
          storeRuntime._realtimeDebounce = null;
        }
        if (storeRuntime._realtimeChannel) {
          try {
            supabase.removeChannel(storeRuntime._realtimeChannel);
          } catch (_) {}
          storeRuntime._realtimeChannel = null;
          storeRuntime._realtimeUserId = null;
        }
      },

      flushPendingCloudSave: () => {
        if (!storeRuntime._hasPendingCloudTimer) return false;
        clearTimeout(storeRuntime._debounceTimer);
        storeRuntime._hasPendingCloudTimer = false;
        const st = get();
        if (!st.user || !st.hasCompletedInitialCloudSync) return false;
        storeRuntime._pendingSaves++;
        st.saveToCloud().finally(() => {
          storeRuntime._pendingSaves = Math.max(0, storeRuntime._pendingSaves - 1);
        });
        return true;
      },

      checkCloudDeltaIfNewer: async () => {
        const now = Date.now();
        if (storeRuntime._lastDeltaCheckAt && (now - storeRuntime._lastDeltaCheckAt) < 60000) return false;
        storeRuntime._lastDeltaCheckAt = now;

        const { session, hasCompletedInitialCloudSync, isLoadingFromCloud, isSavingToCloud, lastSyncedAt } = get();
        if (!session?.user?.id || isLocalTestUser(session) || !hasCompletedInitialCloudSync || isLoadingFromCloud || isSavingToCloud) {
          return false;
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

        try {
          const { data, error } = await supabase
            .from('profiles')
            .select('updated_at')
            .eq('id', session.user.id)
            .maybeSingle();

          if (!error && data?.updated_at && (!lastSyncedAt || parseIsoMs(data.updated_at) > parseIsoMs(lastSyncedAt))) {
            await get().loadFromCloud();
            return true;
          }
        } catch (_) {}
        return false;
      },

      subscribeToCloudRealtime: () => {
        const { session, hasCompletedInitialCloudSync } = get();
        const userId = session?.user?.id;
        if (!userId || isLocalTestUser(session) || !hasCompletedInitialCloudSync) return;
        if (storeRuntime._realtimeChannel && storeRuntime._realtimeUserId === userId) return;

        get().unsubscribeFromCloudRealtime();

        try {
          const channel = supabase
            .channel(`qg-prf-realtime-${userId}`)
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'caveira_question_events', filter: `user_id=eq.${userId}` },
              (payload) => {
                const st = get();
                if (payload?.eventType === 'DELETE' && payload?.old?.question_id) {
                  st.deleteCaveiraQuestion?.(payload.old.question_id, { fromRemote: true });
                } else if (payload?.new?.payload?.id) {
                  st.importCaveiraQuestions?.([payload.new.payload], true);
                }
              }
            )
            .subscribe();

          storeRuntime._realtimeChannel = channel;
          storeRuntime._realtimeUserId = userId;
        } catch (_) {}
      },
});
