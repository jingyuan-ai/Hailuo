/* 陪打 AI：仅使用公开信息与本家手牌，不发请求、不加载模型。 */
globalThis.TractorAI = (() => {
  'use strict';
  const E = globalThis.Tractor;
  const STYLES = ['steady', 'aggressive', 'team'];
  const STYLE_NAMES = { steady: '稳健', aggressive: '积极', team: '重配合' };

  function assert(cond, msg) { if (!cond) throw new Error(msg); }

  /* ---- 小型工具 ---- */
  function sortByStrength(ids, ctx, desc = true) {
    return [...ids].sort((a, b) => {
      const d = E.strength(a, ctx) - E.strength(b, ctx);
      return desc ? -d : d;
    });
  }

  function sum(arr) { return arr.reduce((s, x) => s + x, 0); }

  function combinations(arr, k) {
    if (k < 0 || k > arr.length) return [];
    if (k === 0) return [[]];
    if (k === arr.length) return [[...arr]];
    const res = [];
    function dfs(start, chosen) {
      if (chosen.length === k) { res.push([...chosen]); return; }
      const need = k - chosen.length;
      for (let i = start; i <= arr.length - need; i++) {
        chosen.push(arr[i]);
        dfs(i + 1, chosen);
        chosen.pop();
      }
    }
    dfs(0, []);
    return res;
  }

  /* 从 same 中选出 take 个对子，使 profile 最大（与 engine.bestProfile 逻辑一致，但返回对子）。 */
  function bestPairSubset(same, take, ctx) {
    const ps = E.pairs(same).sort((a, b) => E.strength(a[0], ctx) - E.strength(b[0], ctx));
    if (take <= 0 || take > ps.length) return { pairs: [], profile: [0] };
    let best = [], bestProf = [0];
    function visit(start, chosen) {
      if (chosen.length === take) {
        const prof = E.profile(chosen, ctx);
        if (E.compareProfiles(prof, bestProf) > 0) { bestProf = prof; best = chosen.map(p => [...p]); }
        return;
      }
      for (let i = start; i <= ps.length - (take - chosen.length); i++) visit(i + 1, [...chosen, ps[i]]);
    }
    visit(0, []);
    return { pairs: best, profile: bestProf };
  }

  /* ---- 合法动作枚举 ---- */

  function legalLeads(hand, ctx) {
    const moves = [];
    // 单张：每个不同牌面一张即可，避免重复候选
    const seenFace = new Set();
    for (const id of hand) {
      const f = E.face(id);
      if (seenFace.has(f)) continue;
      seenFace.add(f);
      moves.push({ cards: [id], shape: { kind: 'single', count: 1, suit: E.effectiveSuit(id, ctx), high: E.strength(id, ctx) } });
    }

    // 按有效花色分组，再按牌面计对子
    const bySuit = new Map();
    for (const id of hand) {
      const s = E.effectiveSuit(id, ctx);
      if (!bySuit.has(s)) bySuit.set(s, new Map());
      const faces = bySuit.get(s);
      const f = E.face(id);
      faces.set(f, (faces.get(f) || 0) + 1);
    }

    for (const [suit, faces] of bySuit) {
      const pairItems = [];
      for (const [f, cnt] of faces) {
        if (cnt >= 2) {
          const sample = hand.find(id => E.face(id) === f && E.effectiveSuit(id, ctx) === suit);
          pairItems.push({ face: f, power: E.strength(sample, ctx) });
        }
      }
      pairItems.sort((a, b) => a.power - b.power);

      // 单个对子
      for (const item of pairItems) {
        const ids = hand.filter(id => E.face(id) === item.face && E.effectiveSuit(id, ctx) === suit).slice(0, 2);
        moves.push({ cards: ids, shape: { kind: 'pair', count: 2, suit, high: item.power } });
      }

      // 拖拉机：连续 strength 的对子，长度 >= 2
      let runStart = 0;
      for (let i = 1; i <= pairItems.length; i++) {
        if (i === pairItems.length || pairItems[i].power !== pairItems[i - 1].power + 1) {
          const run = pairItems.slice(runStart, i);
          for (let len = 2; len <= run.length; len++) {
            for (let start = 0; start + len <= run.length; start++) {
              const cards = [];
              for (const item of run.slice(start, start + len)) {
                cards.push(...hand.filter(id => E.face(id) === item.face && E.effectiveSuit(id, ctx) === suit).slice(0, 2));
              }
              moves.push({ cards, shape: { kind: 'tractor', count: cards.length, suit, high: run[start + len - 1].power } });
            }
          }
          runStart = i;
        }
      }
    }
    return moves;
  }

  /* 构造一副保证合法的跟牌。 */
  function canonicalFollow(hand, lead, ctx) {
    const n = lead.length;
    const leadShape = E.combo(lead, ctx);
    const leadSuit = leadShape ? leadShape.suit : E.effectiveSuit(lead[0], ctx);
    const same = sortByStrength(hand.filter(id => E.effectiveSuit(id, ctx) === leadSuit), ctx, true);
    const nonSame = sortByStrength(hand.filter(id => E.effectiveSuit(id, ctx) !== leadSuit), ctx, true);

    let chosenSame = [];
    if (same.length <= n) {
      chosenSame = same;
    } else if (leadShape && leadShape.kind !== 'single') {
      const takePairs = Math.min(Math.floor(n / 2), E.pairs(same).length);
      const subset = bestPairSubset(same, takePairs, ctx);
      const pairedIds = subset.pairs.flat();
      const singles = sortByStrength(same.filter(id => !pairedIds.includes(id)), ctx, true);
      chosenSame = [...pairedIds, ...singles].slice(0, n);
    } else {
      chosenSame = same.slice(0, n);
    }

    const need = n - chosenSame.length;
    const fillers = need <= 0 ? [] : nonSame.slice(0, need);
    return [...chosenSame, ...fillers];
  }

  /* 生成本手若干候选跟牌，全部经 validatePlay 校验。 */
  function legalFollows(hand, lead, ctx) {
    const n = lead.length;
    const leadShape = E.combo(lead, ctx);
    const leadSuit = leadShape ? leadShape.suit : E.effectiveSuit(lead[0], ctx);
    const same = sortByStrength(hand.filter(id => E.effectiveSuit(id, ctx) === leadSuit), ctx, true);
    const nonSame = sortByStrength(hand.filter(id => E.effectiveSuit(id, ctx) !== leadSuit), ctx, true);
    const lowSame = [...same].reverse();
    const lowNonSame = [...nonSame].reverse();

    const candidates = [];

    // 1. 标准（保留对子，偏高）
    candidates.push(canonicalFollow(hand, lead, ctx));

    // 2. 尽量低
    const lowVariant = (() => {
      if (same.length <= n) return [...lowSame, ...lowNonSame.slice(0, n - same.length)];
      if (leadShape && leadShape.kind !== 'single') {
        const takePairs = Math.min(Math.floor(n / 2), E.pairs(same).length);
        const subset = bestPairSubset(same, takePairs, ctx);
        const pairedIds = subset.pairs.flat();
        const singles = sortByStrength(same.filter(id => !pairedIds.includes(id)), ctx, false);
        return [...pairedIds, ...singles].slice(0, n);
      }
      return lowSame.slice(0, n);
    })();
    candidates.push([...lowVariant, ...lowNonSame.slice(0, n - lowVariant.length)]);

    // 3. 高点（取最高 same + 最高 filler）
    candidates.push(canonicalFollow(hand, lead, ctx).map((_, i) => i < Math.min(n, same.length) ? same[i] : nonSame[i - Math.min(n, same.length)]));

    // 4. 若缺门，尝试用主牌毙（取非主花色的主牌或高点 filler）
    if (same.length < n) {
      const trumps = sortByStrength(nonSame.filter(id => E.effectiveSuit(id, ctx) === 'T'), ctx, true);
      const others = sortByStrength(nonSame.filter(id => E.effectiveSuit(id, ctx) !== 'T'), ctx, true);
      const fillers = [...trumps, ...others].slice(0, n - same.length);
      if (same.length + fillers.length === n) candidates.push([...same.slice(0, Math.min(n, same.length)), ...fillers]);
    }

    // 5. 单张跟牌时，把每一张合法单张都列出来，给风格更多选择
    if (n === 1) {
      const options = same.length ? same : hand;
      for (const cid of options) {
        if (!candidates.some(c => c.length === 1 && c[0] === cid)) candidates.push([cid]);
      }
    }

    // 去重 + 校验
    const seen = new Set();
    const valid = [];
    for (const cards of candidates) {
      if (cards.length !== n) continue;
      const key = [...cards].sort((a, b) => a - b).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      if (E.validatePlay(hand, cards, lead, ctx, null) === '') valid.push(cards);
    }
    return valid.length ? valid : [canonicalFollow(hand, lead, ctx)];
  }

  /* ---- 公开信息收集 ---- */
  function playedCards(game) {
    const out = new Set();
    for (const trick of game.history) {
      for (const p of trick.plays) for (const c of p.cards) out.add(c);
    }
    for (const p of game.trick.plays) for (const c of p.cards) out.add(c);
    return out;
  }

  function remainingCards(played) {
    return E.CARDS.filter(c => !played.has(c.id)).map(c => c.id);
  }

  /* ---- 策略评估 ---- */
  function teamOf(seat) { return E.team(seat); }
  function partnerOf(seat) { return (seat + 2) % 4; }

  function currentWinner(game) {
    if (!game.trick.plays.length) return null;
    return E.trickWinner(game.trick.plays, game.ctx);
  }

  function wouldWin(game, seat, cards) {
    const sim = [...game.trick.plays, { seat, cards }];
    return E.trickWinner(sim, game.ctx) === seat;
  }

  function trumpCount(ids, ctx) {
    return ids.filter(id => E.effectiveSuit(id, ctx) === 'T').length;
  }

  function evaluateTrumpChoice(hand, ctx) {
    let trumps = 0, str = 0, highTrumps = 0;
    for (const id of hand) {
      if (E.effectiveSuit(id, ctx) === 'T') {
        trumps++;
        const st = E.strength(id, ctx);
        str += st;
        if (st >= 90) highTrumps++;
      }
    }
    return trumps * 12 + str * 0.08 + highTrumps * 8;
  }

  function chooseTrump(game, seat, style = 'steady', difficulty = 0.7) {
    assert(game.phase === 'trump', '不是选主阶段');
    assert(seat === game.dealer, '只有庄家能选主');
    const hand = game.hands[seat];
    let bestSuit = 0, bestScore = -Infinity;
    for (let suit = 0; suit < 4; suit++) {
      const ctx = { ...game.ctx, trump: suit };
      const afterBury = hand.slice().sort((a, b) => buryScore(a, ctx, style) - buryScore(b, ctx, style)).slice(8);
      const score = evaluateTrumpChoice(afterBury, ctx);
      if (score > bestScore) { bestScore = score; bestSuit = suit; }
    }
    return { action: 'trump', suit: bestSuit };
  }

  function buryScore(id, ctx, style) {
    let s = 0;
    s += E.points([id]) * 6;
    if (E.effectiveSuit(id, ctx) === 'T') s -= 18;
    s -= E.strength(id, ctx) * 0.12;
    if (E.isLevel(id, ctx)) s -= 22;
    if (E.card(id).suit === 4) s -= 40;
    if (style === 'steady') s -= E.effectiveSuit(id, ctx) === 'T' ? 6 : 0; // 稳健更留主
    if (style === 'aggressive') s += E.points([id]) * 2; // 积极更愿意扣点冲
    return s;
  }

  function bury(game, seat, style = 'steady', difficulty = 0.7) {
    assert(game.phase === 'bury', '不是扣底阶段');
    assert(seat === game.dealer, '只有庄家能扣底');
    const hand = game.hands[seat];
    const sorted = [...hand].sort((a, b) => buryScore(a, game.ctx, style) - buryScore(b, game.ctx, style));
    return { action: 'bury', cards: sorted.slice(0, 8) };
  }

  /* ---- 出牌评估 ---- */
  function evaluateLead(move, game, seat, style, difficulty) {
    const ctx = game.ctx;
    const myTeam = teamOf(seat);
    const attackTeam = 1 - teamOf(game.dealer);
    const attacking = myTeam === attackTeam;
    const hand = game.hands[seat];
    const remaining = remainingCards(playedCards(game));
    const outTrump = remaining.filter(id => E.effectiveSuit(id, ctx) === 'T');
    const outThisSuit = remaining.filter(id => E.effectiveSuit(id, ctx) === move.suit);

    // 估计被管住的概率：同门剩余更大牌 / 主牌数量
    let beaters = 0;
    if (move.suit === 'T') {
      beaters = outThisSuit.filter(id => E.strength(id, ctx) > move.high).length;
    } else {
      beaters = outThisSuit.filter(id => E.strength(id, ctx) > move.high).length + outTrump.length;
    }
    const winChance = Math.max(0, 1 - beaters / Math.max(1, remaining.length / 4));

    const pts = E.points(move.cards);
    const tCount = trumpCount(move.cards, ctx);
    const high = move.high;

    let score = 0;
    score += high * 0.4;
    score += winChance * 30;
    if (attacking) score += pts * 1.5; // 抓分方愿意出分
    else score -= pts * 1.2; // 庄家方少送分
    score -= tCount * 3; // 出主牌消耗主
    if (move.suit !== 'T' && move.kind !== 'single') score += 4; // 非主对子/拖拉机施压

    // 风格
    if (style === 'steady') {
      score -= tCount * 4;
      score -= pts * 2;
      score += (move.kind === 'single' ? 2 : -2); // 稳健偏好单张试水
    } else if (style === 'aggressive') {
      score += winChance * 25;
      score += high * 0.4;
      score += tCount * 3; // 积极用主抢墩
      if (attacking) score += pts * 2;
    } else if (style === 'team') {
      // 重配合：如果自己大牌不多，倾向把领出权交给对家
      const myHigh = hand.filter(id => E.strength(id, ctx) > 70).length;
      if (myHigh < 3) score -= 8;
      score -= tCount * 3; //  conserve trump for support
      score += (move.kind === 'pair' || move.kind === 'tractor') ? 2 : 0;
    }

    return score + noise(difficulty);
  }

  function evaluateFollow(cards, game, seat, style, difficulty) {
    const ctx = game.ctx;
    const myTeam = teamOf(seat);
    const partner = partnerOf(seat);
    const win = wouldWin(game, seat, cards);
    const winner = currentWinner(game);
    const partnerWinning = winner !== null && winner !== seat && teamOf(winner) === myTeam;
    const pts = E.points(cards);
    const trickPts = E.points(game.trick.plays.flatMap(p => p.cards));
    const tCount = trumpCount(cards, ctx);
    const high = Math.max(...cards.map(id => E.strength(id, ctx)));
    const leadShape = E.combo(game.trick.plays[0].cards, ctx);
    const leadSuit = leadShape ? leadShape.suit : E.effectiveSuit(game.trick.plays[0].cards[0], ctx);
    const sameSuit = cards.some(id => E.effectiveSuit(id, ctx) === leadSuit);

    let score = 0;
    if (partnerWinning) {
      // 队友已领先：垫牌、喂分，别抢
      score -= (win ? 30 : 0);
      score += pts * 0.6;
      score -= tCount * 8;
      score -= high * 0.25;
    } else if (winner !== null && teamOf(winner) !== myTeam) {
      // 对手领先：考虑抢
      if (win) {
        score += 35 + trickPts * 1.2;
        score += high * 0.3;
      } else {
        score -= pts * 0.9; // 抢不到时少送分
        score += (sameSuit ? 0 : 3); // 缺门垫牌合理
      }
      score -= tCount * 2;
    } else {
      // 自己首家或尚未分胜负
      if (win) score += 18 + trickPts;
      score -= pts * 0.5;
      score -= tCount * 2;
    }

    if (style === 'steady') {
      score -= tCount * 5;
      if (!partnerWinning && winner !== null && teamOf(winner) !== myTeam) {
        // 稳健只在把握大时抢；缺门时不用小主硬压
        const myMax = Math.max(...cards.map(id => E.strength(id, ctx)));
        if (win && myMax < 70) score -= 22;
        if (win && !sameSuit && tCount > 0) score -= 25;
      }
      if (partnerWinning) score -= pts * 1.2; // 稳健不愿主动喂分，偏保守
    } else if (style === 'aggressive') {
      if (win) score += 25 + trickPts * 1.5;
      score += tCount * 6;
      if (!partnerWinning && winner !== null && teamOf(winner) !== myTeam) score += 16;
      if (partnerWinning) score += (win ? 55 : 0); // 积极更愿从队友手中抢过领出权
    } else if (style === 'team') {
      if (partnerWinning) {
        score += pts * 3;
        score -= high * 0.7;
        score -= tCount * 8;
      } else if (winner !== null && teamOf(winner) !== myTeam) {
        // 重配合也抢，但优先用同门大牌而非主
        if (sameSuit && win) score += 10;
        score -= tCount * 3;
      }
    }

    return score + noise(difficulty);
  }

  function noise(difficulty) {
    // difficulty 0..1；越低随机噪声越大
    const spread = Math.max(0, 1 - difficulty) * 18;
    return (Math.random() - 0.5) * spread;
  }

  function play(game, seat, style = 'steady', difficulty = 0.7) {
    assert(game.phase === 'play', '不是出牌阶段');
    assert(seat === game.active, '未轮到该座位');
    const hand = game.hands[seat];
    const lead = game.trick.plays[0]?.cards || null;

    if (!lead) {
      const moves = legalLeads(hand, game.ctx);
      assert(moves.length, '没有合法领出');
      const scored = moves.map(m => ({ m, s: evaluateLead(m, game, seat, style, difficulty) })).sort((a, b) => b.s - a.s);
      const pick = chooseByDifficulty(scored, difficulty);
      return { action: 'play', cards: [...pick.m.cards] };
    }

    const follows = legalFollows(hand, lead, game.ctx);
    assert(follows.length, '没有合法跟牌');
    const scored = follows.map(cards => ({ cards: [...cards], s: evaluateFollow(cards, game, seat, style, difficulty) })).sort((a, b) => b.s - a.s);
    const pick = chooseByDifficulty(scored, difficulty);
    return { action: 'play', cards: pick.cards };
  }

  function chooseByDifficulty(scored, difficulty) {
    if (!scored.length) return null;
    // difficulty 越高越稳定选第一
    const explore = Math.max(0, 1 - difficulty);
    if (explore < 0.15 || scored.length < 2) return scored[0];
    const k = Math.min(scored.length, 2 + Math.floor(explore * 3));
    // 按线性加权随机，前项权重高
    const weights = scored.slice(0, k).map((_, i) => k - i);
    const total = sum(weights);
    let r = Math.random() * total;
    for (let i = 0; i < k; i++) {
      r -= weights[i];
      if (r <= 0) return scored[i];
    }
    return scored[0];
  }

  /* ---- 模块接口 ---- */
  return {
    STYLES, STYLE_NAMES,
    legalLeads, legalFollows,
    chooseTrump, bury, play,
    /* 内部暴露供测试 */
    _bestPairSubset: bestPairSubset,
    _canonicalFollow: canonicalFollow,
    _evaluateLead: evaluateLead,
    _evaluateFollow: evaluateFollow,
  };
})();
