'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const logic = require('../logic.js');

test('logic module loads', () => {
  assert.equal(typeof logic, 'object');
});
