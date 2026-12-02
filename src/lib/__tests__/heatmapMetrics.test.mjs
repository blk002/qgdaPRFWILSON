import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatHeatmapTooltipDate,
  formatHeatmapDuration,
  formatHeatmapDayStudyTime,
  computeHeatmapSummary,
  computeHeatmapDayMetrics,
} from '../heatmapMetrics.js';

test('formatHeatmapTooltipDate formata no padrão "Qua, 2/Dez/2026"', () => {
  assert.equal(formatHeatmapTooltipDate(new Date(2026, 11, 2)), 'Qua, 2/Dez/2026');
  assert.equal(formatHeatmapTooltipDate(new Date(2026, 0, 4)), 'Dom, 4/Jan/2026');
  assert.equal(formatHeatmapTooltipDate(new Date(2026, 1, 14)), 'Sáb, 14/Fev/2026');
});

test('formatHeatmapDuration e formatHeatmapDayStudyTime formatam minutos e horas', () => {
  assert.equal(formatHeatmapDuration(0), '0 min');
  assert.equal(formatHeatmapDuration(43), '43 min');
  assert.equal(formatHeatmapDuration(60), '1h');
  assert.equal(formatHeatmapDuration(125), '2h 05m');
  assert.equal(formatHeatmapDayStudyTime(1), '1 min estudado');
  assert.equal(formatHeatmapDayStudyTime(43), '43 min estudados');
  assert.equal(formatHeatmapDayStudyTime(90), '1h 30m estudados');
});

test('computeHeatmapSummary e computeHeatmapDayMetrics somam teoria + tempo real das questões sem dupla contagem', () => {
  const studyHistory = {
    '2026-12-01': 60, // 1h teoria
    '2026-12-02': 43, // 43m teoria
  };
  const caveiraQuestions = [
    {
      id: 'Q1',
      hit: true,
      durationSeconds: 180,
      timestamp: '2026-12-02T14:00:00',
      attempts: [{ timestamp: '2026-12-02T14:00:00', hit: true, durationSeconds: 180 }],
    },
    {
      id: 'Q2',
      hit: false,
      durationSeconds: 120,
      timestamp: '2026-12-02T14:05:00',
      // 2 tentativas em dias diferentes
      attempts: [
        { timestamp: '2026-12-01T10:00:00', hit: false, durationSeconds: 90 },
        { timestamp: '2026-12-02T14:05:00', hit: true, durationSeconds: 120 },
      ],
    },
    {
      id: 'Q3',
      hit: true,
      durationSeconds: 60,
      timestamp: '2026-12-03T09:00:00',
      // fallback para q.durationSeconds quando single attempt tem 0
      attempts: [{ timestamp: '2026-12-03T09:00:00', hit: true, durationSeconds: 0 }],
    },
    {
      id: 'Q4',
      hit: true,
      durationSeconds: 0,
      timestamp: '2026-12-04T09:00:00',
      // legado sem tempo registrado
    },
  ];

  const summary = computeHeatmapSummary(studyHistory, caveiraQuestions);
  // Teoria: 103 min; Questões: 180 + 90 + 120 + 60 = 450s = 7.5 min -> total = 111 min (1h 51m)
  assert.equal(summary.totalTheoryMinutes, 103);
  assert.equal(summary.totalQuestionSeconds, 450);
  assert.equal(summary.totalQuestionMinutesDisplay, 8);
  assert.equal(summary.totalCombinedMinutes, 111);
  assert.equal(summary.totalQuestionsCount, 4);

  const day2 = computeHeatmapDayMetrics(studyHistory['2026-12-02'], summary.byDate['2026-12-02']);
  // 43m teoria + 300s (5m) questões = 48m
  assert.equal(day2.theoryMinutes, 43);
  assert.equal(day2.questionMinutes, 5);
  assert.equal(day2.totalMinutes, 48);
  assert.equal(day2.effectiveLoad, 48);
  assert.equal(day2.qTotal, 2);
  assert.equal(day2.qHits, 2);
  assert.equal(day2.qAccPct, 100);
  assert.equal(day2.hasQuestionTime, true);

  const day3 = computeHeatmapDayMetrics(0, summary.byDate['2026-12-03']);
  assert.equal(day3.totalMinutes, 1);
  assert.equal(day3.questionMinutes, 1);
  assert.equal(day3.effectiveLoad, 1);

  // Legado sem duração: usa qTotal * 2 apenas na intensidade visual, sem inflar minutos estudados
  const day4 = computeHeatmapDayMetrics(0, summary.byDate['2026-12-04']);
  assert.equal(day4.totalMinutes, 0);
  assert.equal(day4.hasQuestionTime, false);
  assert.equal(day4.effectiveLoad, 2);
});
