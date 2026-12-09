import { DEFAULT_THEME_ID, THEME_DEFINITIONS, THEME_LIST } from '../lib/themes';

export function cleanAlternativeText(rawText, letter) {
  if (!rawText || typeof rawText !== 'string') return '';
  let clean = rawText.trim();
  const safeLetter = letter && /^[A-Za-z0-9]$/.test(String(letter).trim()) ? String(letter).trim() : '[A-E]';
  const letterPrefixRegex = new RegExp(`^\\(?\\s*${safeLetter}\\s*[\\).\\-–—:]?\\s+`, 'i');
  clean = clean.replace(letterPrefixRegex, '').trim();
  const isOnlyPercentage = /^\d+(?:[.,]\d+)?\s*%\s*$/.test(clean);
  if (!isOnlyPercentage) {
    clean = clean.replace(/^\s*\d{1,3}(?:[.,]\d+)?\s*%\s*/, '').trim();
    clean = clean.replace(/\s*\d{1,3}(?:[.,]\d+)?\s*%\s*$/, '').trim();
  }
  return clean || rawText;
}

export const cleanAltText = cleanAlternativeText;

export { THEME_DEFINITIONS, THEME_LIST };

export const getCleanInitialState = () => ({
  subjects: {},
  pushEnabled: false,
  pushTime: '08:00',
  cycle: [[], [], [], [], [], [], []],
  currentDayIndex: 0,
  completedToday: [],
  completedTodayDate: null,
  slotProgressToday: {},
  targetExamDate: '2026-08-15',
  coins: 250,
  userStats: { xp: 0, medals: [], totalStudyMinutes: 0, avatar: '/assets/gamification/avatar_male.png' },
  streakData: { currentStreak: 0, lastCheckDate: null },
  enableSounds: true,
  weeklySprint: { goalHours: 35, currentMinutes: 0, weekStart: new Date().toISOString() },
  reviews: [],
  reviewStats: { totalDone: 0, correct: 0, streak: 0 },
  simulados: [],
  tafHistory: [],
  tafTrainingStatus: { lastDoneDate: null },
  tafAppData: null,
  studyHistory: {},
  isDarkMode: true,
  activeTab: 'carreira',
  // todayStr removido do estado — agora é computado via getLocalDateStr()
  calendarDate: new Date(),
  reviewCalendarDate: new Date(),
  seasonalData: {
    currentSeason: 1,
    seasonName: "Recruta Operacional",
    seasonXp: 0,
    seasonGoalXp: 5000,
    startDate: new Date().toISOString(),
    endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  },
  weeklyMissions: [
    { id: 'm1', title: 'Cérebro Ativo', description: 'Complete 10 revisões FSRS', goal: 10, current: 0, xpReward: 150, coinReward: 50, type: 'review', completed: false, claimed: false },
    { id: 'm2', title: 'Combatente Físico', description: 'Registre 2 treinos TAF', goal: 2, current: 0, xpReward: 100, coinReward: 30, type: 'taf', completed: false, claimed: false },
    { id: 'm3', title: 'Simulado de Elite', description: 'Registre 1 novo Simulado', goal: 1, current: 0, xpReward: 120, coinReward: 40, type: 'simulado', completed: false, claimed: false },
    { id: 'm4', title: 'Persistência Total', description: 'Assista 4 aulas de teoria', goal: 4, current: 0, xpReward: 200, coinReward: 60, type: 'study', completed: false, claimed: false },
  ],
  unlockedAvatars: [
    '/assets/gamification/avatar_male.png',
    '/assets/gamification/avatar_female.png'
  ],
  dailyMissions: [],
  lastDailyResetDate: null,
  activeBoosts: { xpBoostActions: 0, streakShieldActive: false },
  dailyReviewStats: {},
  syntaxLevel: 0,
  activeTheme: DEFAULT_THEME_ID,
  unlockedThemes: THEME_LIST.map((t) => t.id),
  dailyGoalMinutes: 240,
  subjectGoals: {},
  subjectTimeGoal: {},
  pushSettings: { enabled: false, streakWarning: true, reviewsPending: true },
  cycleScheduleType: 'weekly',
  cycleWeekStart: 'sunday',
  cycleDayNames: [],
  cycleSlotCounts: [[], [], [], [], [], [], []],
  cycleCarryoverOffset: 0,
  lastCarryoverCheckDate: null,
  calendarOverrides: {},
  calendarOverrideCounts: {},
  futureScheduleRules: [],
  xpHistory: [],
  petData: {
    name: 'Recruta K9',
    hunger: 85,
    energy: 90,
    hygiene: 85,
    fun: 80,
    level: 1,
    xp: 0,
    isSleeping: false,
    skin: 'caramel',
    hat: 'none',
    outfit: 'none',
    unlockedItems: ['skin:caramel', 'hat:none', 'outfit:none'],
    foodInventory: {
      coffee: 3,
      pao_de_queijo: 4,
      energy_drink: 2,
      steak_k9: 2,
      donut: 3
    },
    totalCareCount: 0,
    lastTick: Date.now()
  },
  caveiraQuestions: [],
  caveiraDailyGoal: 50,
  caveiraQuestionPrefs: {
    difficultyMode: 'manual',
    difficultyIds: [],
    includeUndefined: false,
    status: 'not_resolved',
    examBoards: ['cebraspe', 'caveira_ineditas', 'caveira_adaptadas'],
    numberAlternatives: [2],
    lessonFixationRequired: true,
    updatedAt: 0,
  },
  progressiveReviews: [],
  activePracticeMission: null,
  completedMissionIds: [],
  caveiraSessionStats: null,
  caveiraFilterMemory: {},
  caveiraCourseIndexMap: {},
  caveiraPerformanceSnapshot: null,
  simuladoTopicsIntel: null,
  fsrsCalibration: {
    enabled: true,
    targetRetention: 0.90,
    minReviewsPerSubject: 3,
    subjectStats: {},
  },
  lifeRoutine: {
    days: {
      seg: [],
      ter: [],
      qua: [],
      qui: [],
      sex: [],
      sab: [],
      dom: []
    },
    startHour: 5,
    autoSyncLessons: true,
    preferredLayout: 'blocks',
    blocksPerDay: 1,
    blockBreakMin: 30,
    subjectBreakMin: 15,
    syncedSignatures: {}
  },
  discursivaData: {
    favorites: [],
    mastered: [],
    customRepertorios: []
  },
});

// Fonte única de verdade das chaves persistidas (nuvem, backup local,
// export/import e gatilho de auto-save). Mantê-la única evita divergências
// como a do export de backup, que silenciosamente perdia dados.
export const PERSISTED_KEYS = [
  'subjects', 'cycle', 'currentDayIndex', 'completedToday', 'completedTodayDate', 'slotProgressToday', 'targetExamDate',
  'coins', 'userStats', 'streakData', 'weeklySprint', 'reviews',
  'reviewStats', 'simulados', 'tafHistory', 'tafTrainingStatus', 'tafAppData',
  'isDarkMode', 'activeTab',
  'seasonalData', 'weeklyMissions', 'studyHistory',
  'unlockedAvatars', 'dailyMissions', 'lastDailyResetDate', 'pushEnabled', 'pushTime',
  'enableSounds', 'activeBoosts', 'dailyReviewStats', 'syntaxLevel',
  'activeTheme', 'unlockedThemes', 'dailyGoalMinutes', 'subjectGoals', 'subjectTimeGoal', 'pushSettings',
  'cycleScheduleType', 'cycleWeekStart', 'cycleDayNames', 'cycleSlotCounts', 'cycleCarryoverOffset', 'lastCarryoverCheckDate', 'calendarOverrides', 'calendarOverrideCounts', 'futureScheduleRules', 'xpHistory', 'petData', 'caveiraQuestions', 'caveiraDailyGoal', 'caveiraQuestionPrefs', 'progressiveReviews', 'activePracticeMission', 'completedMissionIds', 'caveiraFilterMemory', 'caveiraCourseIndexMap', 'simuladoTopicsIntel', 'fsrsCalibration', 'lifeRoutine', 'discursivaData'
];
