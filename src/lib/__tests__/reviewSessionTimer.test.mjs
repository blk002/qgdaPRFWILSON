import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatStopwatchHMS,
  computeElapsedSeconds,
  computeReviewCreditMinutes,
  sanitizeSubjectOnlyLabel,
  summarizeDueReviewsBySubject,
} from '../reviewSessionTimer.js';

test('formatStopwatchHMS formats MM:SS under 1h and HH:MM:SS from 1h+', () => {
  assert.equal(formatStopwatchHMS(0), '00:00');
  assert.equal(formatStopwatchHMS(65), '01:05');
  assert.equal(formatStopwatchHMS(3661), '01:01:01');
  assert.equal(formatStopwatchHMS(-12), '00:00');
});

test('computeElapsedSeconds adds real wall-clock delta when running and clamps negatives', () => {
  assert.equal(computeElapsedSeconds(30, null, 10000), 30);
  assert.equal(computeElapsedSeconds(30, 1000, 16500), 45);
  assert.equal(computeElapsedSeconds(10, 5000, 3000), 10);
});

test('computeReviewCreditMinutes credits whole minutes during session and rounds remainder on flush', () => {
  assert.deepEqual(computeReviewCreditMinutes(135, { flushRemainder: false }), {
    creditedMinutes: 2,
    remainingSeconds: 15,
  });

  // First flush >= 15s gets 1 minute when totalCreditedSoFar === 0
  assert.deepEqual(
    computeReviewCreditMinutes(20, { flushRemainder: true, totalCreditedSoFar: 0 }),
    { creditedMinutes: 1, remainingSeconds: 0 }
  );

  // Under 15s does not credit
  assert.deepEqual(
    computeReviewCreditMinutes(12, { flushRemainder: true, totalCreditedSoFar: 0 }),
    { creditedMinutes: 0, remainingSeconds: 0 }
  );

  // Subsequent flushes need >= 30s to round up
  assert.deepEqual(
    computeReviewCreditMinutes(80, { flushRemainder: true, totalCreditedSoFar: 2 }),
    { creditedMinutes: 1, remainingSeconds: 0 }
  );
  assert.deepEqual(
    computeReviewCreditMinutes(95, { flushRemainder: true, totalCreditedSoFar: 2 }),
    { creditedMinutes: 2, remainingSeconds: 0 }
  );
});

test('sanitizeSubjectOnlyLabel removes [Caveira Q*] prefix and topic trail arrows', () => {
  assert.equal(
    sanitizeSubjectOnlyLabel(
      '[Caveira Q75808] Língua Portuguesa -> Sintaxe -> Sujeito simples'
    ),
    'Língua Portuguesa'
  );
  assert.equal(
    sanitizeSubjectOnlyLabel('Direito Penal ➔ Crimes contra a Administração Pública'),
    'Direito Penal'
  );
  assert.equal(sanitizeSubjectOnlyLabel('Legislação de Trânsito'), 'Legislação de Trânsito');
  assert.equal(sanitizeSubjectOnlyLabel('', 'PRF'), 'PRF');
});

test('summarizeDueReviewsBySubject groups counts strictly by subject name without topic spoilers', () => {
  const subjects = {
    sub_pt: { name: 'Língua Portuguesa' },
    sub_fis: { name: 'Física' },
  };
  const dueReviews = [
    {
      id: '1',
      subjectId: 'sub_pt',
      topicName: 'Língua Portuguesa -> Sintaxe -> Sujeito simples',
    },
    {
      id: '2',
      customSubjectName: 'Língua Portuguesa',
      topicName: '[Caveira Q100] Língua Portuguesa -> Crase',
    },
    {
      id: '3',
      subjectId: 'sub_fis',
      questionData: { canonicalSubject: 'Física', topic: 'Queda Livre' },
    },
  ];

  assert.deepEqual(summarizeDueReviewsBySubject(dueReviews, subjects), [
    { name: 'Língua Portuguesa', count: 2 },
    { name: 'Física', count: 1 },
  ]);
});
