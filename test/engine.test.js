import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
eval(readFileSync(join(root, 'js/engine.js'), 'utf8'));
const T = globalThis.Tractor;

test('deal hands and bury to play', () => {
  const g = T.deal(T.shuffled(() => 0.1), 0, 2);
  assert.equal(g.phase, 'trump');
  assert.equal(g.hands[0].length, 33);
  assert.equal(g.hands[1].length, 25);
  T.chooseTrump(g, 0);
  assert.equal(g.phase, 'bury');
  const bury = g.hands[0].slice(0, 8);
  T.bury(g, bury);
  assert.equal(g.phase, 'play');
  assert.equal(g.hands[0].length, 25);
  assert.equal(g.buried.length, 8);
});

test('single lead and follow same length', () => {
  const g = T.deal(T.shuffled(() => 0.2), 0, 2);
  T.chooseTrump(g, 1);
  T.bury(g, g.hands[0].slice(0, 8));
  const lead = [g.hands[0][0]];
  T.play(g, lead);
  assert.equal(g.trick.plays.length, 1);
  assert.equal(g.active, 1);
});

test('validateSavedGame rejects garbage', () => {
  assert.equal(T.validateSavedGame(null), false);
  assert.equal(T.validateSavedGame({ phase: 'nope' }), false);
});

test('points count 5/10/K', () => {
  // find cards with ranks 5,10,13 if present in CARDS
  const five = T.CARDS.find((c) => c.rank === 5).id;
  const ten = T.CARDS.find((c) => c.rank === 10).id;
  const king = T.CARDS.find((c) => c.rank === 13).id;
  assert.equal(T.points([five, ten, king]), 25);
});

test('progression bumps winner level', () => {
  const next = T.progression([2, 2], 0, 0);
  assert.deepEqual(next.levels, [3, 2]);
  assert.equal(next.dealer, 2);
});
