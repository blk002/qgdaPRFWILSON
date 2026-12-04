import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSubjectLessonProgress,
  buildLessonScopeKey,
  filterQuestionsLocallyByScope,
  auditCuratedBatchWithGemini,
  approveQuestionForScope,
  getAllowedQuestionIdsForScope,
} from '../curatedScopeAudit.js';

test('extractSubjectLessonProgress separa aulas já estudadas de aulas futuras não estudadas a partir de state.subjects', () => {
  const mission = {
    subjectId: 'fis',
    subjectName: 'Física',
    topicName: 'Aula 03 - Queda Livre',
    lessonNames: ['Aula 03 - Queda Livre'],
  };
  const subjects = {
    fis: {
      id: 'fis',
      name: 'Física',
      topics: [
        {
          id: 't1',
          name: 'Cinemática',
          completed: 2,
          total: 5,
          lessons: [
            { name: 'Aula 01 - MRU', completed: true },
            { name: 'Aula 02 - MRUV', completed: true },
            { name: 'Aula 03 - Queda Livre', completed: false },
            { name: 'Aula 04 - Lançamento Horizontal', completed: false },
            { name: 'Aula 05 - Lançamento Oblíquo', completed: false },
          ],
        },
      ],
    },
    port: {
      id: 'port',
      name: 'Português',
      topics: [{ id: 'p1', name: 'Crase', completed: 0, total: 1 }],
    },
  };

  const progress = extractSubjectLessonProgress(mission, subjects);
  assert.ok(progress.studiedLessonTitles.includes('Aula 01 - MRU'));
  assert.ok(progress.studiedLessonTitles.includes('Aula 02 - MRUV'));
  assert.ok(progress.futureLessonTitles.includes('Aula 04 - Lançamento Horizontal'));
  assert.ok(progress.futureLessonTitles.includes('Aula 05 - Lançamento Oblíquo'));
  assert.ok(!progress.futureLessonTitles.includes('Crase'), 'Não deve misturar aulas de outra disciplina');
  assert.ok(progress.futureLessonPhrases.includes('lancamento horizontal'));
  assert.ok(progress.futureLessonPhrases.includes('lancamento obliquo'));
});

test('filterQuestionsLocallyByScope remove blocklist do usuário e contaminações de Queda Livre', () => {
  const scopeContext = {
    topicName: 'Queda Livre',
    lessonNames: ['Foco Cebraspe: Queda Livre'],
    futureLessonTitles: ['Lançamento Horizontal', 'Lançamento Oblíquo'],
  };
  const questions = [
    {
      id: 'Q13917',
      content: 'Um objeto de 10 g é atirado verticalmente para cima com velocidade de 12 m/s.',
    },
    {
      id: 'Q64769',
      supportingContent: 'Considere uma pedra sendo lançada horizontalmente do alto de um edifício de 125 m.',
      content: 'Pode-se afirmar que a velocidade é de 2 m/s.',
    },
    {
      id: 'Q99999',
      content: 'Um corpo abandonado do repouso em queda livre atinge o solo após 3 segundos.',
    },
    {
      id: 'Q88888',
      content: 'Um corpo cai livremente da altura de 45 m a partir do repouso.',
    },
  ];

  const { kept, rejected } = filterQuestionsLocallyByScope(questions, scopeContext, ['Q88888']);
  assert.deepEqual(kept.map((q) => q.id), ['Q99999']);
  assert.deepEqual(rejected.map((r) => r.id), ['Q13917', 'Q64769', 'Q88888']);
});

test('auditCuratedBatchWithGemini usa fallback gracioso sem API key e aplica veredicto JSON com mock fetch', async () => {
  const scopeKey = buildLessonScopeKey('Física', 'Queda Livre');
  const questions = [
    { id: 'Q10', content: 'Um corpo cai do alto de um prédio a partir do repouso.' },
    { id: 'Q20', content: 'Uma bola descreve trajetória parabólica após chute a 45 graus.' },
  ];

  const noKeyResult = await auditCuratedBatchWithGemini(questions, {
    scopeKey,
    subjectName: 'Física',
    topicName: 'Queda Livre',
    apiKeyOverride: '',
  });
  assert.equal(noKeyResult.auditedByAi, false);
  assert.equal(noKeyResult.kept.length, 2);
  assert.equal(noKeyResult.fallbackReason, 'no_api_key');

  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  results: [
                    { id: 'Q10', inScope: true, reason: 'Queda livre pura' },
                    { id: 'Q20', inScope: false, reason: 'Cobra lançamento oblíquo (trajetória parabólica)' },
                  ],
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const aiResult = await auditCuratedBatchWithGemini(questions, {
    scopeKey,
    subjectName: 'Física',
    topicName: 'Queda Livre',
    apiKeyOverride: 'fake-key',
    fetchImpl: mockFetch,
  });
  assert.equal(aiResult.auditedByAi, true);
  assert.deepEqual(aiResult.kept.map((q) => q.id), ['Q10']);
  assert.deepEqual(aiResult.rejected.map((r) => r.id), ['Q20']);
  assert.equal(aiResult.rejected[0].question.id, 'Q20');
});

test('Q99733 passa em filterQuestionsLocallyByScope mesmo com "Atrito" como aula futura e approveQuestionForScope resgata questão', async () => {
  const lhScope = {
    topicName: 'Lançamento Horizontal',
    lessonNames: ['Lançamento Horizontal'],
    futureLessonTitles: ['Atrito', 'Lançamento Oblíquo'],
  };
  const q99733 = {
    id: 'Q99733',
    subtopicPath: 'Física -> Cinemática -> Lançamento horizontal no vácuo -> Cálculo do alcance horizontal',
    supportingContent: 'Uma granada é lançada horizontalmente com velocidade de 15 m/s e leva 2 s. Adotando g = 10 m/s² e desprezando qualquer tipo de atrito:',
    content: 'A distância horizontal percorrida é superior a 32 m.',
  };
  const res = filterQuestionsLocallyByScope([q99733], lhScope, []);
  assert.deepEqual(res.kept.map((q) => q.id), ['Q99733']);
  assert.equal(res.rejected.length, 0);

  // Resgate via allowlist manual
  const resBlocked = filterQuestionsLocallyByScope([q99733], lhScope, ['Q99733'], ['Q99733']);
  assert.deepEqual(resBlocked.kept.map((q) => q.id), ['Q99733']);

  // Envio de subtopicPath no prompt do Gemini
  let capturedBody = '';
  await auditCuratedBatchWithGemini([q99733], {
    scopeKey: buildLessonScopeKey('Física', 'Lançamento Horizontal'),
    subjectName: 'Física',
    topicName: 'Lançamento Horizontal',
    apiKeyOverride: 'fake-key',
    fetchImpl: async (_url, init) => {
      capturedBody = init.body;
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ results: [{ id: 'Q99733', inScope: true, reason: 'OK' }] }) }] } }],
        }),
      };
    },
  });
  assert.match(capturedBody, /subtopicPath/);
  assert.equal(typeof approveQuestionForScope, 'function');
  assert.equal(typeof getAllowedQuestionIdsForScope, 'function');
});
