import { toast } from 'sonner';
import { PET_FOODS, PET_LEVELS } from '../../data/petConstants';
import { PATENTES, MEDALHAS } from '../../hooks/useGamification';
import { applyThemeToDocument, DEFAULT_THEME_ID } from '../../lib/themes';
import { THEME_DEFINITIONS, THEME_LIST } from '../storeConfig';
import {
  DEFAULT_CAVEIRA_QUESTION_PREFS,
  sanitizeCaveiraQuestionPrefs,
  resolveEffectiveDifficultyIds,
} from '../../lib/caveiraDifficulty';

export const createGamificationSlice = (set, get) => ({
      // --- SINALIZADOR DE ÁUDIO NO NAVEGADOR ---
      playSound: (type) => {
        const { enableSounds } = get();
        if (!enableSounds) return;
        
        const sounds = {
          xp: 'https://assets.mixkit.co/active_storage/sfx/2000/2000-preview.mp3',
          coin: 'https://assets.mixkit.co/active_storage/sfx/2017/2017-preview.mp3',
          levelUp: 'https://assets.mixkit.co/active_storage/sfx/1435/1435-preview.mp3',
          click: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3'
        };
        
        const url = sounds[type];
        if (url) {
          const audio = new Audio(url);
          audio.volume = 0.4;
          audio.play().catch(() => {}); // Ignora erro de auto-play bloqueado
        }
      },

      // --- SISTEMA MASCOTE K9 / POU TÁTICO ---
      feedPet: (foodId) => {
        const food = PET_FOODS.find(f => f.id === foodId);
        if (!food) return false;

        const { petData, playSound } = get();
        const currentInv = petData?.foodInventory?.[foodId] || 0;
        if (currentInv <= 0) return false;
        
        let newInv = { ...(petData?.foodInventory || {}) };
        newInv[foodId] = currentInv - 1;

        const newHunger = Math.min(100, (petData?.hunger || 0) + food.hunger);
        const newEnergy = Math.min(100, (petData?.energy || 0) + food.energy);
        const newXp = (petData?.xp || 0) + 15;
        
        let newLevel = petData?.level || 1;
        const nextLvl = PET_LEVELS.find(l => l.level === newLevel + 1);
        if (nextLvl && newXp >= nextLvl.minXp) {
          newLevel += 1;
          playSound('levelUp');
          toast.success(`🎉 O ${petData?.name || 'Mascote'} subiu para a patente: ${nextLvl.name}!`);
        } else {
          playSound('click');
        }

        set({
          petData: {
            ...petData,
            hunger: newHunger,
            energy: newEnergy,
            xp: newXp,
            level: newLevel,
            foodInventory: newInv,
            totalCareCount: (petData?.totalCareCount || 0) + 1
          }
        });
        return true;
      },

      buyPetFood: (foodId, count = 1) => {
        const food = PET_FOODS.find(f => f.id === foodId);
        if (!food) return false;
        const totalCost = food.cost * count;
        const { coins, petData, setCoins, playSound } = get();
        if (coins < totalCost) return false;

        setCoins(c => c - totalCost);
        playSound('coin');

        const currentInv = petData?.foodInventory?.[foodId] || 0;
        const newInv = {
          ...(petData?.foodInventory || {}),
          [foodId]: currentInv + count
        };

        set({
          petData: {
            ...petData,
            foodInventory: newInv
          }
        });
        return true;
      },

      washPet: () => {
        const { petData, playSound } = get();
        playSound('click');
        const newXp = (petData?.xp || 0) + 10;
        let newLevel = petData?.level || 1;
        const nextLvl = PET_LEVELS.find(l => l.level === newLevel + 1);
        if (nextLvl && newXp >= nextLvl.minXp) {
          newLevel += 1;
          playSound('levelUp');
          toast.success(`🎉 O ${petData?.name || 'Mascote'} subiu para a patente: ${nextLvl.name}!`);
        }

        set({
          petData: {
            ...petData,
            hygiene: 100,
            xp: newXp,
            level: newLevel,
            totalCareCount: (petData?.totalCareCount || 0) + 1
          }
        });
      },

      togglePetSleep: () => {
        const { petData, playSound } = get();
        playSound('click');
        const willSleep = !petData?.isSleeping;
        set({
          petData: {
            ...petData,
            isSleeping: willSleep,
            energy: willSleep ? Math.min(100, (petData?.energy || 0) + 35) : petData?.energy
          }
        });
      },

      petThePet: () => {
        const { petData, playSound } = get();
        playSound('click');
        const newFun = Math.min(100, (petData?.fun || 0) + 8);
        const newXp = (petData?.xp || 0) + 5;
        let newLevel = petData?.level || 1;
        const nextLvl = PET_LEVELS.find(l => l.level === newLevel + 1);
        if (nextLvl && newXp >= nextLvl.minXp) {
          newLevel += 1;
          playSound('levelUp');
          toast.success(`🎉 O ${petData?.name || 'Mascote'} subiu para a patente: ${nextLvl.name}!`);
        }

        set({
          petData: {
            ...petData,
            fun: newFun,
            xp: newXp,
            level: newLevel,
            totalCareCount: (petData?.totalCareCount || 0) + 1
          }
        });
      },

      playWithPet: (score = 100, coinsEarned = 0) => {
        const { petData, setCoins, playSound } = get();
        if (coinsEarned > 0) {
          setCoins(c => c + coinsEarned);
          playSound('coin');
        }

        const xpEarned = Math.max(15, Math.floor(score / 20));
        const newXp = (petData?.xp || 0) + xpEarned;
        let newLevel = petData?.level || 1;
        const nextLvl = PET_LEVELS.find(l => l.level === newLevel + 1);
        if (nextLvl && newXp >= nextLvl.minXp) {
          newLevel += 1;
          playSound('levelUp');
          toast.success(`🎉 O ${petData?.name || 'Mascote'} subiu para a patente: ${nextLvl.name}!`);
        }

        set({
          petData: {
            ...petData,
            fun: 100,
            energy: Math.max(10, (petData?.energy ?? 100) - 15),
            xp: newXp,
            level: newLevel
          }
        });
      },

      equipPetItem: (category, itemId) => {
        const { petData, playSound } = get();
        playSound('click');
        set({
          petData: {
            ...petData,
            [category]: itemId
          }
        });
      },

      buyPetAccessory: (item) => {
        const { coins, petData, setCoins, playSound } = get();
        if (coins < item.cost) return false;
        
        setCoins(c => c - item.cost);
        playSound('coin');

        const unlocked = [...(petData?.unlockedItems || [])];
        if (!unlocked.includes(item.id)) {
          unlocked.push(item.id);
        }

        set({
          petData: {
            ...petData,
            unlockedItems: unlocked,
            [item.type]: item.id.replace(`${item.type}:`, '')
          }
        });
        toast.success(`🎉 ${item.name} adquirido e equipado no K9!`);
        return true;
      },

      renamePet: (name) => {
        const { petData } = get();
        set({
          petData: {
            ...petData,
            name: name
          }
        });
      },

      boostPetWithStudy: (studyType = 'class') => {
        const { petData } = get();
        if (!petData) return;
        const xpBoost = studyType === 'class' ? 25 : studyType === 'review' ? 15 : 20;
        const newFun = Math.min(100, (petData?.fun || 0) + 15);
        const newXp = (petData?.xp || 0) + xpBoost;
        let newLevel = petData?.level || 1;
        const nextLvl = PET_LEVELS.find(l => l.level === newLevel + 1);
        if (nextLvl && newXp >= nextLvl.minXp) {
          newLevel += 1;
        }

        set({
          petData: {
            ...petData,
            fun: newFun,
            xp: newXp,
            level: newLevel
          }
        });
      },
      checkAndAdvanceSeason: () => {
        const { seasonalData, setCoins } = get();
        const now = new Date();
        const endDate = new Date(seasonalData.endDate);
        
        if (now >= endDate || seasonalData.seasonXp >= seasonalData.seasonGoalXp) {
          const reachedGoal = seasonalData.seasonXp >= seasonalData.seasonGoalXp;
          const nextSeasonNum = seasonalData.currentSeason + 1;
          
          const seasonNames = [
            "Recruta Operacional",
            "Patrulheiro Tático",
            "Inspetor de Elite",
            "Guardião das Rodovias",
            "Comandante do Asfalto",
            "Força Especial PRF"
          ];
          const newName = seasonNames[(nextSeasonNum - 1) % seasonNames.length];
          
          if (reachedGoal) {
            setCoins(c => c + 500);
            toast.success(`🎉 Temporada concluída! Você atingiu o objetivo de XP e ganhou 500 moedas bônus!`);
          } else {
            toast.info(`⏳ A temporada anterior terminou. Iniciando nova temporada.`);
          }

          set({
            seasonalData: {
              currentSeason: nextSeasonNum,
              seasonName: newName,
              seasonXp: 0,
              seasonGoalXp: 5000 + (nextSeasonNum - 1) * 1000,
              startDate: now.toISOString(),
              endDate: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
            }
          });
          return true;
        }
        return false;
      },

      buyReward: (reward) => {
        const { coins, unlockAvatar, unlockMedal } = get();
        if (coins < reward.cost) {
          toast.error(`Moedas insuficientes para resgatar "${reward.title}"!`);
          return false;
        }

        if (reward.category === 'customizacao') {
          return unlockAvatar(reward.avatarPath, reward.cost);
        }

        // Gameplay boosters
        if (reward.isGameplay) {
          if (reward.id === 9) { // Boost XP (2x)
            set(state => {
              const activeBoosts = state.activeBoosts || { xpBoostActions: 0, streakShieldActive: false };
              return {
                coins: state.coins - reward.cost,
                activeBoosts: {
                  ...activeBoosts,
                  xpBoostActions: (activeBoosts.xpBoostActions || 0) + 5
                },
                userStats: {
                  ...state.userStats,
                  totalPurchases: (state.userStats.totalPurchases || 0) + 1
                }
              };
            });
            const newPurchases = (get().userStats.totalPurchases || 0);
            if (newPurchases >= 5) unlockMedal('investidor');
            toast.success(`Boost de XP (2x) ativado para as próximas 5 ações! ⚡`);
            return true;
          }

          if (reward.id === 10) { // Escudo de Streak
            if (get().activeBoosts?.streakShieldActive) {
              toast.info("O Escudo de Streak já está ativo!");
              return false;
            }
            set(state => {
              const activeBoosts = state.activeBoosts || { xpBoostActions: 0, streakShieldActive: false };
              return {
                coins: state.coins - reward.cost,
                activeBoosts: {
                  ...activeBoosts,
                  streakShieldActive: true
                },
                userStats: {
                  ...state.userStats,
                  totalPurchases: (state.userStats.totalPurchases || 0) + 1
                }
              };
            });
            const newPurchases = (get().userStats.totalPurchases || 0);
            if (newPurchases >= 5) unlockMedal('investidor');
            toast.success(`Escudo de Streak ativado! Seu streak está protegido. 🛡️`);
            return true;
          }
        }

        // Normal reward (Leisure/Well-being/Premium)
        set(state => ({
          coins: state.coins - reward.cost,
          userStats: {
            ...state.userStats,
            totalPurchases: (state.userStats.totalPurchases || 0) + 1
          }
        }));

        const newPurchases = (get().userStats.totalPurchases || 0);
        if (newPurchases >= 5) unlockMedal('investidor');
        toast.success(`Você resgatou com sucesso: "${reward.title}"! 🎉`);
        return true;
      },

      setSyntaxLevel: (syntaxLevel) => set({ syntaxLevel }),

      applyTheme: (themeId) => {
        const applied = applyThemeToDocument(themeId, Boolean(get().isDarkMode));
        if (get().activeTheme !== applied.id) {
          set({ activeTheme: applied.id });
        }
      },

      unlockTheme: (themeId) => {
        const targetId = THEME_DEFINITIONS[themeId] ? themeId : DEFAULT_THEME_ID;
        set({ unlockedThemes: THEME_LIST.map((t) => t.id) });
        get().applyTheme(targetId);
        return true;
      },

      selectTheme: (themeId, options = {}) => {
        const target = THEME_DEFINITIONS[themeId] ? themeId : DEFAULT_THEME_ID;
        get().applyTheme(target);
        if (!options.silent) {
          const themeObj = THEME_DEFINITIONS[target];
          toast.success(`Tema "${themeObj.name}" ativado!`);
        }
        return true;
      },

      setDailyGoalMinutes: (minutes) => set({ dailyGoalMinutes: minutes }),

      setCaveiraDailyGoal: (goal) => {
        const safeGoal = Math.max(5, Math.min(1000, Math.round(Number(goal) || 50)));
        set({ caveiraDailyGoal: safeGoal });
        try {
          window.postMessage({
            source: 'QG_WEB_APP',
            type: 'SET_CAVEIRA_DAILY_GOAL',
            payload: { dailyGoal: safeGoal }
          }, '*');
        } catch (_) {}
      },

      setCaveiraQuestionPrefs: (partial) => {
        const prev = sanitizeCaveiraQuestionPrefs(
          get().caveiraQuestionPrefs || DEFAULT_CAVEIRA_QUESTION_PREFS
        );
        const next = sanitizeCaveiraQuestionPrefs(
          { ...prev, ...(partial && typeof partial === 'object' ? partial : {}), updatedAt: Date.now() },
          prev
        );
        set({ caveiraQuestionPrefs: next });
        try {
          window.postMessage(
            {
              source: 'QG_WEB_APP',
              type: 'QG_PRF_SYNC_DEFAULT_PREFS',
              payload: {
                prefs: {
                  examBoards: next.examBoards,
                  numberAlternatives: next.numberAlternatives,
                  status: next.status,
                  difficultyIds: resolveEffectiveDifficultyIds(next),
                  syncBoardsAndAlts: true,
                },
              },
            },
            window.location.origin
          );
        } catch (_) {}
      },
});
