import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrefetchCacheKey,
  prefetchCuratedBatch,
  peekReadyPrefetchedBatch,
  consumeOrFetchCuratedBatch,
  removeQuestionFromPrefetchCache,
  __resetPrefetchStateForTests,
} from '../curatedBatchPrefetch.js';

const BASE_MISSION = {
  subjectId: 'fis',
  subjectName: 'Física',
  topicName: 'Lançamento Horizontal',
  lessonNames: ['Lançamento Horizontal'],
  difficultyIds: [2],
  targetCount: 10,
  beginnerMode: true,
};

const FAKE_STORE = {
  subjects: {
    fis: {
      id: 'fis',
      name: 'Física',
      topics: [
        {
          name: 'Cinemática',
          completed: 1,
          total: 2,
          lessons: [
            { name: 'Queda Livre', completed: true },
            { name: 'Lançamento Horizontal', completed: false },
          ],
        },
      ],
    },
  },
  caveiraQuestions: [],
};

test('prefetchCuratedBatch pré-carrega e peekReadyPrefetchedBatch entrega em 0 ms sem refazer chamada', async () => {
  __resetPrefetchStateForTests();
  let calls = 0;

  const requestBatchImpl = async () => {
    calls += 1;
    return {
      ok: true,
      scope: { focusLabel: 'Lançamento Horizontal' },
      questions: [
        { id: 'Q99733', content: 'Granada lançada horizontalmente', banca: 'CAVEIRA', bancaId: 2, correctChoice: 'E' },
        { id: 'Q10001', content: 'Corpo lançado horizontalmente de uma mesa', banca: 'CEBRASPE', bancaId: 5, correctChoice: 'C' },
      ],
      meta: { contaminatedLocalCount: 0, contaminatedReasons: [] },
    };
  };

  const enqueued = prefetchCuratedBatch(BASE_MISSION, {
    checkExtension: () => true,
    requestBatchImpl,
    storeState: FAKE_STORE,
  });
  assert.equal(enqueued, true);

  await new Promise((r) => setTimeout(r, 40));

  const ready = peekReadyPrefetchedBatch(BASE_MISSION);
  assert.ok(ready);
  assert.equal(ready.ok, true);
  assert.equal(ready.questions.length, 2);
  assert.equal(calls, 1);

  const consumed = await consumeOrFetchCuratedBatch(BASE_MISSION, {
    requestBatchImpl,
    storeState: FAKE_STORE,
  });
  assert.equal(consumed.questions.length, 2);
  assert.equal(calls, 1, 'Não deve chamar a extensão novamente quando o lote já está pronto');
});

test('consumeOrFetchCuratedBatch acopla na requisição em voo (single-flight) e removeQuestionFromPrefetchCache filtra respondidas', async () => {
  __resetPrefetchStateForTests();
  let calls = 0;

  const requestBatchImpl = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 40));
    return {
      ok: true,
      scope: { focusLabel: 'Lançamento Horizontal' },
      questions: [
        { id: 'Q1', content: 'Questão 1', banca: 'CEBRASPE', bancaId: 5, correctChoice: 'C' },
        { id: 'Q2', content: 'Questão 2', banca: 'CAVEIRA', bancaId: 2, correctChoice: 'E' },
      ],
      meta: {},
    };
  };

  prefetchCuratedBatch(BASE_MISSION, {
    checkExtension: () => true,
    requestBatchImpl,
    storeState: FAKE_STORE,
  });

  const consumed = await consumeOrFetchCuratedBatch(BASE_MISSION, {
    requestBatchImpl,
    storeState: FAKE_STORE,
  });
  assert.equal(calls, 1, 'Deve reaproveitar a requisição em andamento sem duplicar');
  assert.equal(consumed.questions.length, 2);

  removeQuestionFromPrefetchCache('Q1');
  const afterRemove = peekReadyPrefetchedBatch(BASE_MISSION);
  assert.deepEqual(afterRemove.questions.map((q) => q.id), ['Q2']);
});

test('buildPrefetchCacheKey gera chave estável independente da ordem das aulas/dificuldades', () => {
  const k1 = buildPrefetchCacheKey({
    subjectName: 'Física',
    topicName: 'Lançamento Horizontal',
    lessonNames: ['Aula B', 'Aula A'],
    difficultyIds: [3, 2],
  });
  const k2 = buildPrefetchCacheKey({
    subjectName: 'Fisica',
    topicName: 'Lancamento Horizontal',
    lessonNames: ['Aula A', 'Aula B'],
    difficultyIds: [2, 3],
  });
  assert.equal(k1, k2);
});
