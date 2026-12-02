import test from 'node:test';
import assert from 'node:assert/strict';

import {
  pickPrimaryVariation,
  extractTopicsFromQuestionSubjects,
  extractResolvedExamPayload,
  extractUnresolvedExamRecord,
  extractUnresolvedExamFromQuestions,
  compactExamsWithSubtopicCatalog,
  isFullSimuladoExam,
} from '../../../extensao-src/content/simuladoTopicsParser.js';
import {
  aggregateSimuladoTopics,
  groupSimuladoTopicsBySubject,
} from '../simuladoTopicsAnalytics.js';

test('pickPrimaryVariation evita contagem dupla entre Inglês e Espanhol', () => {
  const examMeta = { id: 2258, variations: ['Inglês', 'Espanhol'] };
  const examDetail = {
    question_subjects: [
      {
        variation_id: 0,
        quantity: 120,
        question_subjects: {
          '0': {
            id: 4899,
            name: 'Língua Portuguesa (Português)',
            quantity: 15,
            topics: {
              '0': { id: 5607, name: 'Interpretação de Texto', quantity: 4 },
              '1': { id: 5358, name: 'Sintaxe', quantity: 3 },
            },
          },
          '55': {
            id: 8199,
            name: 'Código de Trânsito Brasileiro - CTB (Lei nº. 9.503/97)',
            quantity: 15,
            topics: [{ id: 8453, name: 'Capítulo III - Das Normas Gerais de Circulação e Conduta', quantity: 5 }],
          },
        },
      },
      {
        variation_id: 1,
        quantity: 120,
        question_subjects: {
          '0': {
            id: 4899,
            name: 'Língua Portuguesa (Português)',
            quantity: 15,
            topics: [{ id: 5607, name: 'Interpretação de Texto', quantity: 4 }],
          },
        },
      },
    ],
  };

  const primary = pickPrimaryVariation(examDetail.question_subjects, 'Inglês', examMeta);
  assert.equal(primary.variation_id, 0);

  const topics = extractTopicsFromQuestionSubjects(examMeta, examDetail);
  assert.equal(topics.length, 3);
  const interp = topics.find((t) => t.topicId === 5607);
  assert.equal(interp.total, 4); // Não somou 4+4 das duas variações
  const ctb = topics.find((t) => t.topicId === 8453);
  assert.equal(ctb.bloco, 'Bloco II');
  assert.equal(ctb.total, 5);
});

test('extractResolvedExamPayload extrai tópicos macro, assurance, othersPct e subassuntos', () => {
  const resolvedEntry = {
    practice_exam_id: 1858,
    score: '1.000',
    enjoyment: '66.67',
    resolved_at: '2025-02-12 14:05:49',
    data: {
      number_questions: 3,
      blocks: [
        { id: 1548, name: 'Bloco I', right: 1, wrong: 1, blank: 0, score: 0 },
        { id: 1549, name: 'Bloco II', right: 1, wrong: 0, blank: 0, score: 1 },
      ],
      subjects: [
        { id: 4899, name: 'Língua Portuguesa (Português)', right: 1, wrong: 1, blank: 0, count: 2, score: 0, enjoyment: 50 },
        { id: 8199, name: 'Código de Trânsito Brasileiro - CTB', right: 1, wrong: 0, blank: 0, count: 1, score: 1, enjoyment: 100 },
      ],
      topics: [
        { id: 5358, subject_id: 4899, name: 'Sintaxe', path: 'Língua Portuguesa -> Sintaxe', right: 1, wrong: 1, blank: 0, count: 2, enjoyment: 50 },
        { id: 8453, subject_id: 8199, name: 'Capítulo III - Normas Gerais', path: 'CTB -> Capítulo III - Normas Gerais', right: 1, wrong: 0, blank: 0, count: 1, enjoyment: 100 },
      ],
      questions: [
        { id: 101, order: 1, canceled: 0, status: 'W', subject_id: 4899, topic_id: 5358, assurance: 'right' },
        { id: 102, order: 2, canceled: 0, status: 'R', subject_id: 4899, topic_id: 5358, assurance: 'kick' },
        { id: 103, order: 3, canceled: 0, status: 'R', subject_id: 8199, topic_id: 8453, assurance: 'right' },
      ],
    },
  };

  const enjoymentJson = {
    statisticOthers: {
      topics: { '5358': 62.5, '8453': 78.2 },
      subjects: { '4899': 60.1 },
    },
  };

  const revisionJson = {
    questions: [
      { id: 101, order: 1, last_status: 'W', user_assurance: 'right', subtopic: { id: 5458, name: 'Orações adjetivas', path: 'Língua Portuguesa -> Sintaxe -> Orações adjetivas' } },
      { id: 102, order: 2, last_status: 'R', user_assurance: 'kick', subtopic: { id: 5459, name: 'Crase', path: 'Língua Portuguesa -> Sintaxe -> Crase' } },
      { id: 103, order: 3, last_status: 'R', user_assurance: 'right', subtopic: { id: 8454, name: 'Preferência', path: 'CTB -> Capítulo III -> Preferência' } },
    ],
  };

  const { examRecord, simuladoImportItem } = extractResolvedExamPayload({
    teamId: 247,
    teamName: 'PRF 2025',
    examMeta: { id: 1858, title: '1º Simulado Completo - PRF 2025', number_questions: 120, type: 'full' },
    resolvedEntry,
    enjoymentJson,
    revisionJson,
  });

  assert.equal(examRecord.resolved, true);
  assert.equal(examRecord.topics.length, 2);
  const sintaxe = examRecord.topics.find((t) => t.topicId === 5358);
  assert.equal(sintaxe.othersPct, 62.5);
  assert.equal(sintaxe.assurance.rE, 1); // 1 ponto cego (errou com certeza)
  assert.equal(sintaxe.assurance.kH, 1); // 1 acerto frágil (chute)
  assert.equal(examRecord.subtopics.length, 3);
  assert.equal(simuladoImportItem.caveiraId, 'sim_1858');
  assert.equal(simuladoImportItem.data, '2025-02-12');
});

test('extractResolvedExamPayload aplica fallback para mini antigo com 1 tópico colapsado', () => {
  const resolvedEntry = {
    practice_exam_id: 1049,
    score: '1.000',
    resolved_at: '2023-02-05 12:12:57',
    data: {
      number_questions: 2,
      topics: [{ id: 8199, subject_id: 8199, name: 'CTB', right: 1, wrong: 1, blank: 0, count: 2 }],
      questions: [
        { id: 201, order: 1, status: 'R', subject_id: 8199, topic_id: 8200, assurance: 'right' },
        { id: 202, order: 2, status: 'W', subject_id: 8199, topic_id: 9588, assurance: 'doubt' },
      ],
    },
  };
  const revisionJson = {
    questions: [
      { id: 201, order: 1, last_status: 'R', user_assurance: 'right', subtopic: { id: 8200, name: 'Conceitos', path: 'CTB -> Disposições Preliminares -> Conceitos' } },
      { id: 202, order: 2, last_status: 'W', user_assurance: 'doubt', subtopic: { id: 9588, name: 'Homicídio culposo', path: 'CTB -> Crimes de Trânsito -> Homicídio culposo' } },
    ],
  };

  const { examRecord } = extractResolvedExamPayload({
    teamId: 169,
    teamName: 'PRF 2023',
    examMeta: { id: 1049, title: '2º Mini - PRF 2023', number_questions: 30, type: 'mini' },
    resolvedEntry,
    revisionJson,
  });

  assert.equal(examRecord.examType, 'mini');
  assert.equal(examRecord.topics.length, 2);
});

test('aggregateSimuladoTopics consolida simulados feitos + não feitos e cruza com banco QG', () => {
  const unresolvedExam = extractUnresolvedExamRecord({
    teamId: 329,
    teamName: 'PRF 2027 Pré-Edital',
    examMeta: { id: 2776, title: '1º Simulado - PRF 2027', number_questions: 120, type: 'full' },
    examDetailJson: {
      question_subjects: [
        {
          variation_id: 0,
          question_subjects: [
            {
              id: 8199,
              name: 'Código de Trânsito Brasileiro - CTB',
              topics: [
                { id: 8453, name: 'Capítulo III - Das Normas Gerais de Circulação e Conduta', quantity: 4 },
                { id: 9761, name: 'Anexo I', quantity: 2 },
              ],
            },
          ],
        },
      ],
    },
  });

  const resolvedPayload = extractResolvedExamPayload({
    teamId: 247,
    teamName: 'PRF 2025',
    examMeta: { id: 1858, title: '1º Simulado - PRF 2025', number_questions: 120, type: 'full' },
    resolvedEntry: {
      practice_exam_id: 1858,
      score: '2.000',
      resolved_at: '2025-02-12 14:05:49',
      data: {
        number_questions: 3,
        subjects: [{ id: 8199, name: 'Código de Trânsito Brasileiro - CTB', right: 2, wrong: 1, blank: 0, count: 3 }],
        topics: [
          { id: 8453, subject_id: 8199, name: 'Capítulo III - Das Normas Gerais de Circulação e Conduta', right: 2, wrong: 1, blank: 0, count: 3, enjoyment: 67 },
        ],
        questions: [
          { id: 1, order: 1, status: 'R', subject_id: 8199, topic_id: 8453, assurance: 'right' },
          { id: 2, order: 2, status: 'R', subject_id: 8199, topic_id: 8453, assurance: 'kick' },
          { id: 3, order: 3, status: 'W', subject_id: 8199, topic_id: 8453, assurance: 'right' },
        ],
      },
    },
  });

  const intel = {
    syncedAt: '2026-12-02T02:00:00.000Z',
    teams: [
      { teamId: 329, teamName: 'PRF 2027 Pré-Edital' },
      { teamId: 247, teamName: 'PRF 2025' },
    ],
    exams: {
      '2776': unresolvedExam,
      '1858': resolvedPayload.examRecord,
    },
  };

  const caveiraQuestions = [
    { id: 'Q1', subject: 'CTB', topic: 'Anexo I', hit: false },
    { id: 'Q2', subject: 'CTB', topic: 'Anexo I', hit: true },
  ];

  const agg = aggregateSimuladoTopics(intel, { caveiraQuestions });
  assert.equal(agg.summary.totalExams, 2);
  assert.equal(agg.summary.resolvedExams, 1);
  assert.equal(agg.summary.unresolvedExams, 1);

  const cap3 = agg.topics.find((t) => t.name.includes('Capítulo III'));
  assert.equal(cap3.totalQuestionsAll, 7); // 4 (não feito) + 3 (feito)
  assert.equal(cap3.examsCount, 2);
  assert.equal(cap3.incidencePct, 100);
  assert.equal(cap3.resolvedQuestions, 3);
  assert.equal(cap3.blindSpotErrors, 1);
  assert.equal(cap3.tacticalStatus, 'ponto_cego');

  const anexo = agg.topics.find((t) => t.name === 'Anexo I');
  assert.equal(anexo.resolvedQuestions, 0);
  assert.equal(anexo.tacticalStatus, 'nao_testado');
  assert.equal(anexo.qgBankStats.total, 2);
  assert.equal(anexo.qgBankStats.pct, 50);
});

test('isFullSimuladoExam rejeita mini-simulados e aceita simulados completos (120q)', () => {
  assert.equal(isFullSimuladoExam({ id: 1, type: 'mini', title: '1º Mini - PRF 2026', number_questions: 30 }), false);
  assert.equal(isFullSimuladoExam({ id: 2, type: 'full', title: '6º Mini (Física) - PRF 2025', number_questions: 30 }), false);
  assert.equal(isFullSimuladoExam({ id: 3, type: '', title: 'Simulado Curto', number_questions: 15 }), false);
  assert.equal(isFullSimuladoExam({ id: 4, type: 'full', title: '1º Simulado Completo - PRF 2026', number_questions: 120 }), true);
});

test('aggregateSimuladoTopics ignora mini-simulados e ordena subassuntos do mais ao menos cobrado', () => {
  const miniExam = extractUnresolvedExamRecord({
    teamId: 247,
    teamName: 'PRF 2025',
    examMeta: { id: 9991, title: '6º Mini (Física) - PRF 2025', number_questions: 30, type: 'mini' },
    examDetailJson: {
      question_subjects: [
        {
          variation_id: 0,
          question_subjects: [
            { id: 15926, name: 'Física', topics: [{ id: 15927, name: 'Mecânica', quantity: 30 }] },
          ],
        },
      ],
    },
  });

  const fullExam = extractResolvedExamPayload({
    teamId: 247,
    teamName: 'PRF 2025',
    examMeta: { id: 1858, title: '1º Simulado Completo - PRF 2025', number_questions: 120, type: 'full' },
    resolvedEntry: {
      practice_exam_id: 1858,
      score: '5.000',
      resolved_at: '2025-02-12 14:05:49',
      data: {
        number_questions: 15,
        subjects: [{ id: 15926, name: 'Física', right: 9, wrong: 6, blank: 0, count: 15 }],
        topics: [
          { id: 15927, subject_id: 15926, name: 'Mecânica', right: 9, wrong: 6, blank: 0, count: 15, enjoyment: 60 },
        ],
        questions: [
          ...Array.from({ length: 8 }, (_, i) => ({ id: i + 1, order: i + 1, status: i < 2 ? 'R' : 'W', subject_id: 15926, topic_id: 15927, assurance: 'right' })),
          ...Array.from({ length: 4 }, (_, i) => ({ id: i + 20, order: i + 20, status: 'R', subject_id: 15926, topic_id: 15927, assurance: 'right' })),
          ...Array.from({ length: 2 }, (_, i) => ({ id: i + 30, order: i + 30, status: i === 0 ? 'R' : 'W', subject_id: 15926, topic_id: 15927, assurance: 'right' })),
          { id: 40, order: 40, status: 'W', subject_id: 15926, topic_id: 15927, assurance: 'right' },
        ],
      },
    },
    revisionJson: {
      questions: [
        ...Array.from({ length: 8 }, (_, i) => ({ id: i + 1, order: i + 1, last_status: i < 2 ? 'R' : 'W', user_assurance: 'right', subtopic: { id: 10, name: 'MRUV', path: 'Física -> Mecânica -> MRUV' } })),
        ...Array.from({ length: 4 }, (_, i) => ({ id: i + 20, order: i + 20, last_status: 'R', user_assurance: 'right', subtopic: { id: 11, name: 'Colisões', path: 'Física -> Mecânica -> Colisões' } })),
        ...Array.from({ length: 2 }, (_, i) => ({ id: i + 30, order: i + 30, last_status: i === 0 ? 'R' : 'W', user_assurance: 'right', subtopic: { id: 12, name: 'Força de Atrito', path: 'Física -> Mecânica -> Força de Atrito' } })),
        { id: 40, order: 40, last_status: 'W', user_assurance: 'right', subtopic: { id: 13, name: 'Movimentos Circulares', path: 'Física -> Mecânica -> Movimentos Circulares' } },
      ],
    },
  }).examRecord;

  const agg = aggregateSimuladoTopics({
    teams: [{ teamId: 247, teamName: 'PRF 2025' }],
    exams: { '9991': miniExam, '1858': fullExam },
  });

  assert.equal(agg.summary.totalExams, 1); // Mini foi ignorado
  const mecanica = agg.topics.find((t) => t.name === 'Mecânica');
  assert.equal(mecanica.totalQuestionsAll, 15); // Não somou as 30q do mini
  assert.deepEqual(
    mecanica.subtopics.map((s) => `${s.name}:${s.total}`),
    ['MRUV:8', 'Colisões:4', 'Força de Atrito:2', 'Movimentos Circulares:1']
  );
});

test('extractUnresolvedExamFromQuestions + compactExamsWithSubtopicCatalog + groupedSubtopics + desambiguacao', () => {
  const unresolvedFull = extractUnresolvedExamFromQuestions({
    teamId: 295,
    teamName: 'PRF 2026',
    examMeta: { id: 2258, title: '1º Simulado Completo - PRF 2026', number_questions: 120, type: 'full' },
    questionsJson: {
      questions: [
        { id: 1, canceled: 0, subtopic: { id: 15952, name: 'Conceito', path: 'Física -> Mecânica -> Cinemática -> Movimento Retilíneo e Uniforme -> Conceito' } },
        { id: 2, canceled: 0, subtopic: { id: 16068, name: 'Conceito', path: 'Física -> Mecânica -> Impulso, Quantidade de Movimento e Colisões -> Colisões Mecânicas -> Conceito' } },
        { id: 3, canceled: 0, subtopic: { id: 15965, name: 'Equação Horária do Espaço', path: 'Física -> Mecânica -> Cinemática -> Movimento Retilíneo e Uniformemente Variado -> Equação Horária do Espaço' } },
        { id: 4, canceled: 0, subtopic: { id: 15968, name: 'Equação de Torricelli', path: 'Física -> Mecânica -> Cinemática -> Movimento Retilíneo e Uniformemente Variado -> Equação de Torricelli' } },
        { id: 5, canceled: 0, subtopic: { id: 15970, name: 'Gráficos', path: 'Física -> Mecânica -> Cinemática -> Movimento Retilíneo e Uniformemente Variado -> Gráficos' } },
      ],
    },
  });

  // Simulado resolvido antigo com tópico colapsado no nível da disciplina (id === subject_id)
  const resolvedCollapsed = extractResolvedExamPayload({
    teamId: 169,
    teamName: 'PRF 2023',
    examMeta: { id: 1037, title: '2º Simulado Completo - PRF 2023', number_questions: 120, type: 'full' },
    resolvedEntry: {
      practice_exam_id: 1037,
      score: '2.000',
      resolved_at: '2023-04-05 17:07:03',
      data: {
        number_questions: 2,
        subjects: [{ id: 15926, name: 'Física', right: 2, wrong: 0, blank: 0, count: 2 }],
        topics: [{ id: 15926, subject_id: 15926, name: 'Física', path: 'Física', right: 2, wrong: 0, blank: 0, count: 2 }],
        questions: [
          { id: 501, order: 1, status: 'R', subject_id: 15926, topic_id: 15927, assurance: 'right' },
          { id: 502, order: 2, status: 'R', subject_id: 15926, topic_id: 15927, assurance: 'right' },
        ],
      },
    },
    revisionJson: {
      questions: [
        { id: 501, order: 1, last_status: 'R', user_assurance: 'right', subtopic: { id: 15960, name: 'Movimento Retilíneo e Uniformemente Variado', path: 'Física -> Mecânica -> Cinemática -> Movimento Retilíneo e Uniformemente Variado' } },
        { id: 502, order: 2, last_status: 'R', user_assurance: 'right', subtopic: { id: 15968, name: 'Equação de Torricelli', path: 'Física -> Mecânica -> Cinemática -> Movimento Retilíneo e Uniformemente Variado -> Equação de Torricelli' } },
      ],
    },
  }).examRecord;

  assert.equal(resolvedCollapsed.topics[0].name, 'Mecânica');

  const compacted = compactExamsWithSubtopicCatalog({
    '2258': unresolvedFull,
    '1037': resolvedCollapsed,
  });

  const agg = aggregateSimuladoTopics({
    version: 2,
    teams: [{ teamId: 295, teamName: 'PRF 2026' }, { teamId: 169, teamName: 'PRF 2023' }],
    subtopicCatalog: compacted.subtopicCatalog,
    exams: compacted.exams,
  });

  const mecanica = agg.topics.find((t) => t.name === 'Mecânica');
  assert.equal(mecanica.totalQuestionsAll, 7);
  assert.equal(mecanica.subtopicsCoveredQuestions, 7);
  assert.equal(mecanica.examsMissingSubtopics, 0);

  // "Conceito" não colidiu e foi desambiguado pelo segmento pai
  const conceitos = mecanica.subtopics.filter((s) => s.name === 'Conceito').map((s) => s.displayName).sort();
  assert.deepEqual(conceitos, ['Colisões Mecânicas — Conceito', 'Movimento Retilíneo e Uniforme — Conceito']);

  // MRUV consolidou MRUV (1q) + Torricelli (2q) + Equação Horária (1q) + Gráficos (1q) = 5q
  const mruvGroup = mecanica.groupedSubtopics[0];
  assert.equal(mruvGroup.name, 'Movimento Retilíneo e Uniformemente Variado');
  assert.equal(mruvGroup.total, 5);
  assert.equal(mruvGroup.resolvedTotal, 2);
  assert.equal(mruvGroup.pct, 100);
});

test('groupSimuladoTopicsBySubject agrupa por disciplina, evita contagem dupla de simulados e consolida assuntos e subassuntos', () => {
  const topics = [
    {
      key: 'portugues::sintaxe',
      name: 'Sintaxe',
      subjectName: 'Língua Portuguesa',
      bloco: 'Bloco I',
      totalQuestionsAll: 10,
      resolvedQuestions: 6,
      hits: 4,
      errors: 2,
      blank: 0,
      examsCount: 2,
      totalExamsInScope: 2,
      subtopicsCoveredQuestions: 10,
      examsMissingSubtopics: 0,
      examAppearances: [{ examId: 100 }, { examId: 101 }],
      subtopics: [
        { key: 'lp::s1', name: 'Orações Adjetivas', path: 'Língua Portuguesa -> Sintaxe -> Orações Adjetivas', total: 6, resolvedTotal: 4, hits: 3, errors: 1, pct: 75 },
        { key: 'lp::s2', name: 'Crase na Sintaxe', path: 'Língua Portuguesa -> Sintaxe -> Crase na Sintaxe', total: 4, resolvedTotal: 2, hits: 1, errors: 1, pct: 50 },
      ],
      groupedSubtopics: [
        { key: 'oracoes', name: 'Orações Adjetivas', displayName: 'Orações Adjetivas', total: 6, resolvedTotal: 4, hits: 3, errors: 1, pct: 75, children: [{ name: 'Orações Adjetivas', total: 6 }] },
        { key: 'crase', name: 'Crase na Sintaxe', displayName: 'Crase na Sintaxe', total: 4, resolvedTotal: 2, hits: 1, errors: 1, pct: 50, children: [{ name: 'Crase na Sintaxe', total: 4 }] },
      ],
    },
    {
      key: 'portugues::interpretacao',
      name: 'Interpretação de Texto',
      subjectName: 'Língua Portuguesa',
      bloco: 'Bloco I',
      totalQuestionsAll: 14,
      resolvedQuestions: 14,
      hits: 10,
      errors: 4,
      blank: 0,
      examsCount: 2,
      totalExamsInScope: 2,
      subtopicsCoveredQuestions: 14,
      examsMissingSubtopics: 0,
      examAppearances: [{ examId: 100 }, { examId: 101 }],
      subtopics: [
        { key: 'lp::i1', name: 'Coesão e Coerência', path: 'Língua Portuguesa -> Interpretação -> Coesão e Coerência', total: 14, resolvedTotal: 14, hits: 10, errors: 4, pct: 71 },
      ],
      groupedSubtopics: [
        { key: 'coesao', name: 'Coesão e Coerência', displayName: 'Coesão e Coerência', total: 14, resolvedTotal: 14, hits: 10, errors: 4, pct: 71, children: [{ name: 'Coesão e Coerência', total: 14 }] },
      ],
    },
    {
      key: 'fisica::mecanica',
      name: 'Mecânica',
      subjectName: 'Física',
      bloco: 'Bloco I',
      totalQuestionsAll: 12,
      resolvedQuestions: 6,
      hits: 1,
      errors: 5,
      blank: 0,
      examsCount: 1,
      totalExamsInScope: 2,
      subtopicsCoveredQuestions: 12,
      examsMissingSubtopics: 0,
      examAppearances: [{ examId: 100 }],
      subtopics: [
        { key: 'fis::mruv', name: 'MRUV', path: 'Física -> Mecânica -> MRUV', total: 12, resolvedTotal: 6, hits: 1, errors: 5, pct: 17 },
      ],
      groupedSubtopics: [
        { key: 'mruv', name: 'MRUV', displayName: 'MRUV', total: 12, resolvedTotal: 6, hits: 1, errors: 5, pct: 17, children: [{ name: 'MRUV', total: 12 }] },
      ],
    },
  ];

  const groups = groupSimuladoTopicsBySubject(topics);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].subjectName, 'Língua Portuguesa');
  assert.equal(groups[0].rank, 1);
  assert.equal(groups[0].totalQuestionsAll, 24);
  assert.equal(groups[0].examsCount, 2); // Sem contar 100 e 101 duas vezes
  assert.equal(groups[0].incidencePct, 100);
  assert.equal(groups[0].hits, 14);
  assert.equal(groups[0].errors, 6);
  assert.equal(groups[0].pct, 70);
  assert.deepEqual(groups[0].topics.map((t) => t.name), ['Interpretação de Texto', 'Sintaxe']);
  assert.deepEqual(groups[0].exactSubtopics.map((s) => `${s.name}:${s.total}`), [
    'Coesão e Coerência:14',
    'Orações Adjetivas:6',
    'Crase na Sintaxe:4',
  ]);
  assert.equal(groups[0].exactSubtopics[0].parentTopicName, 'Interpretação de Texto');
  assert.equal(groups[0].groupedSubtopics[1].parentTopicName, 'Sintaxe');
  assert.equal(groups[1].subjectName, 'Física');
  assert.equal(groups[1].rank, 2);
});
