import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveFixationCompletionContext,
  findDelayedCheckedLessonsInStorage,
  clearPastCheckedLessonsInStorage,
} from '../lessonMastery.js';
import {
  resolveCaveiraLessonHref,
  normalizePortuguesCaveiraBinding,
  DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID,
} from '../caveiraLessonLinks.js';
import {
  scoreCaveiraLessonCandidate,
  scoreCaveiraModuleCandidate,
  doesTextShareLessonTokens,
} from '../../../extensao-src/content/courseNavHelper.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    key(i) {
      return Array.from(store.keys())[i] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
  };
}

test('resolveFixationCompletionContext: aula de hoje fecha slot normalmente', () => {
  const today = '2026-12-02';
  const startedToday = new Date(2026, 11, 2, 8, 30, 0).getTime();
  const res = resolveFixationCompletionContext(
    {
      startedAt: startedToday,
      lessonContext: {
        subjectId: 'sub_pt',
        slotIndex: 0,
        studyDateStr: '2026-12-02',
      },
    },
    today
  );
  assert.equal(res.isDelayedLesson, false);
  assert.equal(res.shouldKeepTodaySlotOpen, false);
  assert.equal(res.effectiveStudyDateStr, '2026-12-02');
});

test('resolveFixationCompletionContext: missão iniciada em dia anterior mantém slot de hoje aberto', () => {
  const today = '2026-12-02';
  const startedYesterday = new Date(2026, 11, 1, 19, 0, 0).getTime();
  const res = resolveFixationCompletionContext(
    {
      startedAt: startedYesterday,
      lessonContext: {
        subjectId: 'sub_pt',
        slotIndex: 0,
        studyDateStr: '2026-12-02',
      },
    },
    today
  );
  assert.equal(res.isDelayedLesson, true);
  assert.equal(res.shouldKeepTodaySlotOpen, true);
  assert.equal(res.effectiveStudyDateStr, '2026-12-01');
});

test('resolveFixationCompletionContext: studyDateStr retroativo ou isDelayedLesson explícito libera slot de hoje', () => {
  const today = '2026-12-02';
  const startedToday = new Date(2026, 11, 2, 9, 0, 0).getTime();
  const byDate = resolveFixationCompletionContext(
    {
      startedAt: startedToday,
      lessonContext: {
        subjectId: 'sub_pt',
        slotIndex: 0,
        studyDateStr: '2026-11-30',
      },
    },
    today
  );
  assert.equal(byDate.isDelayedLesson, true);
  assert.equal(byDate.shouldKeepTodaySlotOpen, true);
  assert.equal(byDate.effectiveStudyDateStr, '2026-11-30');

  const byFlag = resolveFixationCompletionContext(
    {
      startedAt: startedToday,
      lessonContext: {
        subjectId: 'sub_pt',
        slotIndex: 0,
        studyDateStr: '2026-12-02',
        isDelayedLesson: true,
      },
    },
    today
  );
  assert.equal(byFlag.isDelayedLesson, true);
  assert.equal(byFlag.shouldKeepTodaySlotOpen, true);
});

test('findDelayedCheckedLessonsInStorage + clearPastCheckedLessonsInStorage detecta aula marcada em dia anterior mesmo com slot diferente e limpa após concluir', () => {
  const storage = createMemoryStorage({
    'qg_checked_lessons_2026-11-30': JSON.stringify({
      'sub_pt:2:top_sintaxe:4': true,
    }),
    'qg_checked_lessons_2026-12-02': JSON.stringify({
      'sub_inf:1:top_so:0': true,
    }),
  });

  const plannedLessons = [
    { index: 4, name: 'Sintaxe - Parte 01' },
    { index: 5, name: 'Sintaxe - Parte 02' },
  ];

  const found = findDelayedCheckedLessonsInStorage(storage, {
    subjectId: 'sub_pt',
    topicId: 'top_sintaxe',
    plannedLessons,
    todayDateStr: '2026-12-02',
  });
  assert.equal(found.delayedDateStr, '2026-11-30');
  assert.equal(found.delayedLessons.length, 1);
  assert.equal(found.delayedLessons[0].name, 'Sintaxe - Parte 01');
  assert.equal(found.delayedIndexSet.has(4), true);

  const notFoundTodayOnly = findDelayedCheckedLessonsInStorage(storage, {
    subjectId: 'sub_inf',
    topicId: 'top_so',
    plannedLessons: [{ index: 0, name: 'MICROSOFT WINDOWS - PARTE 03' }],
    todayDateStr: '2026-12-02',
  });
  assert.equal(notFoundTodayOnly.delayedDateStr, null);

  const cleared = clearPastCheckedLessonsInStorage(storage, {
    subjectId: 'sub_pt',
    topicId: 'top_sintaxe',
    completedThreshold: 5,
    todayDateStr: '2026-12-02',
  });
  assert.equal(cleared, true);
  assert.equal(storage.getItem('qg_checked_lessons_2026-11-30'), null);
  assert.ok(storage.getItem('qg_checked_lessons_2026-12-02'));
});

test('resolveCaveiraLessonHref + normalizePortuguesCaveiraBinding recupera /courses/12/modules/27/playground para Informática e preserva Português 197', () => {
  const subjectsClobbered = {
    sub_inf: {
      id: 'sub_inf',
      name: 'INFORMÁTICA',
      speed: 1.5,
      caveiraCourseId: '12',
      caveiraModuleUrl: 'https://app.caveira.com/courses/12',
      topics: [
        {
          id: 'top_so',
          name: 'SISTEMA OPERACIONAL',
          lessons: [
            { name: 'MICROSOFT WINDOWS - PARTE 03' },
            { name: 'MICROSOFT WINDOWS - PARTE 04' },
          ],
        },
      ],
    },
    sub_pt: {
      id: 'sub_pt',
      name: 'PORTUGUÊS',
      speed: 1.5,
      caveiraCourseId: '93',
      caveiraModuleUrl: 'https://app.caveira.com/courses/93/modules/656/playground',
      topics: [
        {
          id: 'top_gram',
          name: 'GRAMÁTICA',
          lessons: [{ name: 'Sintaxe' }],
        },
      ],
    },
  };

  const normalized = normalizePortuguesCaveiraBinding(subjectsClobbered, {});
  assert.equal(
    normalized.sub_inf.caveiraModuleUrl,
    'https://app.caveira.com/courses/12/modules/27/playground'
  );
  assert.equal(normalized.sub_pt.caveiraCourseId, DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID);
  assert.equal(normalized.sub_pt.caveiraModuleUrl, 'https://app.caveira.com/courses/197');

  const hrefFromClobbered = resolveCaveiraLessonHref({
    lessonEntry: { name: 'MICROSOFT WINDOWS - PARTE 03' },
    lessonName: 'MICROSOFT WINDOWS - PARTE 03',
    topic: subjectsClobbered.sub_inf.topics[0],
    subject: subjectsClobbered.sub_inf,
    caveiraCourseIndexMap: {},
  });
  assert.ok(
    hrefFromClobbered.startsWith(
      'https://app.caveira.com/courses/12/modules/27/playground#qg_lesson=MICROSOFT%20WINDOWS%20-%20PARTE%2003'
    ),
    `Expected module 27 playground link, got: ${hrefFromClobbered}`
  );

  const hrefWithExactVideo = resolveCaveiraLessonHref({
    lessonEntry: { name: 'MICROSOFT WINDOWS - PARTE 03' },
    lessonName: 'MICROSOFT WINDOWS - PARTE 03',
    topic: normalized.sub_inf.topics[0],
    subject: normalized.sub_inf,
    caveiraCourseIndexMap: {
      '12::microsoft windows parte 03': {
        courseId: '12',
        subject: 'INFORMÁTICA',
        moduleName: 'Noções de Informática',
        title: 'Microsoft Windows - Parte 03',
        url: 'https://app.caveira.com/courses/12/modules/27/playground?course_video_id=999',
        updatedAt: 2000,
      },
    },
  });
  assert.ok(
    hrefWithExactVideo.startsWith(
      'https://app.caveira.com/courses/12/modules/27/playground?course_video_id=999#qg_lesson='
    ),
    `Expected exact video URL, got: ${hrefWithExactVideo}`
  );
});

test('courseNavHelper: lida com parênteses, plurais -ais -> -al e tokens de submódulo', () => {
  assert.equal(
    scoreCaveiraLessonCandidate('Microsoft Windows (Parte 03)', 'MICROSOFT WINDOWS - PARTE 03'),
    100
  );
  assert.equal(
    scoreCaveiraLessonCandidate('Microsoft Windows - Parte 04', 'MICROSOFT WINDOWS - PARTE 03'),
    0
  );
  const modScore = scoreCaveiraModuleCandidate('SISTEMAS OPERACIONAIS', {
    targetSubject: 'INFORMÁTICA',
    targetTopic: 'SISTEMA OPERACIONAL',
    targetLesson: 'MICROSOFT WINDOWS - PARTE 03',
  });
  assert.ok(modScore >= 70, `Expected module score >= 70, got ${modScore}`);
  assert.equal(doesTextShareLessonTokens('Microsoft Windows', 'MICROSOFT WINDOWS - PARTE 03'), true);
  assert.equal(doesTextShareLessonTokens('Linux e Shell', 'MICROSOFT WINDOWS - PARTE 03'), false);
});
