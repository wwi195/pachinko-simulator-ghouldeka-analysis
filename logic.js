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

const BALL_YEN = 4;
const SETTLEMENT_UNIT_YEN = 500;
const YEN_PER_INVEST_UNIT = 10000;
const BALLS_PER_INVEST_UNIT = YEN_PER_INVEST_UNIT / BALL_YEN;

function ballsPerSpin(spinsPerManEn) {
  return BALLS_PER_INVEST_UNIT / spinsPerManEn;
}

function simulateDay(spinsPerManEn, dailySpinCap, exchangeYenPerBall) {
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

  const totalYen = mochiDama * exchangeYenPerBall;
  const settledYen = Math.floor(totalYen / SETTLEMENT_UNIT_YEN) * SETTLEMENT_UNIT_YEN;
  const leftoverYen = totalYen - settledYen;
  const profitYen = settledYen - toushi;

  return { profitYen, leftoverYen, toushiYen: toushi };
}

// Hard ceiling on event-triggered days so an unlucky run can't invest indefinitely
// waiting for the triggering event. Matches the largest fixed-rotation day-end option.
const EVENT_MODE_SPIN_CAP = 4000;

// stopEvent: 'zugar' stops after any zugar hit resolves (including its RUSH, if premium).
// 'rush' ignores non-premium zugar hits and keeps playing until a premium (RUSH-triggering) hit resolves.
function simulateDayUntilEvent(spinsPerManEn, stopEvent, exchangeYenPerBall) {
  const costPerSpin = ballsPerSpin(spinsPerManEn);
  let mochiDama = 0;
  let toushi = 0;
  let stop = false;
  let spinCount = 0;

  while (!stop && spinCount < EVENT_MODE_SPIN_CAP) {
    spinCount++;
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
        stop = true;
      } else {
        mochiDama += 2800;
        if (stopEvent === 'zugar') stop = true;
      }
    } else if (result.type === 'charge') {
      mochiDama += 280;
    }
  }

  const totalYen = mochiDama * exchangeYenPerBall;
  const settledYen = Math.floor(totalYen / SETTLEMENT_UNIT_YEN) * SETTLEMENT_UNIT_YEN;
  const leftoverYen = totalYen - settledYen;
  const profitYen = settledYen - toushi;

  return { profitYen, leftoverYen, toushiYen: toushi };
}

function simulateOneDay(spinsPerManEn, dayEndMode, exchangeYenPerBall) {
  if (typeof dayEndMode === 'number') {
    return simulateDay(spinsPerManEn, dayEndMode, exchangeYenPerBall);
  }
  return simulateDayUntilEvent(spinsPerManEn, dayEndMode, exchangeYenPerBall);
}

function simulateDays(spinsPerManEn, dayEndMode, days, settlementMode, exchangeYenPerBall) {
  const dailyProfits = [];
  let snacksTotalYen = 0;
  let stockedBallsTotal = 0;
  let totalToushiYen = 0;
  let totalLeftoverYen = 0;

  for (let day = 0; day < days; day++) {
    const { profitYen, leftoverYen, toushiYen } = simulateOneDay(spinsPerManEn, dayEndMode, exchangeYenPerBall);
    dailyProfits.push(profitYen);
    totalToushiYen += toushiYen;
    totalLeftoverYen += leftoverYen;
    const leftoverBalls = leftoverYen / exchangeYenPerBall;
    if (settlementMode === 'cash') {
      // Snacks are exchanged at the counter using the fixed purchase (貸玉) rate, not the selected 換金率
      snacksTotalYen += leftoverBalls * BALL_YEN;
    } else {
      stockedBallsTotal += leftoverBalls;
    }
  }

  return { dailyProfits, snacksTotalYen, stockedBallsTotal, totalToushiYen, totalLeftoverYen };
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

function computeReturnRate(dailyProfits, totalToushiYen, totalLeftoverYen) {
  if (totalToushiYen === 0) return 0;
  const totalProfitYen = dailyProfits.reduce((sum, profit) => sum + profit, 0);
  const totalReturnYen = totalToushiYen + totalProfitYen + totalLeftoverYen;
  return (totalReturnYen / totalToushiYen) * 100;
}

function floorToSettlementUnit(yen) {
  return Math.floor(yen / SETTLEMENT_UNIT_YEN) * SETTLEMENT_UNIT_YEN;
}

const DRAW_THRESHOLD_YEN = 10000;

function computeOutcomeCounts(dailyProfits, drawThreshold) {
  let winDays = 0;
  let lossDays = 0;
  let drawDays = 0;

  for (const profit of dailyProfits) {
    if (profit > drawThreshold) winDays++;
    else if (profit < -drawThreshold) lossDays++;
    else drawDays++;
  }

  return { winDays, lossDays, drawDays };
}

const HISTOGRAM_FINE_BUCKET_WIDTH = 10000;
const HISTOGRAM_FINE_LIMIT = 150000; // 1万円 bins span [-150000, 150000)
const HISTOGRAM_COARSE_BUCKET_WIDTH = 50000;
const HISTOGRAM_LOW_LIMIT = -250000; // coarse loss bins stop here
const HISTOGRAM_HIGH_LIMIT = 400000; // coarse profit bins stop here
const HISTOGRAM_LOW_OUTLIER_LABEL = '-25万円未満';
const HISTOGRAM_HIGH_OUTLIER_LABEL = '40万円以上';

function buildHistogramBucketDefs() {
  const defs = [];

  for (let v = HISTOGRAM_LOW_LIMIT; v < -HISTOGRAM_FINE_LIMIT; v += HISTOGRAM_COARSE_BUCKET_WIDTH) {
    const min = v;
    const max = v + HISTOGRAM_COARSE_BUCKET_WIDTH;
    defs.push({ min, max, label: `-${Math.abs(max) / 10000 + 1}〜-${Math.abs(min) / 10000}万` });
  }

  for (let v = -HISTOGRAM_FINE_LIMIT; v < HISTOGRAM_FINE_LIMIT; v += HISTOGRAM_FINE_BUCKET_WIDTH) {
    const min = v;
    const max = v + HISTOGRAM_FINE_BUCKET_WIDTH;
    defs.push({ min, max, label: `${min / 10000}〜${max / 10000}万` });
  }

  for (let v = HISTOGRAM_FINE_LIMIT; v < HISTOGRAM_HIGH_LIMIT; v += HISTOGRAM_COARSE_BUCKET_WIDTH) {
    const min = v;
    const max = v + HISTOGRAM_COARSE_BUCKET_WIDTH;
    defs.push({ min, max, label: `${min / 10000 + 1}〜${max / 10000}万` });
  }

  return defs;
}

const HISTOGRAM_BUCKET_DEFS = buildHistogramBucketDefs();

function buildHistogram(dailyProfits) {
  const buckets = HISTOGRAM_BUCKET_DEFS.map((def) => ({ ...def, count: 0 }));
  let underflow = 0;
  let overflow = 0;

  for (const profit of dailyProfits) {
    if (profit < HISTOGRAM_LOW_LIMIT) {
      underflow++;
    } else if (profit > HISTOGRAM_HIGH_LIMIT) {
      overflow++;
    } else if (profit === HISTOGRAM_HIGH_LIMIT) {
      buckets[buckets.length - 1].count++;
    } else {
      buckets.find((bucket) => profit >= bucket.min && profit < bucket.max).count++;
    }
  }

  return { buckets, underflow, overflow };
}

const SPIN_RATE_MIN = 150;
const SPIN_RATE_MAX = 450;
const DAY_END_OPTIONS = [
  { value: 1000, label: '1000回転' },
  { value: 2000, label: '2000回転' },
  { value: 3000, label: '3000回転' },
  { value: 4000, label: '4000回転' },
  { value: 'zugar', label: '図柄揃い即やめ' },
  { value: 'rush', label: 'RUSH即やめ' },
];
const DEFAULT_DAY_END_MODE = 4000;
const BORDER_TABLE = [
  { label: '等価', spins: 301 },
  { label: '3.5円（28個）', spins: 318 },
  { label: '3.3円（30個）', spins: 328 },
  { label: '3.0円（33個）', spins: 343 },
  { label: '2.5円（40個）', spins: 375 },
];

const EXCHANGE_RATE_OPTIONS = [
  { label: '等価', yenPerBall: 4 },
  { label: '3.57円交換', yenPerBall: 3.57 },
  { label: '3.33円交換', yenPerBall: 3.33 },
  { label: '2.5円交換', yenPerBall: 2.5 },
];
const DEFAULT_EXCHANGE_YEN_PER_BALL = 4;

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
    EVENT_MODE_SPIN_CAP,
    simulateDayUntilEvent,
    simulateOneDay,
    simulateDays,
    computeCumulative,
    computeSummary,
    computeReturnRate,
    floorToSettlementUnit,
    DRAW_THRESHOLD_YEN,
    computeOutcomeCounts,
    HISTOGRAM_FINE_BUCKET_WIDTH,
    HISTOGRAM_FINE_LIMIT,
    HISTOGRAM_COARSE_BUCKET_WIDTH,
    HISTOGRAM_LOW_LIMIT,
    HISTOGRAM_HIGH_LIMIT,
    HISTOGRAM_LOW_OUTLIER_LABEL,
    HISTOGRAM_HIGH_OUTLIER_LABEL,
    buildHistogram,
    SPIN_RATE_MIN,
    SPIN_RATE_MAX,
    DAY_END_OPTIONS,
    DEFAULT_DAY_END_MODE,
    BORDER_TABLE,
    EXCHANGE_RATE_OPTIONS,
    DEFAULT_EXCHANGE_YEN_PER_BALL,
  };
}
