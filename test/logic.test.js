'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const logic = require('../logic.js');

test('logic module loads', () => {
  assert.equal(typeof logic, 'object');
});

function withMockRandom(values, fn) {
  const original = Math.random;
  let i = 0;
  Math.random = () => values[Math.min(i++, values.length - 1)];
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

test('probability constants match the existing ghouldeka production simulator', () => {
  assert.equal(logic.P_ZUGAR, 1 / 999.9);
  assert.equal(logic.P_CHARGE, 1 / 538.3);
  assert.equal(logic.P_RUSH, 1 / 7.7);
});

test('spinNormal returns a premium zugar when both draws beat the odds', () => {
  const result = withMockRandom([0, 0], () => logic.spinNormal());
  assert.deepEqual(result, { type: 'zugar', premium: true });
});

test('spinNormal returns a non-premium zugar when the second draw misses 50%', () => {
  const result = withMockRandom([0, 0.99], () => logic.spinNormal());
  assert.deepEqual(result, { type: 'zugar', premium: false });
});

test('spinNormal returns charge when only the second-tier draw beats P_CHARGE', () => {
  const result = withMockRandom([0.99, 0], () => logic.spinNormal());
  assert.deepEqual(result, { type: 'charge' });
});

test('spinNormal returns miss when every draw is at the high end', () => {
  const result = withMockRandom([0.99], () => logic.spinNormal());
  assert.deepEqual(result, { type: 'miss' });
});

test('spinRush returns true when the draw beats P_RUSH', () => {
  assert.equal(withMockRandom([0], () => logic.spinRush()), true);
});

test('spinRush returns false when the draw misses P_RUSH', () => {
  assert.equal(withMockRandom([0.99], () => logic.spinRush()), false);
});

test('spinRush hit rate converges to P_RUSH over many trials', () => {
  const N = 200000;
  let hits = 0;
  for (let i = 0; i < N; i++) {
    if (logic.spinRush()) hits++;
  }
  const rate = hits / N;
  assert.ok(
    Math.abs(rate - logic.P_RUSH) < 0.01,
    `observed rate ${rate} too far from P_RUSH ${logic.P_RUSH}`
  );
});

test('runRush pays out a small (3000) hit then ends after 5 misses', () => {
  // spinRush hit, small/big check (miss=small), then 5 miss spins to close the block
  const balls = withMockRandom([0.01, 0.99, 0.5, 0.5, 0.5, 0.5, 0.5], () => logic.runRush());
  assert.equal(balls, 2800);
});

test('runRush pays out a big (6000) hit, one uenose top-up win, then ends after 5 misses', () => {
  // hit, big check (hit=big), uenose win, uenose lose, then 5 miss spins to close the block
  const balls = withMockRandom(
    [0.01, 0.01, 0.01, 0.99, 0.5, 0.5, 0.5, 0.5, 0.5],
    () => logic.runRush()
  );
  assert.equal(balls, 5600 + 2800);
});

test('runRush pays out 0 when the initial 5-spin block is missed entirely', () => {
  const balls = withMockRandom([0.99], () => logic.runRush());
  assert.equal(balls, 0);
});

test('runRush keeps resetting the block as long as it keeps hitting small', () => {
  // hit/small, hit/small, then 5 misses
  const balls = withMockRandom(
    [0.01, 0.99, 0.01, 0.99, 0.5, 0.5, 0.5, 0.5, 0.5],
    () => logic.runRush()
  );
  assert.equal(balls, 2800 + 2800);
});

test('ballsPerSpin derives balls-per-spin from rotations-per-10000-yen', () => {
  assert.equal(logic.ballsPerSpin(250), 10);
  assert.equal(logic.ballsPerSpin(500), 5);
});

test('simulateDay with all misses spends exactly the investment needed for the cap', () => {
  // spinsPerManEn=250 -> 10 balls/spin; dailySpinCap=250 -> 2500 balls needed -> exactly 1 invest unit (10000 yen)
  const result = withMockRandom([0.99], () => logic.simulateDay(250, 250));
  assert.deepEqual(result, { profitYen: -10000, leftoverYen: 0 });
});

test('simulateDay credits a non-premium zugar win and leaves a sub-500-yen remainder', () => {
  // spin1: zugar (non-premium, +2800 balls, no RUSH). Remaining 249 spins all miss.
  const values = [0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDay(250, 250));
  assert.deepEqual(result, { profitYen: 1000, leftoverYen: 200 });
});

test('simulateDay runs a premium zugar into a RUSH session that pays no extra balls', () => {
  // spin1: zugar premium (+7000 balls) -> RUSH immediately misses its 5-spin block (+0).
  // Remaining 249 spins all miss.
  const values = [0, 0, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99];
  const result = withMockRandom(values, () => logic.simulateDay(250, 250));
  assert.deepEqual(result, { profitYen: 18000, leftoverYen: 0 });
});

test('simulateDays in cash mode runs N days and tallies snack yen from leftovers', () => {
  const values = [0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDays(250, 250, 1, 'cash'));
  assert.deepEqual(result, {
    dailyProfits: [1000],
    snacksTotalYen: 200,
    stockedBallsTotal: 0,
  });
});

test('simulateDays in stock mode tallies stocked balls instead of snack yen', () => {
  const values = [0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDays(250, 250, 1, 'stock'));
  assert.deepEqual(result, {
    dailyProfits: [1000],
    snacksTotalYen: 0,
    stockedBallsTotal: 50,
  });
});

test('computeCumulative returns the running total across days', () => {
  assert.deepEqual(logic.computeCumulative([1000, -500, 2000]), [1000, 500, 2500]);
});

test('computeSummary reports win rate, max profit, and max loss', () => {
  const summary = logic.computeSummary([1000, -500, 2000, -3000]);
  assert.deepEqual(summary, { winRate: 0.5, maxProfit: 2000, maxLoss: -3000 });
});

test('buildHistogram buckets profits into 10000-yen bins from -300000 to 300000', () => {
  const { buckets, underflow, overflow } = logic.buildHistogram([500, -500, 15000]);
  assert.equal(buckets.length, 60);
  assert.equal(buckets[30].min, 0);
  assert.equal(buckets[30].max, 10000);
  assert.equal(buckets[30].count, 1); // 500 yen
  assert.equal(buckets[29].min, -10000);
  assert.equal(buckets[29].count, 1); // -500 yen
  assert.equal(buckets[31].min, 10000);
  assert.equal(buckets[31].count, 1); // 15000 yen
  assert.equal(underflow, 0);
  assert.equal(overflow, 0);
});

test('buildHistogram treats exactly +-300000 as the edge bucket, not an outlier', () => {
  const { buckets, underflow, overflow } = logic.buildHistogram([300000, -300000]);
  assert.equal(buckets[59].count, 1); // top bucket [290000, 300000]
  assert.equal(buckets[0].count, 1); // bottom bucket [-300000, -290000)
  assert.equal(underflow, 0);
  assert.equal(overflow, 0);
});

test('buildHistogram treats anything beyond +-300000 as an outlier bucket', () => {
  const { underflow, overflow } = logic.buildHistogram([300001, -300001]);
  assert.equal(underflow, 1);
  assert.equal(overflow, 1);
});

test('UI constants expose the input range, daily-cap choices, and border reference table', () => {
  assert.equal(logic.SPIN_RATE_MIN, 150);
  assert.equal(logic.SPIN_RATE_MAX, 450);
  assert.deepEqual(logic.DAILY_SPIN_CAP_OPTIONS, [1000, 2000, 3000, 4000]);
  assert.equal(logic.DEFAULT_DAILY_SPIN_CAP, 4000);
  assert.deepEqual(logic.BORDER_TABLE, [
    { label: '等価', spins: 301 },
    { label: '3.5円（28個）', spins: 31.8 },
    { label: '3.3円（30個）', spins: 32.8 },
    { label: '3.0円（33個）', spins: 34.3 },
    { label: '2.5円（40個）', spins: 37.5 },
  ]);
});
