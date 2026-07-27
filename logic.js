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
  };
}
