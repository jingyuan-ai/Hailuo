/* Pure rule engine. Cards are stable integer IDs; a saved hand needs no external files. */
globalThis.Tractor = (() => {
  'use strict';
  const RANKS = Array.from({length:13}, (_,i) => i + 2);
  const SUITS = ['♠','♥','♣','♦'];
  const SUIT_NAMES = ['黑桃','红桃','梅花','方块'];
  const SEATS = ['南家','西家','北家','东家'];
  const TEAMS = ['南北队','东西队'];
  const CARDS = Array.from({length:108}, (_,id) => {
    const face = id % 54;
    return Object.freeze({id, suit:face < 52 ? Math.floor(face / 13) : 4, rank:face < 52 ? face % 13 + 2 : face - 37});
  });
  const card = id => CARDS[id];
  const rankName = rank => ({11:'J',12:'Q',13:'K',14:'A'})[rank] || String(rank);
  const name = id => card(id).suit === 4 ? (card(id).rank === 15 ? '小王' : '大王') : SUITS[card(id).suit] + rankName(card(id).rank);
  const points = ids => ids.reduce((sum,id) => sum + (card(id).rank === 5 ? 5 : [10,13].includes(card(id).rank) ? 10 : 0), 0);
  const team = seat => seat % 2;
  const face = id => id % 54;

  const levelList = ctx => Array.isArray(ctx.levels) && ctx.levels.length ? ctx.levels : [ctx.level];
  const isLevel = (id,ctx) => levelList(ctx).includes(card(id).rank);
  const effectiveSuit = (id,ctx) => card(id).suit === 4 || isLevel(id,ctx) || card(id).suit === ctx.trump ? 'T' : String(card(id).suit);

  function strength(id,ctx) {
    const c = card(id);
    const levels = levelList(ctx);
    const n = levels.length;
    if (c.suit === 4) return c.rank === 16 ? 10001 : 10000;
    const levelIndex = levels.indexOf(c.rank);
    const normalRanks = RANKS.filter(r => !levels.includes(r));
    if (levelIndex >= 0) {
      const rankFromTop = n - 1 - levelIndex;
      return c.suit === ctx.trump ? (100 + rankFromTop) : (50 + rankFromTop);
    }
    return (50 - normalRanks.length) + normalRanks.indexOf(c.rank);
  }

  function sorted(ids,ctx) {
    const order = ['T','0','1','2','3'];
    return [...ids].sort((a,b) =>
      order.indexOf(effectiveSuit(a,ctx)) - order.indexOf(effectiveSuit(b,ctx)) ||
      strength(b,ctx) - strength(a,ctx) ||
      face(a) - face(b) || a - b
    );
  }

  function pairs(ids) {
    const groups = new Map();
    for (const id of ids) {
      const key = face(id);
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(id);
    }
    const result = [];
    for (const group of groups.values()) {
      for (let i = 0; i + 1 < group.length; i += 2) {
        result.push([group[i], group[i+1]]);
      }
    }
    return result;
  }

  function combo(ids,ctx) {
    if (!ids.length || ids.some(id => effectiveSuit(id,ctx) !== effectiveSuit(ids[0],ctx))) return null;
    const suit = effectiveSuit(ids[0],ctx);
    if (ids.length === 1) return {kind:'single',count:1,suit,high:strength(ids[0],ctx)};
    const ps = pairs(ids);
    if (ps.length * 2 !== ids.length) return null;
    const powers = ps.map(p => strength(p[0],ctx)).sort((a,b) => a-b);
    if (powers.some((power,i) => i && power !== powers[i-1]+1)) return null;
    return {kind:ids.length === 2 ? 'pair' : 'tractor',count:ids.length,suit,high:powers.at(-1)};
  }
  const comboName = shape => shape.kind === 'single' ? '单张' : shape.kind === 'pair' ? '对子' : `${shape.count / 2} 连对`;

  function profile(ps,ctx) {
    const counts = new Map();
    for (const pair of ps) {
      const power = strength(pair[0],ctx);
      counts.set(power,(counts.get(power)||0)+1);
    }
    const runs = [];
    while (counts.size) {
      const keys = [...counts.keys()].sort((a,b) => a-b);
      let best = [], current = [];
      for (const k of keys) {
        if (current.length && k !== current.at(-1)+1) current=[];
        current.push(k);
        if (current.length > best.length) best=[...current];
      }
      runs.push(best.length);
      for (const k of best) counts.get(k) === 1 ? counts.delete(k) : counts.set(k,counts.get(k)-1);
    }
    return [ps.length,...runs.sort((a,b) => b-a)];
  }
  function compareProfiles(a,b) {
    for (let i=0;i<Math.max(a.length,b.length);i++) {
      const diff=(a[i]||0)-(b[i]||0);
      if (diff) return diff;
    }
    return 0;
  }
  function bestProfile(ids,count,ctx) {
    const ps = pairs(ids), take = Math.min(Math.floor(count/2),ps.length);
    let best=[0];
    function visit(start,chosen) {
      if (chosen.length === take) {
        const candidate=profile(chosen,ctx);
        if (compareProfiles(candidate,best)>0) best=candidate;
        return;
      }
      for (let i=start;i<=ps.length-(take-chosen.length);i++) visit(i+1,[...chosen,ps[i]]);
    }
    visit(0,[]);
    return best;
  }

  function decomposeCombo(ids, ctx) {
    if (!ids.length) return [];
    const suit = effectiveSuit(ids[0], ctx);
    if (ids.some(id => effectiveSuit(id, ctx) !== suit)) return null;
    const sortedIds = sorted(ids, ctx);

    const byFace = new Map();
    for (const id of sortedIds) {
      const f = face(id);
      if (!byFace.has(f)) byFace.set(f, []);
      byFace.get(f).push(id);
    }

    const pairGroups = [];
    for (const [f, group] of byFace) {
      const ps = [];
      let i = 0;
      while (i + 1 < group.length) { ps.push([group[i], group[i+1]]); i += 2; }
      const extra = i < group.length ? group[i] : null;
      pairGroups.push({ face: f, pairs: ps, extra, power: strength(group[0], ctx) });
    }

    pairGroups.sort((a, b) => b.power - a.power);

    const result = [];
    const tractorUsedFirst = new Set();

    for (let i = 0; i < pairGroups.length; i++) {
      const g = pairGroups[i];
      if (!g.pairs.length || tractorUsedFirst.has(i)) continue;
      const run = [{ idx: i, power: g.power, pair: g.pairs[0] }];
      let lastPower = g.power;
      for (let j = i + 1; j < pairGroups.length; j++) {
        const gj = pairGroups[j];
        if (!gj.pairs.length || tractorUsedFirst.has(j)) continue;
        if (gj.power === lastPower - 1) {
          run.push({ idx: j, power: gj.power, pair: gj.pairs[0] });
          lastPower = gj.power;
        } else if (gj.power < lastPower - 1) {
          break;
        }
      }
      if (run.length >= 2) {
        const cards = [];
        for (const r of run) cards.push(...r.pair);
        result.push({
          kind: 'tractor',
          cards,
          high: run[run.length - 1].power,
          suit,
          count: cards.length
        });
        for (const r of run) tractorUsedFirst.add(r.idx);
      }
    }

    for (let i = 0; i < pairGroups.length; i++) {
      const g = pairGroups[i];
      for (let k = 0; k < g.pairs.length; k++) {
        if (k === 0 && tractorUsedFirst.has(i)) continue;
        result.push({
          kind: 'pair',
          cards: [...g.pairs[k]],
          high: g.power,
          suit,
          count: 2
        });
      }
      if (g.extra !== null) {
        result.push({
          kind: 'single',
          cards: [g.extra],
          high: strength(g.extra, ctx),
          suit,
          count: 1
        });
      }
    }

    result.sort((a, b) => b.high - a.high);
    return result;
  }

  function validateThrow(hand, ids, otherHands, ctx) {
    if (!ids.length) return { ok:false, reason:'请先点选要出的牌。' };
    if (new Set(ids).size !== ids.length || ids.some(id => !hand.includes(id)))
      return { ok:false, reason:'选牌与当前手牌不一致，请重新选择。' };
    const shapes = decomposeCombo(ids, ctx);
    if (!shapes || !shapes.length) return { ok:false, reason:'甩牌必须是同一花色的牌。' };

    const failures = [];
    const allOther = otherHands.flat();

    for (const shape of shapes) {
      const othersWithSuit = allOther.filter(id => effectiveSuit(id, ctx) === shape.suit);
      if (shape.kind === 'single') {
        const bigger = othersWithSuit.filter(id => strength(id, ctx) > shape.high);
        if (bigger.length) failures.push({ shape, bigger: bigger.slice(0, 3) });
      } else if (shape.kind === 'pair') {
        const otherPairs = pairs(othersWithSuit);
        for (const p of otherPairs) {
          if (strength(p[0], ctx) > shape.high) {
            failures.push({ shape, bigger: [...p] });
            break;
          }
        }
      } else if (shape.kind === 'tractor') {
        const otherPairs = pairs(othersWithSuit);
        const pairPowers = otherPairs.map(p => strength(p[0], ctx)).sort((a,b) => a - b);
        const needLen = shape.count / 2;
        for (let start = 0; start < pairPowers.length; start++) {
          const run = [pairPowers[start]];
          for (let k = start + 1; k < pairPowers.length; k++) {
            if (pairPowers[k] === run[run.length - 1] + 1) run.push(pairPowers[k]);
            else break;
          }
          if (run.length >= needLen) {
            const topOfRun = run[run.length - 1];
            if (topOfRun > shape.high) {
              failures.push({ shape, bigger: run.slice(-needLen) });
              break;
            }
          }
        }
      }
    }

    if (!failures.length) return { ok:true, shapes };
    return { ok:false, reason:'甩牌失败', failures, shapes };
  }

  function getSmallestShape(shapes) {
    if (!shapes || !shapes.length) return null;
    return shapes.reduce((min, s) => {
      if (s.high < min.high) return s;
      if (s.high === min.high && s.count > min.count) return s;
      return min;
    }, shapes[0]);
  }

  function validatePlay(hand, ids, lead, ctx, otherHands) {
    if (!ids.length) return '请先点选要出的牌。';
    if (new Set(ids).size !== ids.length || ids.some(id => !hand.includes(id)))
      return '选牌与当前手牌不一致，请重新选择。';

    if (!lead) {
      const suit = effectiveSuit(ids[0], ctx);
      const sameSuit = ids.every(id => effectiveSuit(id, ctx) === suit);
      if (!sameSuit) return '首出必须是同一花色的牌；本版不支持多花色混甩。';

      const shape = combo(ids, ctx);
      if (shape) return '';

      if (otherHands) {
        const result = validateThrow(hand, ids, otherHands, ctx);
        if (result.ok) return '';
        const smallest = getSmallestShape(result.shapes);
        return 'THROW_FAIL:' + JSON.stringify({
          reason: result.reason,
          failures: (result.failures || []).map(f => ({ kind: f.shape.kind, high: f.shape.high })),
          smallest: smallest ? { kind: smallest.kind, cards: smallest.cards } : null
        });
      }
      return '';
    }

    if (ids.length !== lead.length) return `本墩领出了 ${lead.length} 张牌，请选 ${lead.length} 张。`;
    const leadShape = combo(lead, ctx);

    if (!leadShape) {
      const leadSuit = effectiveSuit(lead[0], ctx);
      const same = hand.filter(id => effectiveSuit(id, ctx) === leadSuit);
      const followed = ids.filter(id => effectiveSuit(id, ctx) === leadSuit);
      if (followed.length !== Math.min(same.length, ids.length)) {
        const label = leadSuit === 'T' ? '主牌' : SUIT_NAMES[Number(leadSuit)];
        return same.length >= ids.length
          ? `手中还有${label}，这 ${ids.length} 张必须全部跟${label}。`
          : `手中仅有 ${same.length} 张${label}，必须全部跟出，再用其他牌补齐。`;
      }
      return '';
    }

    const same = hand.filter(id => effectiveSuit(id, ctx) === leadShape.suit);
    const followed = ids.filter(id => effectiveSuit(id, ctx) === leadShape.suit);
    if (followed.length !== Math.min(same.length, ids.length)) {
      const label = leadShape.suit === 'T' ? '主牌' : SUIT_NAMES[Number(leadShape.suit)];
      return same.length >= ids.length
        ? `手中还有${label}，这 ${ids.length} 张必须全部跟${label}。`
        : `手中仅有 ${same.length} 张${label}，必须全部跟出，再用其他牌补齐。`;
    }
    if (leadShape.kind !== 'single') {
      const required = bestProfile(same, ids.length, ctx);
      const actual = profile(pairs(followed), ctx);
      if (actual[0] < required[0]) return `这门花色还能组成 ${required[0]} 个对子，跟牌须保留这些对子。`;
      if (compareProfiles(actual, required) < 0)
        return `这门花色能跟出${required.slice(1).filter(n=>n>1).map(n=>`${n} 连对`).join('、')}，请优先保留连续的对子。`;
    }
    return '';
  }

  function trickWinner(plays, ctx) {
    const leadCombo = combo(plays[0].cards, ctx);
    const leadShapes = decomposeCombo(plays[0].cards, ctx);

    if (!leadCombo) {
      if (!leadShapes || !leadShapes.length) return plays[0].seat;
      const leadTop = leadShapes[0];
      let bestSeat = plays[0].seat;
      let bestClass = leadTop.suit === 'T' ? 2 : 1;
      let bestPower = leadTop.high;
      for (const play of plays.slice(1)) {
        const shapes = decomposeCombo(play.cards, ctx);
        if (!shapes || !shapes.length) continue;
        const top = shapes[0];
        const cls = top.suit === 'T' ? 2 : top.suit === leadTop.suit ? 1 : 0;
        if (cls > bestClass || (cls === bestClass && top.high > bestPower)) {
          bestSeat = play.seat; bestClass = cls; bestPower = top.high;
        }
      }
      return bestSeat;
    }

    let bestSeat = plays[0].seat;
    let bestClass = leadCombo.suit === 'T' ? 2 : 1;
    let bestPower = leadCombo.high;
    for (const play of plays.slice(1)) {
      const shape = combo(play.cards, ctx);
      if (!shape || shape.count !== leadCombo.count || shape.kind !== leadCombo.kind) continue;
      const cls = shape.suit === 'T' ? 2 : shape.suit === leadCombo.suit ? 1 : 0;
      if (cls > bestClass || (cls === bestClass && shape.high > bestPower)) {
        bestSeat = play.seat; bestClass = cls; bestPower = shape.high;
      }
    }
    return bestSeat;
  }

  function shuffled(random=Math.random) {
    const ids = CARDS.map(c=>c.id);
    for (let i=ids.length-1;i>0;i--) {
      const j = Math.floor(random()*(i+1));
      [ids[i],ids[j]] = [ids[j],ids[i]];
    }
    return ids;
  }

  function deal(deck,dealer,level) {
    const levels = Array.isArray(level) ? [...new Set(level)].sort((a,b)=>b-a) : [level];
    if (!levels.length || levels.some(l=>!RANKS.includes(l))) throw new Error('级牌设置不正确。');
    if (deck.length !== 108 || new Set(deck).size !== 108 || deck.some(id=>!Number.isInteger(id)||id<0||id>107)) throw new Error('牌堆必须包含 108 张不同的牌。');
    const hands = [[],[],[],[]];
    for (let i=0;i<100;i++) hands[(dealer+i)%4].push(deck[i]);
    hands[dealer].push(...deck.slice(100));
    return {phase:'trump',dealer,active:dealer,ctx:{level:levels[0],levels,trump:null},hands,buried:[],initialHands:null,trick:{leader:dealer,plays:[]},history:[],scores:[0,0],usedOpen:false,reveals:0,lastThrowFail:null};
  }

  function chooseTrump(game,suit) {
    if (game.phase !== 'trump' || ![0,1,2,3].includes(suit)) throw new Error('请在选主阶段选择一种花色。');
    game.ctx.trump = suit; game.phase = 'bury';
  }

  function bury(game,ids) {
    if (game.phase !== 'bury' || ids.length !== 8 || new Set(ids).size !== 8 || ids.some(id=>!game.hands[game.dealer].includes(id))) throw new Error('请从庄家手中选择 8 张不同的牌扣底。');
    game.buried = [...ids];
    game.hands[game.dealer] = game.hands[game.dealer].filter(id=>!ids.includes(id));
    game.initialHands = game.hands.map(hand=>[...hand]);
    game.phase = 'play';
  }

  function play(game, ids) {
    if (game.phase !== 'play') throw new Error('请先完成当前步骤。');
    const lead = game.trick.plays[0]?.cards;
    const otherHands = [[],[],[]];
    let k = 0;
    for (let s = 0; s < 4; s++) {
      if (s === game.active) continue;
      otherHands[k++] = game.hands[s];
    }
    const message = validatePlay(game.hands[game.active], ids, lead, game.ctx, otherHands);
    if (message && !message.startsWith('THROW_FAIL:')) throw new Error(message);

    const seat = game.active;
    let cardsToPlay = [...ids];
    game.lastThrowFail = null;

    if (message && message.startsWith('THROW_FAIL:')) {
      const info = JSON.parse(message.slice('THROW_FAIL:'.length));
      const smallest = info.smallest;
      if (!smallest) throw new Error('甩牌失败，无法确定最小牌型。');
      cardsToPlay = [...smallest.cards];

      const penalty = ids.length * 10;
      const opponentTeam = 1 - team(seat);
      game.scores[opponentTeam] += penalty;

      game.lastThrowFail = {
        seat,
        attempted: [...ids],
        played: [...cardsToPlay],
        penalty,
        failures: info.failures || [],
        smallestKind: smallest.kind
      };
    }

    game.hands[seat] = game.hands[seat].filter(id=>!cardsToPlay.includes(id));
    game.trick.plays.push({seat, cards: [...cardsToPlay]});

    if (game.trick.plays.length === 4) {
      game.trick.winner = trickWinner(game.trick.plays, game.ctx);
      game.trick.points = points(game.trick.plays.flatMap(p=>p.cards));
      game.phase = 'trickEnd';
    } else {
      game.active = (seat + 1) % 4;
    }
  }

  function undo(game) {
    if (!['play','trickEnd'].includes(game.phase) || !game.trick.plays.length) return false;
    const last = game.trick.plays.pop();
    game.hands[last.seat].push(...last.cards);
    game.active = last.seat;
    delete game.trick.winner;
    delete game.trick.points;
    game.lastThrowFail = null;
    game.phase = 'play';
    return true;
  }

  function advance(game) {
    if (game.phase !== 'trickEnd') throw new Error('四家出完牌后才能收牌。');
    const trick = game.trick;
    game.scores[team(trick.winner)] += trick.points;
    game.history.push(trick);
    game.active = trick.winner;
    game.trick = {leader:trick.winner, plays:[]};
    game.lastThrowFail = null;
    if (game.hands.every(hand=>hand.length === 0)) {
      game.bottomWinner = trick.winner;
      game.bottomPoints = points(game.buried);
      game.scores[team(trick.winner)] += game.bottomPoints;
      game.attacker = 1 - team(game.dealer);
      game.winnerTeam = game.scores[game.attacker] >= 80 ? game.attacker : team(game.dealer);
      game.phase = 'finished';
    } else {
      game.phase = 'play';
    }
  }

  function progression(levels,dealer,winnerTeam) {
    const next = [...levels];
    next[winnerTeam] = Math.min(14,next[winnerTeam]+1);
    return {levels:next,dealer:(dealer+(team(dealer) === winnerTeam ? 2 : 1))%4,completed:next[winnerTeam] === 14};
  }

  function handsBefore(game,index) {
    const hands = game.initialHands.map(hand=>[...hand]);
    for (const trick of game.history.slice(0,index))
      for (const p of trick.plays)
        hands[p.seat] = hands[p.seat].filter(id=>!p.cards.includes(id));
    return hands;
  }

  function questions(game) {
    const first = game.history[0], highest = Math.max(...game.history.map(t=>t.points));
    const joker = game.history.flatMap(t=>t.plays).find(p=>p.cards.some(id=>card(id).rank === 16));
    const numbers = [highest,Math.max(0,highest-5),highest+5,highest+10];
    let next = 0;
    while (new Set(numbers).size < 4) { numbers.push(next); next += 5; }
    const values = [...new Set(numbers)].slice(0,4).sort((a,b)=>a-b);
    return [
      {prompt:'第一墩由哪一家收走？',options:SEATS,answer:first.winner,explanation:`第一墩由${SEATS[first.winner]}收走，共 ${first.points} 分。`},
      {prompt:'分数最多的一墩有多少分？（不含底牌）',options:values.map(n=>`${n} 分`),answer:values.indexOf(highest),explanation:`最高的一墩是 ${highest} 分，可在逐墩回放里核对。`},
      joker ? {prompt:'第一张打出的大王来自哪一家？',options:SEATS,answer:joker.seat,explanation:`第一个打出大王的是${SEATS[joker.seat]}。`}
            : {prompt:'第二墩由哪一家先出牌？',options:SEATS,answer:game.history[1].leader,explanation:`首墩赢家${SEATS[game.history[1].leader]}领出第二墩。`}
    ];
  }

  function review(game) {
    const notes = [];
    game.history.forEach((trick,index)=>{
      if (trick.plays[0].cards.length !== 1) return;
      const last = trick.plays[3], mine = team(last.seat), chosen = last.cards[0], hand = handsBefore(game,index)[last.seat];
      const won = team(trick.winner) === mine, candidates = [];
      for (const alt of hand) {
        if (face(alt) === face(chosen) || validatePlay(hand,[alt],trick.plays[0].cards,game.ctx)) continue;
        const revised = [...trick.plays.slice(0,3),{seat:last.seat,cards:[alt]}];
        const alternativeWins = team(trickWinner(revised,game.ctx)) === mine;
        const delta = points([alt]) - points([chosen]);
        let kind='', impact=0;
        if (!won && alternativeWins && trick.points>0) {kind='win';impact=100+trick.points;}
        else if (!won && !alternativeWins && delta<0) {kind='save';impact=-delta;}
        else if (won && alternativeWins && delta>0 && team(trickWinner(trick.plays.slice(0,3),game.ctx)) === mine) {kind='feed';impact=delta;}
        if (kind) candidates.push({kind,impact,index,seat:last.seat,chosen,alternative:alt,points:trick.points,delta});
      }
      candidates.sort((a,b)=>b.impact-a.impact || strength(a.alternative,game.ctx)-strength(b.alternative,game.ctx));
      if (candidates.length) notes.push(candidates[0]);
    });
    return notes.sort((a,b)=>b.impact-a.impact).slice(0,3);
  }

  function validateSavedGame(game) {
    try {
      const seatOK = value=>Number.isInteger(value)&&value>=0&&value<4;
      const cardsOK = ids=>Array.isArray(ids)&&ids.every(id=>Number.isInteger(id)&&id>=0&&id<108);
      const levelsOK = levels=>Array.isArray(levels)&&levels.length===2&&levels.every(level=>RANKS.includes(level));
      if (!game || !['trump','bury','play','trickEnd','quiz','review'].includes(game.phase)) return false;
      if (!seatOK(game.dealer)||!seatOK(game.active)||!RANKS.includes(game.ctx?.level)) return false;
      if (game.ctx.levels !== undefined) {
        if (!Array.isArray(game.ctx.levels) || !game.ctx.levels.length || game.ctx.levels.some(l=>!RANKS.includes(l)) || new Set(game.ctx.levels).size !== game.ctx.levels.length) return false;
        if (!game.ctx.levels.includes(game.ctx.level)) return false;
      }
      if (game.phase==='trump' ? game.ctx.trump!==null : ![0,1,2,3].includes(game.ctx.trump)) return false;
      if (!Array.isArray(game.hands)||game.hands.length!==4||!game.hands.every(cardsOK)||!cardsOK(game.buried)) return false;
      if (!Array.isArray(game.history)||game.history.length>25||!seatOK(game.trick?.leader)||!Array.isArray(game.trick.plays)||game.trick.plays.length>4) return false;
      if (!Array.isArray(game.scores)||game.scores.length!==2||game.scores.some(n=>!Number.isInteger(n)||n<0||n>400)) return false;
      for (const trick of [...game.history,game.trick]) {
        if (!seatOK(trick.leader)||!Array.isArray(trick.plays)) return false;
        for (const [i,p] of trick.plays.entries()) {
          if (p.seat!==(trick.leader+i)%4||!cardsOK(p.cards)||!p.cards.length||p.cards.length>25) return false;
          if (!i && !combo(p.cards, game.ctx) && !decomposeCombo(p.cards, game.ctx)) return false;
          if (p.cards.length!==trick.plays[0].cards.length) return false;
        }
      }
      const used = [...game.hands.flat(),...game.buried,...game.history.flatMap(t=>t.plays.flatMap(p=>p.cards)),...game.trick.plays.flatMap(p=>p.cards)];
      if (used.length!==108||new Set(used).size!==108) return false;
      if (['trump','bury'].includes(game.phase)) {
        if (game.buried.length||game.history.length||game.trick.plays.length||game.hands.some((h,i)=>h.length!==(i===game.dealer?33:25))) return false;
      } else {
        if (game.buried.length!==8||!Array.isArray(game.initialHands)||game.initialHands.length!==4||game.initialHands.some(h=>!cardsOK(h)||h.length!==25)) return false;
        if (new Set([...game.initialHands.flat(),...game.buried]).size!==108) return false;
        const remaining = game.initialHands.map(hand=>[...hand]);
        for (const trick of [...game.history,game.trick])
          for (const p of trick.plays) {
            if (p.cards.some(id=>!remaining[p.seat].includes(id))) return false;
            remaining[p.seat] = remaining[p.seat].filter(id=>!p.cards.includes(id));
          }
        if (remaining.some((hand,i)=>hand.length!==game.hands[i].length||hand.some(id=>!game.hands[i].includes(id)))) return false;
      }
      if (game.phase==='play'&&(game.trick.plays.length===4||game.active!==(game.trick.leader+game.trick.plays.length)%4)) return false;
      if (['quiz','review'].includes(game.phase)) {
        if (game.hands.some(h=>h.length)||game.trick.plays.length||!game.history.length||!levelsOK(game.levelsBefore)||!levelsOK(game.levelsAfter)) return false;
        if (game.bottomWinner!==game.history.at(-1).winner||game.bottomPoints!==points(game.buried)) return false;
        if (game.attacker!==1-team(game.dealer)) return false;
        if (!Array.isArray(game.answers)||game.answers.length!==3||game.answers.some(a=>a!==null&&![0,1,2,3].includes(a))) return false;
      }
      return true;
    } catch(error) { return false; }
  }

  // 出牌界面：在给定宽高里放下整手牌。优先完整牌面；放不下时改成每门一行、只露出牌角。
  function planPlayHand({ width, height, counts, label = 0, gap = 4, rowGap = 6, ratio = 88 / 62, minW = 26, maxW = 62, pad = 10 }) {
    const groups = (counts || []).filter(n => n > 0);
    const empty = { cardW: minW, cardH: Math.round(minW * ratio), fits: false, rows: 0 };
    if (!groups.length || width < 48 || height < 36) return empty;
    const cardsWidth = Math.max(36, width - label - 8);
    const innerH = Math.max(24, height - pad);
    const metrics = cardW => {
      const cardH = cardW * ratio;
      const per = Math.max(1, Math.floor((cardsWidth + gap) / (cardW + gap)));
      let rows = 0, total = 0;
      for (const n of groups) {
        const rowCount = Math.ceil(n / per);
        rows += rowCount;
        total += rowCount * cardH + Math.max(0, rowCount - 1) * gap;
      }
      total += Math.max(0, groups.length - 1) * rowGap;
      return { rows, total, cardH };
    };
    let lo = minW, hi = maxW, best = null;
    while (lo <= hi) {
      const w = (lo + hi) >> 1;
      const m = metrics(w);
      if (m.total <= innerH + 0.5) { best = { cardW: w, ...m }; lo = w + 1; }
      else hi = w - 1;
    }
    if (!best) {
      const m = metrics(minW);
      return { cardW: minW, cardH: Math.round(minW * ratio), fits: false, rows: m.rows };
    }
    return { cardW: best.cardW, cardH: Math.round(best.cardH), fits: true, rows: best.rows };
  }

  function planPlayFan({ width, height, counts, label = 0, rowGap = 6, minPeek = 14, maxH = 74, columns = 1 }) {
    const groups = (counts || []).filter(n => n > 0);
    if (!groups.length || width < 48 || height < 28) return { cardW: 36, cardH: 50, peek: 16 };
    const cols = Math.max(1, Math.min(columns | 0 || 1, groups.length));
    const rows = Math.ceil(groups.length / cols);
    const widest = Math.max(...groups);
    const fitted = Math.floor((height - 6 - Math.max(0, rows - 1) * rowGap) / rows);
    const cardH = Math.max(18, Math.min(maxH, fitted));
    let cardW = Math.max(16, Math.round(cardH * 62 / 88));
    const inner = Math.max(28, Math.floor((width - (cols - 1) * 8) / cols) - label - 8);
    if (cardW > inner) cardW = inner;
    let peek = widest <= 1 ? cardW : Math.floor((inner - cardW) / (widest - 1));
    if (peek < minPeek) {
      cardW = Math.max(16, Math.min(cardW, inner - (widest - 1) * minPeek));
      peek = widest <= 1 ? cardW : Math.floor((inner - cardW) / Math.max(1, widest - 1));
    }
    peek = Math.min(cardW, Math.max(0, peek));
    while (widest > 1 && (widest - 1) * peek + cardW > inner && peek > 0) peek--;
    while (widest > 1 && (widest - 1) * peek + cardW > inner && cardW > 16) cardW--;
    return { cardW, cardH, peek: Math.max(widest <= 1 ? cardW : 1, peek) };
  }

  function planTrickStrip({ seatWidth, count, maxW = 44, minPeek = 14, ratio = 88 / 62 }) {
    const n = Math.max(0, count | 0);
    const room = Math.max(0, Math.floor(seatWidth));
    if (n <= 1 || room <= 0) {
      const cardW = Math.max(12, Math.min(maxW, room || maxW));
      return { cardW, cardH: Math.round(cardW * ratio), peek: cardW };
    }
    let cardW = Math.min(maxW, room);
    let peek = Math.floor((room - cardW) / (n - 1));
    if (peek < minPeek) {
      cardW = Math.min(cardW, room - (n - 1) * minPeek);
      if (cardW < 12) cardW = Math.max(12, Math.min(maxW, Math.floor(room / n)));
      peek = Math.floor((room - cardW) / (n - 1));
    }
    peek = Math.min(cardW, Math.max(0, peek));
    while ((n - 1) * peek + cardW > room && peek > 0) peek--;
    while ((n - 1) * peek + cardW > room && cardW > 12) cardW--;
    return { cardW, cardH: Math.round(cardW * ratio), peek: Math.max(1, peek) };
  }

  return {RANKS,SUITS,SUIT_NAMES,SEATS,TEAMS,CARDS,card,rankName,name,points,team,face,levelList,isLevel,effectiveSuit,strength,sorted,pairs,combo,comboName,profile,bestProfile,compareProfiles,decomposeCombo,validateThrow,getSmallestShape,validatePlay,trickWinner,shuffled,deal,chooseTrump,bury,play,undo,advance,progression,handsBefore,questions,review,validateSavedGame,planPlayHand,planPlayFan,planTrickStrip};
})();
