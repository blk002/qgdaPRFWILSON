import test from 'node:test';
import assert from 'node:assert/strict';
import {
  didPassProgressiveReview,
  computeNextProgressiveReviewState,
} from '../lessonMastery.js';
import {
  extractWatchedTheoryIndex,
  computeSimuladoWeaknesses,
  computeAdaptiveReviewQuestionCount,
  computeProgressiveReviewPriority,
  buildSimuladoReinforcementReviews,
  getPendingReviewsLockStatus,
  sortUnifiedDueQueue,
  selectDailyCappedProgressiveReviews,
  buildDailyUnifiedReviewPlan,
  countProgressiveReviewsCompletedToday,
} from '../reviewPriorityEngine.js';

const MOCK_SUBJECTS = [
  {
    id: 'subj-dpp',
    name: 'Direito Processual Penal',
    topics: [
      { id: 't1', name: 'Inquérito Policial', completed: 2, total: 2 },
      { id: 't2', name: 'Provas no Processo Penal', completed: 0, total: 3 },
    ],
  },
  {
    id: 'subj-fis',
    name: 'Física',
    topics: [
      { id: 't3', name: 'Lançamento Oblíquo', completed: 1, total: 1 },
      { id: 't4', name: 'Termodinâmica', completed: 0, total: 2 },
    ],
  },
  {
    id: 'subj-adm',
    name: 'Direito Administrativo',
    topics: [
      { id: 't5', name: 'Atos Administrativos', completed: 0, total: 2 },
    ],
  },
];

test('Prioridade de dificuldade: 6/10 gera 5q e prioridade maior que 9/10 (3q)', () => {
  const prog60 = {
    id: 'p1',
    subjectId: 'subj-fis',
    subjectName: 'Física',
    topicName: 'Lançamento Oblíquo',
    nextDateStr: '2026-12-09',
    lastPerformance: 0.6,
  };
  const prog90 = {
    id: 'p2',
    subjectId: 'subj-dpp',
    subjectName: 'Direito Processual Penal',
    topicName: 'Inquérito Policial',
    nextDateStr: '2026-12-09',
    lastPerformance: 0.9,
  };

  assert.equal(computeAdaptiveReviewQuestionCount(0.6), 5);
  assert.equal(computeAdaptiveReviewQuestionCount(0.75), 4);
  assert.equal(computeAdaptiveReviewQuestionCount(0.9), 3);
  assert.equal(computeAdaptiveReviewQuestionCount(0.6, { hasSimuladoWeakness: true }), 5);
  assert.equal(computeAdaptiveReviewQuestionCount(0.9, { hasSimuladoWeakness: true }), 4);

  const prio60 = computeProgressiveReviewPriority(prog60, { todayStr: '2026-12-09' });
  const prio90 = computeProgressiveReviewPriority(prog90, { todayStr: '2026-12-09' });
  assert.ok(prio60.score > prio90.score, `Expected 6/10 score (${prio60.score}) > 9/10 score (${prio90.score})`);
  assert.equal(prio60.adaptiveQuestions, 5);
  assert.equal(prio90.adaptiveQuestions, 3);
});

test('Fraqueza em Simulado: considera apenas assuntos/matérias com teoria assistida (completed > 0)', () => {
  const simulados = [
    {
      id: 'sim-1',
      name: 'Simulado Nacional 01',
      totalQuestions: 120,
      subjectScores: {
        'Direito Processual Penal': 40, // tem t1 (completed=2) e t2 (completed=0)
        'Direito Administrativo': 30, // só tem t5 (completed=0) -> DEVE SER IGNORADA
      },
    },
  ];
  const simuladoTopicsIntel = {
    exams: [
      {
        topics: [
          { subject: 'Direito Processual Penal', topic: 'Inquérito Policial', hits: 1, total: 5 }, // assistido -> ENTRA
          { subject: 'Direito Processual Penal', topic: 'Provas no Processo Penal', hits: 0, total: 5 }, // NÃO assistido -> IGNORADO
        ],
      },
    ],
  };

  const watched = extractWatchedTheoryIndex(MOCK_SUBJECTS);
  assert.equal(watched.isTopicWatched('subj-dpp', 'Inquérito Policial'), true);
  assert.equal(watched.isTopicWatched('subj-dpp', 'Provas no Processo Penal'), false);

  const weaknesses = computeSimuladoWeaknesses({
    simulados,
    simuladoTopicsIntel,
    subjects: MOCK_SUBJECTS,
  });

  // Direito Administrativo não tem nenhum tópico assistido, logo NÃO pode aparecer
  assert.equal(
    weaknesses.weakSubjects.some((s) => s.subjectId === 'subj-adm'),
    false
  );
  assert.equal(
    weaknesses.weakSubjects.some((s) => s.subjectId === 'subj-dpp'),
    true
  );

  // Tópico "Provas no Processo Penal" tem completed === 0, logo NÃO pode aparecer
  assert.equal(
    weaknesses.weakTopics.some((t) => t.topicName === 'Provas no Processo Penal'),
    false
  );
  assert.equal(
    weaknesses.weakTopics.some((t) => t.topicName === 'Inquérito Policial'),
    true
  );

  const reinforcement = buildSimuladoReinforcementReviews({
    simulados,
    simuladoTopicsIntel,
    subjects: MOCK_SUBJECTS,
    existingProgressiveReviews: [],
    todayStr: '2026-12-09',
  });
  assert.equal(reinforcement.length, 1);
  assert.equal(reinforcement[0].topicName, 'Inquérito Policial');
  assert.equal(reinforcement[0].source, 'simulado_weakness');
});

test('Trava de conclusão de aula: bloqueia enquanto houver revisões pendentes e libera ao zerar', () => {
  const lockedByProg = getPendingReviewsLockStatus({
    reviews: [],
    progressiveReviews: [{ id: 'p1', mastered: false, nextDateStr: '2026-12-09' }],
    todayStr: '2026-12-09',
  });
  assert.equal(lockedByProg.isLessonCompletionLocked, true);
  assert.equal(lockedByProg.totalPendingCount, 1);

  const lockedByFsrs = getPendingReviewsLockStatus({
    reviews: [{ id: 'r1', nextReviewDate: '2026-12-08' }],
    progressiveReviews: [],
    todayStr: '2026-12-09',
  });
  assert.equal(lockedByFsrs.isLessonCompletionLocked, true);
  assert.equal(lockedByFsrs.dueFsrsCount, 1);

  const lockedByFsrsNextDateStr = getPendingReviewsLockStatus({
    reviews: [{ id: 'r2', nextDateStr: '2026-12-09' }],
    progressiveReviews: [],
    todayStr: '2026-12-09',
  });
  assert.equal(lockedByFsrsNextDateStr.isLessonCompletionLocked, true);
  assert.equal(lockedByFsrsNextDateStr.dueFsrsCount, 1);

  const unlockedFutureOnly = getPendingReviewsLockStatus({
    reviews: [{ id: 'r1', nextReviewDate: '2026-12-10' }],
    progressiveReviews: [{ id: 'p1', mastered: false, nextDateStr: '2026-12-10' }],
    todayStr: '2026-12-09',
  });
  assert.equal(unlockedFutureOnly.isLessonCompletionLocked, false);
  assert.equal(unlockedFutureOnly.totalPendingCount, 0);
});

test('sortUnifiedDueQueue combina revisões progressivas e FSRS ordenando pela maior prioridade', () => {
  const queue = sortUnifiedDueQueue({
    dueProgressiveReviews: [
      { id: 'p-easy', subjectId: 'subj-fis', subjectName: 'Física', topicName: 'Lançamento Oblíquo', nextDateStr: '2026-12-09', lastPerformance: 0.9 },
      { id: 'p-hard', subjectId: 'subj-fis', subjectName: 'Física', topicName: 'Lançamento Oblíquo', nextDateStr: '2026-12-09', lastPerformance: 0.5 },
    ],
    dueFsrsReviews: [
      { id: 'r-1', subjectId: 'subj-fis', subjectName: 'Física', nextReviewDate: '2026-12-09', difficulty: 4, lapses: 0 },
    ],
    todayStr: '2026-12-09',
    subjects: MOCK_SUBJECTS,
  });

  assert.equal(queue.length, 3);
  assert.equal(queue[0].queueId, 'prog:p-hard');
  assert.equal(queue[0].adaptiveQuestions, 5);
});

test('Limite diário de revisões progressivas (3/dia): distribui excedente e libera trava ao concluir as 3 do dia', () => {
  const todayStr = '2026-12-09';
  const twelveDue = Array.from({ length: 12 }, (_, idx) => ({
    id: `prog_${idx + 1}`,
    subjectId: 'subj-fis',
    subjectName: 'Física',
    topicName: `Tópico ${idx + 1}`,
    nextDateStr: todayStr,
    lastReviewDate: todayStr, // fixação recém-criada hoje ainda tem history: []
    lastPerformance: idx === 5 ? 0.4 : 0.9,
    history: [],
  }));

  // 1. Fixações recém-criadas com history: [] NÃO contam como revisão concluída hoje
  assert.equal(countProgressiveReviewsCompletedToday(twelveDue, todayStr), 0);

  const capped0 = selectDailyCappedProgressiveReviews({
    progressiveReviews: twelveDue,
    todayStr,
    subjects: MOCK_SUBJECTS,
  });
  assert.equal(capped0.activeDue.length, 3);
  assert.equal(capped0.deferredDue.length, 9);
  // O item com menor desempenho (0.4 -> idx 5) deve estar no topo dos 3 selecionados
  assert.equal(capped0.activeDue[0].id, 'prog_6');

  const plan0 = buildDailyUnifiedReviewPlan({
    reviews: [{ id: 'fsrs_1', subjectId: 'subj-fis', subjectName: 'Física', nextDateStr: todayStr }],
    progressiveReviews: twelveDue,
    todayStr,
    subjects: MOCK_SUBJECTS,
  });
  assert.equal(plan0.dueProgressiveCount, 3);
  assert.equal(plan0.deferredProgressiveCount, 9);
  assert.equal(plan0.dueFsrsCount, 1);
  // prog_6 (0.4 -> 5q) + 2 outros (0.9 -> 3q cada) + 1 FSRS (1q) = 12q
  assert.equal(plan0.totalQuestionsEstimate, 12);

  // 2. Após concluir 3 revisões progressivas hoje (history com date === todayStr), a trava libera mesmo restando 9 em backlog
  const after3Done = twelveDue.map((item, idx) =>
    idx < 3
      ? {
          ...item,
          nextDateStr: '2026-12-16',
          history: [{ date: todayStr, hits: 5, total: 5, passed: true }],
        }
      : item
  );
  assert.equal(countProgressiveReviewsCompletedToday(after3Done, todayStr), 3);

  const lockAfter3 = getPendingReviewsLockStatus({
    reviews: [],
    progressiveReviews: after3Done,
    todayStr,
  });
  assert.equal(lockAfter3.isLessonCompletionLocked, false);
  assert.equal(lockAfter3.dueProgressiveCount, 0);
  assert.equal(lockAfter3.deferredProgressiveCount, 9);
});

test('Regra ≥ 80% para subir de nível: 3/3 (3q), 4/4 (4q) e 4/5 (5q) sobem de nível', () => {
  assert.equal(didPassProgressiveReview(3, 3), true);
  assert.equal(didPassProgressiveReview(2, 3), false);
  assert.equal(didPassProgressiveReview(4, 4), true);
  assert.equal(didPassProgressiveReview(3, 4), false);
  assert.equal(didPassProgressiveReview(4, 5), true);
  assert.equal(didPassProgressiveReview(3, 5), false);

  const outcome = computeNextProgressiveReviewState(
    { id: 'p_lvl', currentDifficultyId: 3, history: [] },
    { hits: 4, total: 5, todayDateStr: '2026-12-09' }
  );
  assert.equal(outcome.passed, true);
  assert.equal(outcome.leveledUp, true);
  assert.equal(outcome.nextDifficultyId, 4);
});
