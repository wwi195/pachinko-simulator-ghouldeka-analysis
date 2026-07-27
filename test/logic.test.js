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
