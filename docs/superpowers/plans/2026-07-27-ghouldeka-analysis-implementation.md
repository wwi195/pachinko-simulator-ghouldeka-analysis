# pachinko-simulator-ghouldeka-analysis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a no-production, statistics-only long-term profit/loss simulator for the "e東京喔種 超デカ超一撃ver" pachinko machine, so the user can judge whether a given rotation rate is worth playing over many simulated days.

**Architecture:** Pure-function probability/economy engine in `logic.js` (unit-tested with `node:test`, no DOM dependency), a static `index.html`/`style.css` form+results shell, and a thin `app.js` that wires form inputs to `logic.js` calls and renders two Chart.js charts (cumulative line chart, daily-profit histogram). No build step — everything runs by opening `index.html` in a browser, with `logic.js` loaded before `app.js` via plain `<script>` tags (classic scripts share one global scope, so functions/consts declared in `logic.js` are directly callable from `app.js` without a `window.` prefix or module system).

**Tech Stack:** Vanilla HTML/CSS/JS, Chart.js (via CDN `<script>` tag), Node's built-in `node:test` + `node:assert/strict` for unit tests.

---

## Reference: full `logic.js` behavior this plan builds incrementally

- `P_ZUGAR = 1/999.9`, `P_CHARGE = 1/538.3`, `P_RUSH = 1/7.7` (values taken as-is from the existing `pachinko-simulator-ghouldeka/script.js`)
- 先バレ(false_enzoku) is intentionally NOT implemented — it has zero effect on balance in the existing production simulator, so it's dropped entirely for this stats-only tool
- Normal-mode spin: zugar (50% → +2800 balls, stays normal / 50% → +7000 balls, enters RUSH) / charge (+280 balls) / miss
- RUSH: 5-spin block, 1/7.7 hit chance per spin. A hit resets the block to 5 remaining. Hit outcome is 50/50: "big" (+5600 balls, then a 50%-per-try 追加ジャッジ loop that keeps adding +2800 balls until it misses — RUSH itself does NOT end when the top-up judge misses, the block just resets to 5) or "small" (+2800 balls, block resets to 5 immediately). RUSH ends only when a full 5-spin block passes with zero hits.
- Day economy: balls are the primary unit (`mochiDama`/`toushi`, matching the existing ghouldeka's model). Spin cost in balls is derived from the user's chosen rotations-per-10000-yen so that 2500 balls = 10000 yen (4 yen/ball) stays consistent. A day runs a fixed number of **normal-mode** spins only (RUSH spins are free/uncounted) chosen from `{1000, 2000, 3000, 4000}`; if the cap is reached mid-RUSH, the RUSH is allowed to finish before the day ends.
- Day settlement: final balls → yen at 4 yen/ball → floor to the nearest 500 yen → minus that day's investment = that day's profit. The floored-off remainder is either discarded (cash mode, tallied as "snacks") or accumulated into a display-only running total (stock/貯玉 mode). Each day is an independent trial — no carryover to the next day either way.

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`
- Create: `logic.js`
- Create: `test/logic.test.js`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "pachinko-simulator-ghouldeka-analysis",
  "private": true,
  "version": "0.1.0",
  "scripts": {
    "test": "node --test \"test/**/*.test.js\""
  }
}
```

- [ ] **Step 2: Create an empty `logic.js` with the dual Node/browser export shell**

```js
'use strict';

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {};
}
```

- [ ] **Step 3: Create `test/logic.test.js` with a smoke test**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const logic = require('../logic.js');

test('logic module loads', () => {
  assert.equal(typeof logic, 'object');
});
```

- [ ] **Step 4: Run the test to confirm the harness works**

Run: `npm test`
Expected: 1 test passing (`logic module loads`)

- [ ] **Step 5: Commit**

```bash
git add package.json logic.js test/logic.test.js
git commit -m "chore: scaffold project with node:test harness"
```

---

### Task 2: Normal-mode and RUSH-spin probability primitives

**Files:**
- Modify: `logic.js`
- Modify: `test/logic.test.js`

- [ ] **Step 1: Write failing tests for the constants and `spinNormal`/`spinRush`**

Append to `test/logic.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `logic.P_ZUGAR` is undefined, `logic.spinNormal is not a function`, etc.

- [ ] **Step 3: Implement the constants and both spin functions in `logic.js`**

Replace the contents of `logic.js` with:

```js
'use strict';

const P_ZUGAR = 1 / 999.9;
const P_CHARGE = 1 / 538.3;
const P_RUSH = 1 / 7.7;

function rand() {
  return Math.random();
}

function spinNormal() {
  if (rand() < P_ZUGAR) {
    const premium = rand() < 0.5;
    return { type: 'zugar', premium };
  }
  if (rand() < P_CHARGE) {
    return { type: 'charge' };
  }
  return { type: 'miss' };
}

function spinRush() {
  return rand() < P_RUSH;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    P_ZUGAR,
    P_CHARGE,
    P_RUSH,
    spinNormal,
    spinRush,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 5: Commit**

```bash
git add logic.js test/logic.test.js
git commit -m "feat: add normal-mode and RUSH-spin probability primitives"
```

---

### Task 3: RUSH session simulation (`runRush`)

**Files:**
- Modify: `logic.js`
- Modify: `test/logic.test.js`

- [ ] **Step 1: Write failing tests for `runRush`**

Append to `test/logic.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `logic.runRush is not a function`

- [ ] **Step 3: Implement `runRush` in `logic.js`**

Add above the `module.exports` block in `logic.js`:

```js
const RUSH_BLOCK_SIZE = 5;

function runRush() {
  let ballsWon = 0;
  let remaining = RUSH_BLOCK_SIZE;

  while (remaining > 0) {
    remaining--;
    if (spinRush()) {
      remaining = RUSH_BLOCK_SIZE;
      const big = rand() < 0.5;
      if (big) {
        ballsWon += 5600;
        let continuing = true;
        while (continuing) {
          continuing = rand() < 0.5;
          if (continuing) ballsWon += 2800;
        }
      } else {
        ballsWon += 2800;
      }
    }
  }

  return ballsWon;
}
```

Update the `module.exports` block to add `RUSH_BLOCK_SIZE` and `runRush`:

```js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    P_ZUGAR,
    P_CHARGE,
    P_RUSH,
    spinNormal,
    spinRush,
    RUSH_BLOCK_SIZE,
    runRush,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 5: Commit**

```bash
git add logic.js test/logic.test.js
git commit -m "feat: add RUSH session simulation with 5-spin block and top-up loop"
```

---

### Task 4: Day economy (`simulateDay`)

**Files:**
- Modify: `logic.js`
- Modify: `test/logic.test.js`

- [ ] **Step 1: Write failing tests for `ballsPerSpin` and `simulateDay`**

Append to `test/logic.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `logic.ballsPerSpin is not a function`, `logic.simulateDay is not a function`

- [ ] **Step 3: Implement `ballsPerSpin` and `simulateDay` in `logic.js`**

Add above the `module.exports` block in `logic.js`:

```js
const BALL_YEN = 4;
const SETTLEMENT_UNIT_YEN = 500;
const YEN_PER_INVEST_UNIT = 10000;
const BALLS_PER_INVEST_UNIT = YEN_PER_INVEST_UNIT / BALL_YEN;

function ballsPerSpin(spinsPerManEn) {
  return BALLS_PER_INVEST_UNIT / spinsPerManEn;
}

function simulateDay(spinsPerManEn, dailySpinCap) {
  const costPerSpin = ballsPerSpin(spinsPerManEn);
  let mochiDama = 0;
  let toushi = 0;

  for (let spinIndex = 0; spinIndex < dailySpinCap; spinIndex++) {
    if (mochiDama >= costPerSpin) {
      mochiDama -= costPerSpin;
    } else {
      const shortfall = costPerSpin - mochiDama;
      const units = Math.ceil(shortfall / BALLS_PER_INVEST_UNIT);
      toushi += units * YEN_PER_INVEST_UNIT;
      mochiDama += units * BALLS_PER_INVEST_UNIT - shortfall;
    }

    const result = spinNormal();
    if (result.type === 'zugar') {
      if (result.premium) {
        mochiDama += 7000 + runRush();
      } else {
        mochiDama += 2800;
      }
    } else if (result.type === 'charge') {
      mochiDama += 280;
    }
  }

  const totalYen = mochiDama * BALL_YEN;
  const settledYen = Math.floor(totalYen / SETTLEMENT_UNIT_YEN) * SETTLEMENT_UNIT_YEN;
  const leftoverYen = totalYen - settledYen;
  const profitYen = settledYen - toushi;

  return { profitYen, leftoverYen };
}
```

Update the `module.exports` block:

```js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    P_ZUGAR,
    P_CHARGE,
    P_RUSH,
    spinNormal,
    spinRush,
    RUSH_BLOCK_SIZE,
    runRush,
    BALL_YEN,
    SETTLEMENT_UNIT_YEN,
    YEN_PER_INVEST_UNIT,
    BALLS_PER_INVEST_UNIT,
    ballsPerSpin,
    simulateDay,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 5: Commit**

```bash
git add logic.js test/logic.test.js
git commit -m "feat: add ball-based day economy and 500-yen settlement"
```

---

### Task 5: Multi-day aggregation (`simulateDays`, `computeCumulative`, `computeSummary`)

**Files:**
- Modify: `logic.js`
- Modify: `test/logic.test.js`

- [ ] **Step 1: Write failing tests**

Append to `test/logic.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `logic.simulateDays is not a function`, etc.

- [ ] **Step 3: Implement in `logic.js`**

Add above the `module.exports` block:

```js
function simulateDays(spinsPerManEn, dailySpinCap, days, settlementMode) {
  const dailyProfits = [];
  let snacksTotalYen = 0;
  let stockedBallsTotal = 0;

  for (let day = 0; day < days; day++) {
    const { profitYen, leftoverYen } = simulateDay(spinsPerManEn, dailySpinCap);
    dailyProfits.push(profitYen);
    if (settlementMode === 'cash') {
      snacksTotalYen += leftoverYen;
    } else {
      stockedBallsTotal += leftoverYen / BALL_YEN;
    }
  }

  return { dailyProfits, snacksTotalYen, stockedBallsTotal };
}

function computeCumulative(dailyProfits) {
  const cumulative = [];
  let running = 0;
  for (const profit of dailyProfits) {
    running += profit;
    cumulative.push(running);
  }
  return cumulative;
}

function computeSummary(dailyProfits) {
  const winDays = dailyProfits.filter((profit) => profit > 0).length;
  return {
    winRate: dailyProfits.length > 0 ? winDays / dailyProfits.length : 0,
    maxProfit: Math.max(...dailyProfits),
    maxLoss: Math.min(...dailyProfits),
  };
}
```

Update the `module.exports` block:

```js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    P_ZUGAR,
    P_CHARGE,
    P_RUSH,
    spinNormal,
    spinRush,
    RUSH_BLOCK_SIZE,
    runRush,
    BALL_YEN,
    SETTLEMENT_UNIT_YEN,
    YEN_PER_INVEST_UNIT,
    BALLS_PER_INVEST_UNIT,
    ballsPerSpin,
    simulateDay,
    simulateDays,
    computeCumulative,
    computeSummary,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 5: Commit**

```bash
git add logic.js test/logic.test.js
git commit -m "feat: add multi-day aggregation, cumulative totals, and summary stats"
```

---

### Task 6: Daily-profit histogram (`buildHistogram`)

**Files:**
- Modify: `logic.js`
- Modify: `test/logic.test.js`

- [ ] **Step 1: Write failing tests**

Append to `test/logic.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `logic.buildHistogram is not a function`

- [ ] **Step 3: Implement `buildHistogram` in `logic.js`**

Add above the `module.exports` block:

```js
const HISTOGRAM_BUCKET_WIDTH = 10000;
const HISTOGRAM_LIMIT = 300000;

function buildHistogram(dailyProfits) {
  const bucketCount = (HISTOGRAM_LIMIT * 2) / HISTOGRAM_BUCKET_WIDTH;
  const buckets = [];
  for (let i = 0; i < bucketCount; i++) {
    const min = -HISTOGRAM_LIMIT + i * HISTOGRAM_BUCKET_WIDTH;
    buckets.push({ min, max: min + HISTOGRAM_BUCKET_WIDTH, count: 0 });
  }

  let underflow = 0;
  let overflow = 0;

  for (const profit of dailyProfits) {
    if (profit < -HISTOGRAM_LIMIT) {
      underflow++;
    } else if (profit > HISTOGRAM_LIMIT) {
      overflow++;
    } else {
      let index = Math.floor((profit + HISTOGRAM_LIMIT) / HISTOGRAM_BUCKET_WIDTH);
      if (index >= buckets.length) index = buckets.length - 1;
      buckets[index].count++;
    }
  }

  return { buckets, underflow, overflow };
}
```

Update the `module.exports` block to add `HISTOGRAM_BUCKET_WIDTH`, `HISTOGRAM_LIMIT`, `buildHistogram`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 5: Commit**

```bash
git add logic.js test/logic.test.js
git commit -m "feat: add daily-profit histogram bucketing with outlier buckets"
```

---

### Task 7: UI-facing constants (spin-rate range, daily-cap options, border table)

**Files:**
- Modify: `logic.js`
- Modify: `test/logic.test.js`

- [ ] **Step 1: Write failing tests**

Append to `test/logic.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `logic.SPIN_RATE_MIN` is undefined, etc.

- [ ] **Step 3: Implement in `logic.js`**

Add above the `module.exports` block:

```js
const SPIN_RATE_MIN = 150;
const SPIN_RATE_MAX = 450;
const DAILY_SPIN_CAP_OPTIONS = [1000, 2000, 3000, 4000];
const DEFAULT_DAILY_SPIN_CAP = 4000;
const BORDER_TABLE = [
  { label: '等価', spins: 301 },
  { label: '3.5円（28個）', spins: 31.8 },
  { label: '3.3円（30個）', spins: 32.8 },
  { label: '3.0円（33個）', spins: 34.3 },
  { label: '2.5円（40個）', spins: 37.5 },
];
```

Replace the final `module.exports` block with the complete, final export list:

```js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    P_ZUGAR,
    P_CHARGE,
    P_RUSH,
    spinNormal,
    spinRush,
    RUSH_BLOCK_SIZE,
    runRush,
    BALL_YEN,
    SETTLEMENT_UNIT_YEN,
    YEN_PER_INVEST_UNIT,
    BALLS_PER_INVEST_UNIT,
    ballsPerSpin,
    simulateDay,
    simulateDays,
    computeCumulative,
    computeSummary,
    HISTOGRAM_BUCKET_WIDTH,
    HISTOGRAM_LIMIT,
    buildHistogram,
    SPIN_RATE_MIN,
    SPIN_RATE_MAX,
    DAILY_SPIN_CAP_OPTIONS,
    DEFAULT_DAILY_SPIN_CAP,
    BORDER_TABLE,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests passing (this completes `logic.js` — re-run the full suite once more to confirm nothing earlier regressed)

- [ ] **Step 5: Commit**

```bash
git add logic.js test/logic.test.js
git commit -m "feat: add UI-facing constants for spin-rate range, daily caps, and border table"
```

---

### Task 8: Static page shell (`index.html`, `style.css`)

**Files:**
- Create: `index.html`
- Create: `style.css`

No tests in this task — it's static markup/styling wired up for real in Task 9.

- [ ] **Step 1: Create `index.html`**

```html
<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>グールデカ 長期収支シミュレーター</title>
  <link rel="stylesheet" href="style.css">
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js"></script>
</head>
<body>
  <div id="app">
    <h1>グールデカ 長期収支シミュレーター</h1>
    <p class="subtitle">e東京喔種 超デカ超一撃ver／演出なし・統計検証用</p>

    <form id="sim-form">
      <div class="field">
        <label for="spin-rate">回転数（10000円あたり）</label>
        <input type="number" id="spin-rate" min="150" max="450" value="300" required>
        <button type="button" id="border-toggle" class="link-btn">ボーダー値を確認</button>
        <table id="border-table" class="border-table hidden">
          <thead><tr><th>種別</th><th>回転数（1万円あたり）</th></tr></thead>
          <tbody id="border-table-body"></tbody>
        </table>
      </div>

      <div class="field">
        <label>1日の回転数</label>
        <div class="radio-group" id="daily-cap-group"></div>
      </div>

      <div class="field">
        <label>決済モード</label>
        <div class="radio-group">
          <label><input type="radio" name="settlement-mode" value="cash" checked> 現金モード</label>
          <label><input type="radio" name="settlement-mode" value="stock"> 貯玉モード</label>
        </div>
      </div>

      <div class="field">
        <label for="days">継続日数</label>
        <input type="number" id="days" min="1" max="1000" value="100" required>
      </div>

      <button type="submit" id="run-btn">結果を見る</button>
    </form>

    <section id="results" class="hidden">
      <h2>結果</h2>
      <div class="summary-grid" id="summary-grid"></div>
      <div class="chart-box">
        <h3>収支推移（累積）</h3>
        <canvas id="cumulative-chart"></canvas>
      </div>
      <div class="chart-box">
        <h3>日次収支の分布</h3>
        <canvas id="histogram-chart"></canvas>
      </div>
    </section>
  </div>

  <script src="logic.js"></script>
  <script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Create `style.css`**

```css
:root {
  color-scheme: light dark;
  --bg: #f5f6f8;
  --panel: #ffffff;
  --text: #1a1a1a;
  --muted: #666;
  --accent: #3b82f6;
  --border: #d8dbe0;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #16181d;
    --panel: #22252b;
    --text: #eee;
    --muted: #9aa0a6;
    --border: #3a3d44;
  }
}

* { box-sizing: border-box; }

body {
  margin: 0;
  font-family: "Hiragino Sans", "Yu Gothic", sans-serif;
  background: var(--bg);
  color: var(--text);
}

#app {
  max-width: 720px;
  margin: 0 auto;
  padding: 24px 16px 64px;
}

h1 { font-size: 1.4rem; margin-bottom: 4px; }
.subtitle { color: var(--muted); margin-top: 0; margin-bottom: 24px; font-size: 0.9rem; }

#sim-form {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.field { display: flex; flex-direction: column; gap: 6px; }
.field label { font-weight: bold; font-size: 0.9rem; }
.field input[type="number"] {
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg);
  color: var(--text);
  width: 160px;
}

.radio-group { display: flex; flex-wrap: wrap; gap: 12px; }
.radio-group label { font-weight: normal; display: flex; align-items: center; gap: 4px; }

.link-btn {
  align-self: flex-start;
  background: none;
  border: none;
  color: var(--accent);
  text-decoration: underline;
  cursor: pointer;
  padding: 0;
  font-size: 0.85rem;
}

.border-table { border-collapse: collapse; margin-top: 8px; font-size: 0.85rem; }
.border-table th, .border-table td {
  border: 1px solid var(--border);
  padding: 4px 10px;
  text-align: left;
}

#run-btn {
  padding: 12px;
  border: none;
  border-radius: 6px;
  background: var(--accent);
  color: #fff;
  font-size: 1rem;
  font-weight: bold;
  cursor: pointer;
}

#results { margin-top: 32px; }

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;
  margin-bottom: 24px;
}

.stat {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.stat-label { color: var(--muted); font-size: 0.8rem; }
.stat-value { font-size: 1.1rem; font-weight: bold; }

.chart-box {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 16px;
  margin-bottom: 24px;
}

.hidden { display: none; }
```

- [ ] **Step 3: Commit**

```bash
git add index.html style.css
git commit -m "feat: add static page shell for the input form and results area"
```

---

### Task 9: Wire the form to `logic.js` and render Chart.js output (`app.js`)

**Files:**
- Create: `app.js`

- [ ] **Step 1: Create `app.js`**

```js
'use strict';

function renderDailyCapOptions() {
  const container = document.getElementById('daily-cap-group');
  container.innerHTML = DAILY_SPIN_CAP_OPTIONS.map((cap) => `
    <label>
      <input type="radio" name="daily-cap" value="${cap}" ${cap === DEFAULT_DAILY_SPIN_CAP ? 'checked' : ''}>
      ${cap}回転
    </label>
  `).join('');
}

function renderBorderTable() {
  const tbody = document.getElementById('border-table-body');
  tbody.innerHTML = BORDER_TABLE.map((row) => `
    <tr><td>${row.label}</td><td>${row.spins}回転</td></tr>
  `).join('');
}

function readInputs() {
  return {
    spinsPerManEn: Number(document.getElementById('spin-rate').value),
    dailySpinCap: Number(document.querySelector('input[name="daily-cap"]:checked').value),
    settlementMode: document.querySelector('input[name="settlement-mode"]:checked').value,
    days: Number(document.getElementById('days').value),
  };
}

function formatYen(n) {
  return `${n.toLocaleString('ja-JP')}円`;
}

let cumulativeChart = null;
let histogramChart = null;

function renderResults({ dailyProfits, snacksTotalYen, stockedBallsTotal }, settlementMode) {
  const cumulative = computeCumulative(dailyProfits);
  const summary = computeSummary(dailyProfits);
  const histogram = buildHistogram(dailyProfits);

  const referenceLabel = settlementMode === 'cash'
    ? `お菓子になった合計金額: ${formatYen(snacksTotalYen)}`
    : `累計貯玉残高: ${stockedBallsTotal.toLocaleString('ja-JP')}球`;

  document.getElementById('summary-grid').innerHTML = `
    <div class="stat"><span class="stat-label">勝率</span><span class="stat-value">${(summary.winRate * 100).toFixed(1)}%</span></div>
    <div class="stat"><span class="stat-label">最大利益</span><span class="stat-value">${formatYen(summary.maxProfit)}</span></div>
    <div class="stat"><span class="stat-label">最大損失</span><span class="stat-value">${formatYen(summary.maxLoss)}</span></div>
    <div class="stat"><span class="stat-label">参考値</span><span class="stat-value">${referenceLabel}</span></div>
  `;

  if (cumulativeChart) cumulativeChart.destroy();
  cumulativeChart = new Chart(document.getElementById('cumulative-chart'), {
    type: 'line',
    data: {
      labels: cumulative.map((_, i) => i + 1),
      datasets: [{ label: '累積収支', data: cumulative, borderColor: '#3b82f6', pointRadius: 0 }],
    },
    options: {
      responsive: true,
      scales: {
        x: { title: { display: true, text: '経過日数' } },
        y: { title: { display: true, text: '円' } },
      },
    },
  });

  const bucketLabels = [
    '-30万未満',
    ...histogram.buckets.map((b) => `${b.min / 10000}〜${b.max / 10000}万`),
    '30万超',
  ];
  const bucketCounts = [histogram.underflow, ...histogram.buckets.map((b) => b.count), histogram.overflow];

  if (histogramChart) histogramChart.destroy();
  histogramChart = new Chart(document.getElementById('histogram-chart'), {
    type: 'bar',
    data: {
      labels: bucketLabels,
      datasets: [{ label: '日数', data: bucketCounts, backgroundColor: '#3b82f6' }],
    },
    options: {
      responsive: true,
      scales: { y: { title: { display: true, text: '日数' } } },
    },
  });
}

function handleSubmit(event) {
  event.preventDefault();
  const inputs = readInputs();
  const result = simulateDays(inputs.spinsPerManEn, inputs.dailySpinCap, inputs.days, inputs.settlementMode);
  document.getElementById('results').classList.remove('hidden');
  renderResults(result, inputs.settlementMode);
}

document.addEventListener('DOMContentLoaded', () => {
  renderDailyCapOptions();
  renderBorderTable();
  document.getElementById('border-toggle').addEventListener('click', () => {
    document.getElementById('border-table').classList.toggle('hidden');
  });
  document.getElementById('sim-form').addEventListener('submit', handleSubmit);
});
```

- [ ] **Step 2: Commit**

```bash
git add app.js
git commit -m "feat: wire the form to the simulation engine and render Chart.js output"
```

---

### Task 10: Manual browser verification

**Files:** none (verification only)

- [ ] **Step 1: Open the page**

Open `C:\Users\ab_99\pachinko-simulator-ghouldeka-analysis\index.html` directly in a browser (double-click, or `start index.html` from that directory on Windows).

- [ ] **Step 2: Check the border-value reference table**

Click "ボーダー値を確認". Confirm a 5-row table appears (等価/3.5円/3.3円/3.0円/2.5円) and toggles closed on a second click.

- [ ] **Step 3: Run a small simulation**

Set 回転数=300, 1日の回転数=1000回転, 決済モード=現金モード, 継続日数=30, click "結果を見る".

Confirm:
- A summary grid appears with 勝率/最大利益/最大損失/お菓子になった合計金額
- A line chart ("収支推移（累積）") renders with 30 points
- A bar chart ("日次収支の分布") renders with labeled buckets including "-30万未満" and "30万超" on the ends

- [ ] **Step 4: Run a larger simulation and check for console errors**

Set 継続日数=1000, 決済モード=貯玉モード, click "結果を見る" again. Confirm the page updates (old charts are replaced, not stacked) and the summary shows "累計貯玉残高" instead of the snack total. Open browser devtools console and confirm there are no errors.

- [ ] **Step 5: Commit if any fixes were needed during verification**

If Steps 2-4 required code changes, stage and commit them with a message describing the fix, e.g.:

```bash
git add -A
git commit -m "fix: <describe what manual verification caught>"
```

If no fixes were needed, skip this step (nothing to commit).

---

### Task 11: README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Create `README.md`**

```markdown
# pachinko-simulator-ghouldeka-analysis

「e東京喔種 超デカ超一撃ver」の長期収支検証ツール。演出は持たず、条件を入力して「結果を見る」を押すと、指定日数分シミュレーションした結果（累積収支の推移グラフ、勝率・最大利益・最大損失、日次収支の分布）を一括表示する。

既存の `pachinko-simulator-ghouldeka`（同じ台を対象にした演出込みプレイ体験版）とは別物・別リポジトリ。

## 使い方

`index.html` をブラウザで開く。ビルド不要。

## テスト

```bash
npm test
```

`logic.js` の確率・収支ロジックを `node:test` でユニットテストしている。
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: add README"
```

---

## Self-review notes

- **Spec coverage:** every section of `docs/superpowers/specs/2026-07-27-ghouldeka-analysis-design.md` maps to a task — probability engine (Tasks 2-3), ball/investment economy + settlement (Task 4), multi-day loop + stats (Task 5), histogram (Task 6), UI constants/border table (Task 7), form/results markup (Task 8), Chart.js wiring (Task 9), manual verification (Task 10), README (Task 11).
- **Placeholder scan:** no TBD/TODO markers; every step has complete, runnable code.
- **Type/name consistency checked across tasks:** `simulateDay(spinsPerManEn, dailySpinCap)` → `{ profitYen, leftoverYen }` (Task 4) is consumed identically by `simulateDays(spinsPerManEn, dailySpinCap, days, settlementMode)` (Task 5) and by `app.js`'s `handleSubmit` (Task 9). `buildHistogram(dailyProfits)` → `{ buckets, underflow, overflow }` (Task 6) is consumed identically in `app.js`'s `renderResults` (Task 9). `BORDER_TABLE` shape `{ label, spins }` (Task 7) matches `renderBorderTable()`'s usage (Task 9). `DAILY_SPIN_CAP_OPTIONS`/`DEFAULT_DAILY_SPIN_CAP` (Task 7) match `renderDailyCapOptions()` (Task 9).
