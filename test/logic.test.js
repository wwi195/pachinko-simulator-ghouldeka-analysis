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
  const result = withMockRandom([0.99], () => logic.simulateDay(250, 250, 4));
  assert.deepEqual(result, { profitYen: -10000, leftoverYen: 0, toushiYen: 10000 });
});

test('simulateDay credits a non-premium zugar win and leaves a sub-500-yen remainder', () => {
  // spin1: zugar (non-premium, +2800 balls, no RUSH). Remaining 249 spins all miss.
  const values = [0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDay(250, 250, 4));
  assert.deepEqual(result, { profitYen: 1000, leftoverYen: 200, toushiYen: 10000 });
});

test('simulateDay runs a premium zugar into a RUSH session that pays no extra balls', () => {
  // spin1: zugar premium (+7000 balls) -> RUSH immediately misses its 5-spin block (+0).
  // Remaining 249 spins all miss.
  const values = [0, 0, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99];
  const result = withMockRandom(values, () => logic.simulateDay(250, 250, 4));
  assert.deepEqual(result, { profitYen: 18000, leftoverYen: 0, toushiYen: 10000 });
});

test('simulateDay settles at a non-等価 exchange rate while the investment side stays pegged to 4円/球', () => {
  // Same non-premium zugar win as above (mochiDama ends at 2800 balls), but cashed out at 3.57円/球
  // instead of 4円/球: 2800*3.57=9996 -> floor to 9500 -> leftover 496 -> profit 9500-10000=-500
  const values = [0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDay(250, 250, 3.57));
  assert.deepEqual(result, { profitYen: -500, leftoverYen: 496, toushiYen: 10000 });
});

test('simulateDayUntilEvent(zugar) stops right after a non-premium hit (no RUSH to play out)', () => {
  // 3 misses (2 draws each), then a non-premium zugar hit on spin 4 -> stop immediately after payout.
  // spinsPerManEn=250 -> 10 balls/spin. 4 spins cost 40 balls, covered by the single 2500-ball invest unit.
  // mochiDama after 4 cost-deductions = 2500-40 = 2460, +2800 payout = 5260.
  // totalYen(4円)=21040 -> floor to 21000 -> leftover 40 -> profit 21000-10000=11000
  const values = [0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDayUntilEvent(250, 'zugar', 4));
  assert.deepEqual(result, { profitYen: 11000, leftoverYen: 40, toushiYen: 10000 });
});

test('simulateDayUntilEvent(zugar) plays a premium hit\'s RUSH out to completion before stopping', () => {
  // Same 3 misses + hit on spin 4, but this time premium (+7000), RUSH immediately misses its block (+0).
  // mochiDama = 2460 + 7000 + 0 = 9460. totalYen(4円)=37840 -> floor 37500 -> leftover 340 -> profit 27500
  const values = [0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0, 0, 0.99, 0.99, 0.99, 0.99, 0.99];
  const result = withMockRandom(values, () => logic.simulateDayUntilEvent(250, 'zugar', 4));
  assert.deepEqual(result, { profitYen: 27500, leftoverYen: 340, toushiYen: 10000 });
});

test('simulateDayUntilEvent(rush) ignores a non-premium hit and keeps playing until a RUSH-triggering hit', () => {
  // spin1-2 miss, spin3 non-premium zugar hit (+2800, does NOT stop in 'rush' mode), spin4 miss,
  // spin5 premium zugar hit (+7000, RUSH immediately misses its block +0) -> stop.
  // mochiDama: 2490(after spin1 borrow) -10(spin2) -10(spin3 cost)+2800(spin3 payout) -10(spin4) -10(spin5 cost)+7000+0
  //           = 2490-10-10+2800-10-10+7000 = 12250. totalYen(4円)=49000 -> exact multiple of 500 -> leftover 0
  const values = [
    0.99, 0.99, // spin1 miss
    0.99, 0.99, // spin2 miss
    0, 0.99,    // spin3 zugar, non-premium
    0.99, 0.99, // spin4 miss
    0, 0,       // spin5 zugar, premium
    0.99, 0.99, 0.99, 0.99, 0.99, // RUSH: 5 misses, ends with 0 balls
  ];
  const result = withMockRandom(values, () => logic.simulateDayUntilEvent(250, 'rush', 4));
  assert.deepEqual(result, { profitYen: 39000, leftoverYen: 0, toushiYen: 10000 });
});

test('simulateDayUntilEvent stops after EVENT_MODE_SPIN_CAP spins even if the triggering event never occurs', () => {
  // All misses forever: without a cap this would loop indefinitely waiting for a zugar hit.
  // spinsPerManEn=250 -> 10 balls/spin. 4000 spins * 10 balls = 40000 balls = exactly 16 invest units (160000 yen).
  assert.equal(logic.EVENT_MODE_SPIN_CAP, 4000);
  const result = withMockRandom([0.99], () => logic.simulateDayUntilEvent(250, 'zugar', 4));
  assert.deepEqual(result, { profitYen: -160000, leftoverYen: 0, toushiYen: 160000 });
});

test('simulateDays in cash mode runs N days and tallies snack yen from leftovers', () => {
  const values = [0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDays(250, 250, 1, 'cash', 4));
  assert.deepEqual(result, {
    dailyProfits: [1000],
    snacksTotalYen: 200,
    stockedBallsTotal: 0,
    totalToushiYen: 10000,
    totalLeftoverYen: 200,
  });
});

test('simulateDays in stock mode tallies stocked balls instead of snack yen', () => {
  const values = [0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDays(250, 250, 1, 'stock', 4));
  assert.deepEqual(result, {
    dailyProfits: [1000],
    snacksTotalYen: 0,
    stockedBallsTotal: 50,
    totalToushiYen: 10000,
    totalLeftoverYen: 200,
  });
});

test('simulateDays dispatches to simulateDayUntilEvent when given a string day-end mode', () => {
  // Same sequence as the "simulateDayUntilEvent(zugar) stops right after a non-premium hit" test above
  const values = [0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDays(250, 'zugar', 1, 'cash', 4));
  assert.deepEqual(result.dailyProfits, [11000]);
  assert.equal(result.totalToushiYen, 10000);
  assert.equal(result.totalLeftoverYen, 40);
});

test('simulateDays reprices the cash-mode leftover (snacks) at the fixed 4円/球 rate, not the selected exchange rate', () => {
  // Same day as the "settles at a non-等価 exchange rate" test: leftoverYen=496 at 3.57円/球,
  // i.e. 496/3.57 leftover balls. Snacks should be priced at the fixed 4円/球 purchase rate instead,
  // while totalLeftoverYen (used for the overall 還元率 calc) stays at the actual exchange rate.
  const values = [0, 0.99];
  const result = withMockRandom(values, () => logic.simulateDays(250, 250, 1, 'cash', 3.57));
  const expectedSnacksYen = (496 / 3.57) * 4;
  assert.equal(result.dailyProfits[0], -500);
  assert.ok(Math.abs(result.snacksTotalYen - expectedSnacksYen) < 1e-9);
  assert.notEqual(result.snacksTotalYen, 496);
  assert.equal(result.totalLeftoverYen, 496);
});

test('computeCumulative returns the running total across days', () => {
  assert.deepEqual(logic.computeCumulative([1000, -500, 2000]), [1000, 500, 2500]);
});

test('computeSummary reports win rate, max profit, and max loss', () => {
  const summary = logic.computeSummary([1000, -500, 2000, -3000]);
  assert.deepEqual(summary, { winRate: 0.5, maxProfit: 2000, maxLoss: -3000 });
});

test('computeReturnRate expresses total return (profit + investment + leftover) as a percentage of investment', () => {
  // day returned profit 1000 on a 10000-yen investment, with a 200-yen leftover still inside the machine's payout
  const rate = logic.computeReturnRate([1000], 10000, 200);
  assert.ok(Math.abs(rate - 112) < 1e-9, `expected ~112, got ${rate}`);
});

test('computeReturnRate returns 0 when there was no investment', () => {
  assert.equal(logic.computeReturnRate([], 0, 0), 0);
});

test('floorToSettlementUnit rounds down to the nearest 500 yen', () => {
  assert.equal(logic.floorToSettlementUnit(1999), 1500);
  assert.equal(logic.floorToSettlementUnit(2000), 2000);
  assert.equal(logic.floorToSettlementUnit(499), 0);
});

test('DRAW_THRESHOLD_YEN is 10000 yen', () => {
  assert.equal(logic.DRAW_THRESHOLD_YEN, 10000);
});

test('computeOutcomeCounts classifies days as win/loss/draw using +-drawThreshold', () => {
  const counts = logic.computeOutcomeCounts([15000, -15000, 5000, -5000, 10000, -10000, 0], 10000);
  assert.deepEqual(counts, { winDays: 1, lossDays: 1, drawDays: 5 });
});

test('buildHistogram uses 1万円 bins from -15万 to 15万 and 5万円 bins out to -25万/40万', () => {
  const { buckets } = logic.buildHistogram([]);
  assert.equal(buckets.length, 37);
  assert.deepEqual(buckets[0], { min: -250000, max: -200000, label: '-21〜-25万', count: 0 });
  assert.deepEqual(buckets[1], { min: -200000, max: -150000, label: '-16〜-20万', count: 0 });
  assert.deepEqual(buckets[2], { min: -150000, max: -140000, label: '-15〜-14万', count: 0 });
  assert.deepEqual(buckets[17], { min: 0, max: 10000, label: '0〜1万', count: 0 });
  assert.deepEqual(buckets[31], { min: 140000, max: 150000, label: '14〜15万', count: 0 });
  assert.deepEqual(buckets[32], { min: 150000, max: 200000, label: '16〜20万', count: 0 });
  assert.deepEqual(buckets[33], { min: 200000, max: 250000, label: '21〜25万', count: 0 });
  assert.deepEqual(buckets[36], { min: 350000, max: 400000, label: '36〜40万', count: 0 });
});

test('buildHistogram sorts profits into the right coarse or fine bucket', () => {
  const { buckets, underflow, overflow } = logic.buildHistogram([
    -260000, // underflow (below -25万)
    -250000, // edge -> last coarse loss bucket
    -180000, // coarse loss bucket
    500, // fine bucket
    220000, // coarse profit bucket
    400000, // edge -> last coarse profit bucket
    400001, // overflow (above 40万)
  ]);
  assert.equal(buckets[0].count, 1); // -250000
  assert.equal(buckets[1].count, 1); // -180000
  assert.equal(buckets[17].count, 1); // 500 yen
  assert.equal(buckets[33].count, 1); // 220000
  assert.equal(buckets[36].count, 1); // 400000
  assert.equal(underflow, 1);
  assert.equal(overflow, 1);
});

test('UI constants expose the input range, day-end choices, and border reference table', () => {
  assert.equal(logic.SPIN_RATE_MIN, 150);
  assert.equal(logic.SPIN_RATE_MAX, 450);
  assert.deepEqual(logic.DAY_END_OPTIONS, [
    { value: 1000, label: '1000回転' },
    { value: 2000, label: '2000回転' },
    { value: 3000, label: '3000回転' },
    { value: 4000, label: '4000回転' },
    { value: 'zugar', label: '図柄揃い即やめ' },
    { value: 'rush', label: 'RUSH即やめ' },
  ]);
  assert.equal(logic.DEFAULT_DAY_END_MODE, 4000);
  assert.deepEqual(logic.EXCHANGE_RATE_OPTIONS, [
    { label: '等価', yenPerBall: 4 },
    { label: '3.57円交換', yenPerBall: 3.57 },
    { label: '3.33円交換', yenPerBall: 3.33 },
    { label: '2.5円交換', yenPerBall: 2.5 },
  ]);
  assert.equal(logic.DEFAULT_EXCHANGE_YEN_PER_BALL, 4);
  assert.deepEqual(logic.BORDER_TABLE, [
    { label: '等価', spins: 301 },
    { label: '3.5円（28個）', spins: 318 },
    { label: '3.3円（30個）', spins: 328 },
    { label: '3.0円（33個）', spins: 343 },
    { label: '2.5円（40個）', spins: 375 },
  ]);
});
