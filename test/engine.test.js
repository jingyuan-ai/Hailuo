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

test('play hand fits the given box with whole cards', () => {
  const wide = T.planPlayHand({ width: 1000, height: 420, counts: [6, 5, 5, 5, 4], label: 88 });
  assert.equal(wide.fits, true);
  assert.ok(wide.cardW >= 44 && wide.cardW <= 62);
  const phone = T.planPlayHand({ width: 340, height: 460, counts: [8, 6, 4, 4, 3], label: 96 });
  assert.equal(phone.fits, true);
  assert.ok(phone.cardH >= 36);
  const tight = T.planPlayHand({ width: 280, height: 70, counts: [12, 8, 5], label: 72 });
  assert.equal(tight.fits, false);
});

test('play fan keeps every suit on one line inside the width', () => {
  const fan = T.planPlayFan({ width: 320, height: 160, counts: [10, 8, 7], label: 64 });
  const inner = 320 - 64 - 8;
  for (const count of [10, 8, 7]) {
    const used = (count - 1) * fan.peek + fan.cardW;
    assert.ok(used <= inner, `suit of ${count} uses ${used}`);
  }
  assert.ok(fan.cardH * 3 <= 160);
  assert.ok(fan.peek >= 1 && fan.peek <= fan.cardW);
});

test('two-column fan fits a short wide hand', () => {
  const fan = T.planPlayFan({ width: 480, height: 150, counts: [6, 5, 8, 6], columns: 2 });
  const inner = Math.floor((480 - 8) / 2) - 8;
  assert.ok((8 - 1) * fan.peek + fan.cardW <= inner);
  assert.ok(fan.cardH * 2 + 6 <= 150);
  assert.ok(fan.peek >= 1 && fan.peek <= fan.cardW);
});

test('narrow phone trick strip stays short so the hand can stay readable', () => {
  const one = T.planTrickStrip({ seatWidth: 80, count: 1, maxW: 28 });
  assert.ok(one.cardW <= 28);
  assert.ok(one.cardH <= 42);
  const many = T.planTrickStrip({ seatWidth: 80, count: 6, maxW: 28, minPeek: 11 });
  assert.ok((6 - 1) * many.peek + many.cardW <= 80);
  assert.ok(many.cardH <= 42);
  const hand = T.planPlayHand({ width: 348, height: 280, counts: [10, 8, 5, 2], label: 20, pad: 4 });
  assert.equal(hand.fits, true);
  assert.ok(hand.cardH >= 48);
});

test('trick strip stays inside the seat', () => {
  const single = T.planTrickStrip({ seatWidth: 180, count: 1 });
  assert.equal(single.peek, single.cardW);
  const many = T.planTrickStrip({ seatWidth: 150, count: 8 });
  assert.ok((8 - 1) * many.peek + many.cardW <= 150);
  assert.ok(many.peek >= 1 && many.peek <= many.cardW);
  const cramped = T.planTrickStrip({ seatWidth: 72, count: 12 });
  assert.ok((12 - 1) * cramped.peek + cramped.cardW <= 72);
});

test('progression bumps winner level', () => {
  const next = T.progression([2, 2], 0, 0);
  assert.deepEqual(next.levels, [3, 2]);
  assert.equal(next.dealer, 2);
});
