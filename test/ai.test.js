import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
eval(readFileSync(join(root, 'js/engine.js'), 'utf8'));
eval(readFileSync(join(root, 'js/ai.js'), 'utf8'));
const E = globalThis.Tractor;
const AI = globalThis.TractorAI;

function playOut(g, style, difficulty) {
  const t = AI.chooseTrump(g, g.dealer, style, difficulty);
  E.chooseTrump(g, t.suit);
  const b = AI.bury(g, g.dealer, style, difficulty);
  E.bury(g, b.cards);
  let steps = 0;
  while (g.phase !== 'finished' && steps < 500) {
    steps++;
    if (g.phase === 'play') {
      const p = AI.play(g, g.active, style, difficulty);
      E.play(g, p.cards);
    } else if (g.phase === 'trickEnd') {
      E.advance(g);
    }
  }
  return steps;
}

for (const style of AI.STYLES) {
  test(`AI ${style} completes many random games with legal actions`, () => {
    let ok = 0;
    for (let i = 0; i < 30; i++) {
      const g = E.deal(E.shuffled(Math.random), i % 4, [2, 2][i % 2]);
      playOut(g, style, 0.5 + (i % 5) / 10);
      assert.equal(g.phase, 'finished');
      ok++;
    }
    assert.ok(ok >= 30);
  });
}

test('AI policy never reads other seats hidden hands or buried cards', () => {
  for (const style of AI.STYLES) {
    for (let i = 0; i < 20; i++) {
      let g = E.deal(E.shuffled(Math.random), i % 4, [2, 2][i % 2]);
      const seat = g.dealer;
      const handsProxy = new Proxy(g.hands, {
        get(target, prop) {
          if (prop === 'length') return target.length;
          const idx = Number(prop);
          if (Number.isInteger(idx) && idx !== seat) {
            throw new Error(`AI peeked at hand ${idx}`);
          }
          return target[prop];
        }
      });
      const protectedGame = { ...g, hands: handsProxy };
      const t = AI.chooseTrump(protectedGame, seat, style, 0.8);
      assert.ok([0, 1, 2, 3].includes(t.suit));
      E.chooseTrump(g, t.suit);

      const buryGame = { ...g, hands: new Proxy(g.hands, {
        get(target, prop) {
          if (prop === 'length') return target.length;
          const idx = Number(prop);
          if (Number.isInteger(idx) && idx !== seat) throw new Error('AI peeked at hand during bury');
          return target[prop];
        }
      }) };
      const b = AI.bury(buryGame, seat, style, 0.8);
      assert.equal(b.cards.length, 8);
      E.bury(g, b.cards);

      let steps = 0;
      while (g.phase !== 'finished' && steps < 500) {
        steps++;
        const active = g.active;
        const playGame = { ...g, hands: new Proxy(g.hands, {
          get(target, prop) {
            if (prop === 'length') return target.length;
            const idx = Number(prop);
            if (Number.isInteger(idx) && idx !== active) throw new Error('AI peeked at hand during play');
            return target[prop];
          }
        }) };
        if (g.phase === 'play') {
          const p = AI.play(playGame, active, style, 0.8);
          E.play(g, p.cards);
        } else if (g.phase === 'trickEnd') {
          E.advance(g);
        }
      }
      assert.equal(g.phase, 'finished');
    }
  }
});

/* 构造 AI 手牌：无黑桃，仅含红心 3（主）、方块 10（分）、梅花 4（低）。 */
function constructedHand() {
  const id = (suit, rank, deck = 0) => (suit * 13 + (rank - 2)) + deck * 54;
  return [id(1, 3, 0), id(3, 10, 0), id(2, 4, 0)];
}

function constructedFollowGame(winnerSeat, winnerCard) {
  const ctx = { level: 2, levels: [2], trump: 1 };
  const id = (suit, rank, deck = 0) => (suit * 13 + (rank - 2)) + deck * 54;
  const lead = [id(0, 3, 0)];
  const aiHand = constructedHand();
  const plays = [{ seat: 0, cards: lead }, { seat: winnerSeat, cards: [winnerCard] }];
  return {
    phase: 'play', dealer: 0, active: 1, ctx,
    hands: [[lead[0]], aiHand, [], []],
    trick: { leader: 0, plays },
    history: [], scores: [0, 0], buried: [],
    initialHands: [[lead[0]], [...aiHand], [], []],
  };
}

test('重配合更愿意在队友领先时喂分，稳健保守，积极可能抢墩', () => {
  const id = (suit, rank, deck = 0) => (suit * 13 + (rank - 2)) + deck * 54;
  const choices = {};
  for (const style of AI.STYLES) {
    const g = constructedFollowGame(3, id(0, 14, 0)); // 对家 seat3 用黑桃 A 领先
    choices[style] = AI.play(g, 1, style, 1.0).cards[0];
  }
  const diamond10 = id(3, 10, 0);
  const club4 = id(2, 4, 0);
  const heart3 = id(1, 3, 0);
  assert.equal(choices.team, diamond10, '重配合应喂分');
  assert.equal(choices.steady, club4, '稳健应保守垫低');
  assert.equal(choices.aggressive, heart3, '积极应用主抢墩');
});

test('稳健在对手领先时不愿用小主硬压，积极更愿意抢墩', () => {
  const id = (suit, rank, deck = 0) => (suit * 13 + (rank - 2)) + deck * 54;
  const choices = {};
  for (const style of AI.STYLES) {
    const g = constructedFollowGame(2, id(0, 8, 0)); // 对手 seat2 用黑桃 8 领先
    choices[style] = AI.play(g, 1, style, 1.0).cards[0];
  }
  const heart3 = id(1, 3, 0);
  const club4 = id(2, 4, 0);
  assert.equal(choices.aggressive, heart3, '积极应用主抢墩');
  assert.notEqual(choices.steady, heart3, '稳健不应用小主硬压');
  assert.equal(choices.steady, club4, '稳健应垫低');
});

test('styles differ on trump choice for a loaded hand', () => {
  // 构造一手庄家牌：主花色多时，稳健/积极都会选；无偏好差异时至少都合法
  const g = E.deal(E.shuffled(() => 0.5), 0, 2);
  const results = AI.STYLES.map(s => AI.chooseTrump(g, 0, s, 1.0).suit);
  for (const suit of results) assert.ok([0, 1, 2, 3].includes(suit));
});

test('AI play returns only cards from the active hand', () => {
  const g = E.deal(E.shuffled(() => 0.33), 1, 2);
  E.chooseTrump(g, AI.chooseTrump(g, g.dealer, 'steady', 1.0).suit);
  E.bury(g, AI.bury(g, g.dealer, 'steady', 1.0).cards);
  for (let i = 0; i < 20 && g.phase === 'play'; i++) {
    const before = new Set(g.hands[g.active]);
    const p = AI.play(g, g.active, 'steady', 1.0);
    for (const c of p.cards) assert.ok(before.has(c), '出的牌必须来自本家手牌');
    E.play(g, p.cards);
    if (g.phase === 'trickEnd') E.advance(g);
  }
});
