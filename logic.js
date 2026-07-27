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
