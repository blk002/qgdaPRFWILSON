import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFsrsRetention,
  calculateFsrsInterval,
  stepFsrs5Card,
  simulateFsrsIntervalLadder,
  simulateFsrsWorkloadProjection,
} from '../fsrsEngine.js';

test('FSRS-5 oficial: escadas naturais de Bom (3) para 90% e 92%', () => {
  assert.deepEqual(simulateFsrsIntervalLadder(0.90, 3, 5), [3, 11, 35, 101, 270]);
  assert.deepEqual(simulateFsrsIntervalLadder(0.92, 3, 5), [2, 6, 17, 44, 106]);
  assert.equal(clampFsrsRetention(0.75), 0.80);
  assert.equal(clampFsrsRetention(0.99), 0.97);
});

test('FSRS-5 oficial: monotonicidade — maior retenção gera intervalos menores e carga diária maior', () => {
  const r85 = simulateFsrsWorkloadProjection({ desiredRetention: 0.85, newCardsPerDay: 5, horizonDays: 90 });
  const r90 = simulateFsrsWorkloadProjection({ desiredRetention: 0.90, newCardsPerDay: 5, horizonDays: 90 });
  const r95 = simulateFsrsWorkloadProjection({ desiredRetention: 0.95, newCardsPerDay: 5, horizonDays: 90 });

  assert.ok(r85.goodLadder[2] > r90.goodLadder[2], '85% deve ter intervalo maior que 90%');
  assert.ok(r90.goodLadder[2] > r95.goodLadder[2], '90% deve ter intervalo maior que 95%');
  assert.ok(r85.avgPerDay < r90.avgPerDay, `Esperado avg(85%)=${r85.avgPerDay} < avg(90%)=${r90.avgPerDay}`);
  assert.ok(r90.avgPerDay < r95.avgPerDay, `Esperado avg(90%)=${r90.avgPerDay} < avg(95%)=${r95.avgPerDay}`);
});

test('stepFsrs5Card: falha (Again=1) reduz estabilidade e agenda para +1 dia', () => {
  const afterGood = stepFsrs5Card({ stability: 15, difficulty: 5.5, elapsedDays: 15 }, 3, { desiredRetention: 0.90 });
  const afterAgain = stepFsrs5Card(
    { stability: afterGood.stability, difficulty: afterGood.difficulty, elapsedDays: afterGood.nextInterval },
    1,
    { desiredRetention: 0.90 }
  );

  assert.equal(afterAgain.nextInterval, 1);
  assert.ok(afterAgain.stability < afterGood.stability);
  assert.ok(calculateFsrsInterval(afterAgain.stability, 0.90) >= 1);
});
