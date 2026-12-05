import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeFsrsReviewsPerCard,
  mergeProgressiveReviewsPerCard,
  buildReviewOriginBadgeInfo,
} from '../reviewSyncMerge.js';
import {
  getIncompleteTopics,
  reorderTopicsWithPriority,
} from '../topicPriority.js';

test('mergeFsrsReviewsPerCard preserva revisão já concluída localmente ou na nuvem e não ressuscita descartadas', () => {
  const remote = [
    {
      id: 'rev_caveira_Q75808',
      caveiraQuestionId: 'Q75808',
      nextDateStr: '2026-12-04',
      lastReviewDate: null,
      interval: 0,
      questionData: { id: 'Q75808', teacherComment: '' },
    },
    {
      id: 'rev_caveira_Q100',
      caveiraQuestionId: 'Q100',
      nextDateStr: '2026-12-09',
      lastReviewDate: '2026-12-04T15:00:00.000Z',
      interval: 5,
      updatedAt: 2000,
    },
    {
      id: 'rev_caveira_Q999',
      caveiraQuestionId: 'Q999',
      nextDateStr: '2026-12-04',
      lastReviewDate: null,
    },
  ];
  const local = [
    {
      id: 'rev_caveira_Q75808',
      caveiraQuestionId: 'Q75808',
      nextDateStr: '2026-12-08',
      lastReviewDate: '2026-12-04T18:00:00.000Z',
      interval: 4,
      updatedAt: 5000,
      questionData: { id: 'Q75808', teacherComment: 'Comentário detalhado do professor' },
    },
    {
      id: 'rev_caveira_Q100',
      caveiraQuestionId: 'Q100',
      nextDateStr: '2026-12-04',
      lastReviewDate: null,
      interval: 0,
    },
  ];

  const merged = mergeFsrsReviewsPerCard(remote, local, {
    dismissedQuestionIds: ['Q999'],
    todayStr: '2026-12-04',
  });

  assert.equal(merged.length, 2, 'Q999 descartada sem revisão não deve ressuscitar');
  const q75808 = merged.find((r) => r.caveiraQuestionId === 'Q75808');
  const q100 = merged.find((r) => r.caveiraQuestionId === 'Q100');
  assert.equal(q75808.nextDateStr, '2026-12-08', 'Revisão concluída localmente vence nuvem atrasada');
  assert.equal(q75808.questionData.teacherComment, 'Comentário detalhado do professor');
  assert.equal(q100.nextDateStr, '2026-12-09', 'Revisão concluída na nuvem vence local desatualizado');
});

test('mergeProgressiveReviewsPerCard mantém maior histórico de evolução', () => {
  const remote = [{ id: 'pr1', seriesKey: 'fis:queda_livre', history: [{ date: '2026-12-01' }], nextDateStr: '2026-12-04', updatedAt: 100 }];
  const local = [{ id: 'pr1', seriesKey: 'fis:queda_livre', history: [{ date: '2026-12-01' }, { date: '2026-12-04' }], nextDateStr: '2026-12-07', updatedAt: 500 }];
  const merged = mergeProgressiveReviewsPerCard(remote, local);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].nextDateStr, '2026-12-07');
  assert.equal(merged[0].history.length, 2);
});

test('buildReviewOriginBadgeInfo exibe atraso, data de resposta, última revisão e adiantamento', () => {
  const overdue = buildReviewOriginBadgeInfo(
    { nextDateStr: '2026-12-02', createdAt: '2026-12-01T15:00:00Z' },
    {},
    '2026-12-04'
  );
  assert.equal(overdue.tone, 'amber');
  assert.match(overdue.label, /Atrasada 2d/);

  const normal = buildReviewOriginBadgeInfo(
    { nextDateStr: '2026-12-04', createdAt: '2026-12-02T15:00:00Z' },
    {},
    '2026-12-04'
  );
  assert.equal(normal.tone, 'slate');
  assert.match(normal.label, /Respondida em 02\/12/);
  assert.match(normal.label, /Agendada p\/ 04\/12/);

  const reviewed = buildReviewOriginBadgeInfo(
    { nextDateStr: '2026-12-04', lastReviewDate: '2026-12-01T15:00:00Z' },
    {},
    '2026-12-04'
  );
  assert.match(reviewed.label, /Última rev\. 01\/12/);

  const advanced = buildReviewOriginBadgeInfo(
    { nextDateStr: '2026-12-04', manuallyAdvancedDate: '2026-12-04' },
    {},
    '2026-12-04'
  );
  assert.equal(advanced.tone, 'sky');
  assert.equal(advanced.label, 'Adiantada p/ hoje');
});

test('reorderTopicsWithPriority coloca Resoluções do CONTRAN antes de CTB e mantém concluídos intactos', () => {
  const topics = [
    { id: 't_done', name: 'Introdução ao Trânsito', completed: 3, total: 3 },
    { id: 't_ctb', name: 'CTB - Código de Trânsito Brasileiro', completed: 2, total: 35 },
    { id: 't_contran', name: 'Resoluções do CONTRAN', completed: 0, total: 18 },
    { id: 't_crimes', name: 'Crimes de Trânsito', completed: 0, total: 5 },
  ];

  const reordered = reorderTopicsWithPriority(topics, 't_contran');
  assert.deepEqual(
    reordered.map((t) => t.id),
    ['t_done', 't_contran', 't_ctb', 't_crimes']
  );

  const incomplete = getIncompleteTopics({ topics: reordered });
  assert.equal(incomplete[0].id, 't_contran');
  assert.equal(incomplete[1].id, 't_ctb');
});
