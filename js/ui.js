(() => {
  'use strict';
  const E = globalThis.Tractor, KEY = 'tractor-trainer.v1';
  const app = document.getElementById('app'), dialog = document.getElementById('dialog');
  let selected = [], feedback = '', replayIndex = 0, saveWarning = '', notice = '', dialogReturn = null, othersOpen = false;
  const initial = () => ({
    version: 1,
    prefs: { view: 'turn' },
    match: { levels: [2,2], dealer: 0, round: 0, completed: false, mode: 'standard', companion: false, aiStyle: 'steady', aiDifficulty: 0.7, humanSeat: 0 },
    game: null,
    stats: { hands: 0, wins: [0,0], quiz: { turn: { correct: 0, total: 0 }, open: { correct: 0, total: 0 } }, recent: [] }
  });
  const AI = globalThis.TractorAI;
  const isCompanionOn = () => state.match.companion;
  const isHumanSeat = seat => !isCompanionOn() || seat === state.match.humanSeat;
  let aiTimer = null, aiPending = false;
  let state = initial();
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rank = E.rankName, seat = E.SEATS, teamName = E.TEAMS;
  const levelText = ctx => (ctx.levels || [ctx.level]).map(r => rank(r)).join('、');

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const count = n => Number.isSafeInteger(n) && n >= 0;
      const levelsOK = levels => Array.isArray(levels) && levels.length === 2 && levels.every(n => E.RANKS.includes(n));
      const stats = parsed.stats;
      if (parsed.version !== 1 || !levelsOK(parsed.match?.levels) || ![0,1,2,3].includes(parsed.match.dealer) || !count(parsed.match.round) || typeof parsed.match.completed !== 'boolean' || !['turn','open'].includes(parsed.prefs?.view)) throw new Error('invalid settings');
      if (!['standard','dual'].includes(parsed.match.mode)) parsed.match.mode = 'standard';
      if (typeof parsed.match.companion !== 'boolean') parsed.match.companion = false;
      if (!AI.STYLES.includes(parsed.match.aiStyle)) parsed.match.aiStyle = 'steady';
      if (typeof parsed.match.aiDifficulty !== 'number' || parsed.match.aiDifficulty < 0 || parsed.match.aiDifficulty > 1) parsed.match.aiDifficulty = 0.7;
      if (![0,1,2,3].includes(parsed.match.humanSeat)) parsed.match.humanSeat = 0;
      if (!count(stats?.hands) || !Array.isArray(stats.wins) || stats.wins.length !== 2 || !stats.wins.every(count) || !Array.isArray(stats.recent) || stats.recent.length > 50) throw new Error('invalid statistics');
      for (const bucket of ['turn','open']) if (!count(stats.quiz?.[bucket]?.correct) || !count(stats.quiz[bucket].total) || stats.quiz[bucket].correct > stats.quiz[bucket].total) throw new Error('invalid quiz statistics');
      for (const row of stats.recent) if (!count(row.id) || ![0,1].includes(row.winner) || !E.RANKS.includes(row.level) || !['turn','open'].includes(row.mode) || !(row.quiz === null || [0,1,2,3].includes(row.quiz)) || typeof row.date !== 'string' || !Number.isFinite(Date.parse(row.date)) || !Array.isArray(row.scores) || row.scores.length !== 2 || !row.scores.every(n => count(n) && n <= 400)) throw new Error('invalid history');
      if (parsed.game) {
        const game = parsed.game;
        if (!E.validateSavedGame(game) || !count(game.number) || game.number < 1 || !levelsOK(game.levelsBefore) || typeof game.usedOpen !== 'boolean' || !count(game.reveals)) throw new Error('invalid hand');
        if (['quiz','review'].includes(game.phase)) game.quiz = E.questions(game);
      }
      state = parsed;
      notice = state.game ? '已恢复上次练习。' : '已读取练习记录。';
    } catch(error) { saveWarning = '上次存档无法读取，或浏览器未允许本地存储。可以继续练习。'; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); saveWarning = ''; }
    catch(error) { saveWarning = '本地保存未成功，请保持页面打开；更换普通浏览模式后可保存。'; }
  }
  function announce(text) { document.getElementById('announcer').textContent = text; }
  function focusHeading(id = 'turn-heading') { document.getElementById(id)?.focus({ preventScroll: true }); }
  function statusText() { return saveWarning || notice || '进度自动保存在此浏览器'; }

  function cardHTML(id, ctx, {selectable = false, compact = false, seatIndex = null} = {}) {
    const c = E.card(id), red = c.suit === 1 || c.suit === 3 || c.rank === 16, isSelected = selected.includes(id);
    const classes = ['card', red ? 'red' : '', c.suit === 4 ? 'joker' : '', compact ? 'compact' : '', selectable ? 'selectable' : '', selectable && isSelected ? 'selected' : ''].filter(Boolean).join(' ');
    const label = c.suit === 4 ? E.name(id) : E.SUIT_NAMES[c.suit] + rank(c.rank);
    const isLev = E.isLevel(id, ctx);
    const baseLabel = label + (isLev ? '，级牌' : '');
    const content = `<span class="card-rank">${c.suit === 4 ? (c.rank === 15 ? '小王' : '大王') : rank(c.rank)}</span><span class="card-suit" aria-hidden="true">${c.suit === 4 ? '♛' : E.SUITS[c.suit]}</span><span class="card-bottom" aria-hidden="true">${c.suit === 4 ? '♛' : E.SUITS[c.suit]}</span>${isLev ? '<span class="level-dot" aria-hidden="true">级</span>' : ''}`;
    return selectable
      ? `<button type="button" class="${classes}" id="card-${id}" data-action="card" data-id="${id}" data-label="${baseLabel}" aria-label="${baseLabel}${isSelected ? '，已选' : ''}" aria-pressed="${isSelected}">${content}</button>`
      : `<span class="${classes}" role="img" aria-label="${label}${seatIndex !== null ? '，' + seat[seatIndex] : ''}">${content}</span>`;
  }
  function inlineCard(id) { const c = E.card(id); return `<span class="inline-card ${c.suit === 1 || c.suit === 3 || c.rank === 16 ? 'red-text' : ''}">${E.name(id)}</span>`; }

  function cardBackHTML({ compact = false, count = 1 } = {}) {
    const cls = ['card', 'back', compact ? 'compact' : ''].filter(Boolean).join(' ');
    return `<span class="${cls}" role="img" aria-label="背面牌"></span>`.repeat(count);
  }

  function hiddenHandHTML(count, { compact = false } = {}) {
    if (!count) return '<p class="empty-hand">手牌已出完</p>';
    return `<div class="hand-groups"><div class="suit-group"><div class="suit-label"><span class="suit-label-long">背面 · ${count} 张</span></div><div class="suit-cards">${cardBackHTML({ compact, count })}</div></div></div>`;
  }

  function handHTML(ids, ctx, options = {}) {
    if (!ids.length) return '<p class="empty-hand">手牌已出完</p>';
    const groups = new Map();
    for (const id of E.sorted(ids, ctx)) {
      const suit = E.effectiveSuit(id, ctx);
      if (!groups.has(suit)) groups.set(suit, []);
      groups.get(suit).push(id);
    }
    return `<div class="hand-groups">${[...groups].map(([suit, cards]) => {
      const longName = suit === 'T' ? '主牌' : E.SUIT_NAMES[Number(suit)];
      const shortName = suit === 'T' ? '主' : E.SUITS[Number(suit)];
      return `<div class="suit-group"><div class="suit-label"><span class="suit-label-long">${longName} · ${cards.length} 张</span><span class="suit-label-short" aria-hidden="true">${shortName}</span></div><div class="suit-cards">${cards.map(id => cardHTML(id, ctx, options)).join('')}</div></div>`;
    }).join('')}</div>`;
  }

  function topbar(compact = false) {
    const feedback = `<button data-action="wish">反馈问题</button>`;
    const rest = `<button data-action="rules">玩法规则</button><button data-action="stats">练习记录</button>${compact ? '<button data-action="restart-dialog">重开本手</button>' : ''}<button data-action="restart-all-dialog">重新开始</button>`;
    const tools = compact
      ? `<details class="more-menu"><summary>更多</summary><div class="more-menu-list">${rest}${feedback}</div></details>`
      : `${feedback}${rest}`;
    return `<header class="topbar"><div class="brand"><div class="brand-mark" aria-hidden="true">♠</div><div><h1>双升练习</h1><small>慢慢打，记得牢</small></div></div><nav class="toolbar" aria-label="游戏工具">${tools}</nav></header>`;
  }

  function matchStrip() {
    const m = state.match;
    const modeTag = m.mode === 'dual' ? '<span class="badge ochre">双级牌</span>' : '';
    return `<div class="panel match-strip"><div class="team-level"><span>南北队</span><strong>${rank(m.levels[0])}</strong><small>级</small></div><div class="divider"></div><div class="team-level team-b"><span>东西队</span><strong>${rank(m.levels[1])}</strong><small>级</small></div>${modeTag}<div class="right"><span class="muted">${state.game ? '第 ' + state.game.number + ' 手' : '两队分别升级'}</span>${!state.game || state.game.phase === 'review' ? '<button class="small-button quiet" data-action="stage" style="margin-left:12px">调整级别与庄家</button>' : ''}</div></div>`;
  }

  function companionControls() {
    const m = state.match;
    const styles = AI.STYLES.map(s => `<option value="${s}" ${m.aiStyle === s ? 'selected' : ''}>${AI.STYLE_NAMES[s]}</option>`).join('');
    const checked = m.companion ? 'checked' : '';
    return `<section class="panel companion-panel"><div class="companion-row"><label class="companion-toggle"><input type="checkbox" id="companion-toggle" data-action="toggle-companion" ${checked}><span>陪打模式</span></label><p class="muted">你坐${seat[m.humanSeat]}，其余三家由 AI 代出。AI 不会看你的牌。</p></div><div class="companion-options${m.companion ? '' : ' disabled'}"><div class="field"><label for="ai-style">AI 风格</label><select id="ai-style" data-action="ai-style">${styles}</select></div><div class="field"><label for="ai-difficulty">AI 难度</label><input id="ai-difficulty" data-action="ai-difficulty" type="range" min="1" max="5" step="1" value="${Math.round(m.aiDifficulty * 5)}"></div></div></section>`;
  }

  function welcome() {
    const m = state.match;
    return `${matchStrip()}${companionControls()}<section class="panel intro"><span class="eyebrow">${m.companion ? '一人练习 · AI 陪打' : '一人练习 · 四家轮流'}</span><h2>把每一手，慢慢想清楚。</h2><p>${m.companion ? '你坐' + seat[m.humanSeat] + '，AI 替你打其余三家。' : '你来替四家出牌，南北一队、东西一队。'}<br>出牌时默认只看当前一家，需要时再展开下方的其余三家。</p><button class="primary" data-action="deal">发牌，开始练习 <span aria-hidden="true">→</span></button><p style="margin-top:16px;font-size:17px">本手庄家：${seat[m.dealer]} · 级牌 ${rank(m.levels[E.team(m.dealer)])}${m.mode === 'dual' && m.levels[0] !== m.levels[1] ? '（双级牌：' + rank(m.levels[0]) + '、' + rank(m.levels[1]) + '同时生效）' : ''}</p></section><div class="steps"><section class="panel step"><span class="step-number">1</span><h3>选主，扣底</h3><p>庄家收下底牌，选主花色，再扣回 8 张。</p></section><section class="panel step"><span class="step-number">2</span><h3>四家轮流出牌</h3><p>${m.companion ? '到你时选牌出牌，其余三家由 AI 按风格行动。' : '点一下选牌，再点“出牌”。每墩打完，由你点击收牌。'}</p></section><section class="panel step"><span class="step-number">3</span><h3>回想，再复盘</h3><p>先回答 3 个记忆小问题，再回看出牌与配合。</p></section></div>`;
  }

  function roundInfo(g) {
    const attack = 1 - E.team(g.dealer), trump = g.ctx.trump === null ? '待选择' : E.SUIT_NAMES[g.ctx.trump];
    return `<div class="round-info"><span>${seat[g.dealer]}坐庄</span><span>级牌 <strong>${levelText(g.ctx)}</strong></span><span>主花色 <strong>${g.ctx.trump === null ? '待选择' : E.SUITS[g.ctx.trump]}</strong><span class="sr-only">${trump}</span></span><span class="right score-target">${teamName[attack]}得分 <strong>${g.scores[attack]}</strong><span class="muted">/ 80</span><span class="score-track" aria-hidden="true"><span style="width:${Math.min(100, g.scores[attack] / 80 * 100)}%"></span></span></span></div>`;
  }

  function tableHTML(g, trick = g.trick, replay = false) {
    const ended = trick.plays.length === 4;
    return `<section class="table" aria-label="${replay ? '本墩回放' : '牌桌'}"><div class="table-head"><strong>${replay ? '本墩出牌' : '第 ' + (g.history.length + 1) + ' 墩'}</strong><small>轮流顺序：南 → 西 → 北 → 东</small></div><div class="seats">${seat.map((label, i) => {
      const p = trick.plays.find(play => play.seat === i), order = trick.plays.findIndex(play => play.seat === i);
      const current = !replay && !ended && g.phase === 'play' && g.active === i;
      const won = ended && trick.winner === i;
      const badge = won ? (replay ? '收走本墩' : '收走') : current ? (replay ? '轮到出牌' : '出牌') : p ? (order === 0 ? '首出' : (replay ? '第 ' + (order + 1) + ' 家' : '')) : (replay ? (E.team(i) === E.team(g.dealer) ? '庄家队' : '抓分队') : '');
      const placeholder = current ? (replay ? '请在下面选牌' : '选牌') : (replay ? '等待出牌' : '等待');
      return `<div class="seat ${current ? 'current' : ''} ${won ? 'winner' : ''}" aria-label="${label}${current ? '，当前出牌' : ''}"><div class="seat-header"><strong class="${E.team(i) ? 'team-b' : ''}">${label}</strong>${badge ? `<span class="badge ${won ? 'ochre' : ''}">${badge}</span>` : ''}</div>${p ? `<div class="played-cards">${E.sorted(p.cards, g.ctx).map(id => cardHTML(id, g.ctx, { compact: true, seatIndex: i })).join('')}</div>` : `<div class="seat-placeholder">${placeholder}</div>`}</div>`;
    }).join('')}</div></section>`;
  }

  function otherHands(g, omit, { compact = true, label = '其余三家手牌' } = {}) {
    const hide = isCompanionOn();
    return `<section class="others" aria-label="${label}">${seat.map((labelName, i) => {
      if (i === omit) return '';
      const visible = !hide || isHumanSeat(i);
      const cards = visible ? handHTML(g.hands[i], g.ctx, { compact }) : hiddenHandHTML(g.hands[i].length, { compact });
      const body = compact ? cards : `<div class="hand-scroll"${visible ? '' : ' aria-hidden="true"'}>${cards}</div>`;
      return `<div class="panel other-hand${visible ? '' : ' hidden-hand'}" data-hand-seat="${i}"><h3>${labelName} <span class="badge ${E.team(i) ? 'ochre' : ''}">${teamName[E.team(i)]}</span> <small>${g.hands[i].length} 张</small></h3>${body}</div>`;
    }).join('')}</section>`;
  }

  function handPanel(g) {
    const choosing = g.phase === 'trump', burying = g.phase === 'bury', lead = g.trick.plays[0]?.cards;
    const aiTurn = isCompanionOn() && !isHumanSeat(g.active);
    const dealerAi = isCompanionOn() && !isHumanSeat(g.dealer);
    const title = choosing ? (dealerAi ? `AI 替${seat[g.dealer]}选主` : `${seat[g.dealer]}坐庄，请选主花色`) : burying ? (dealerAi ? `AI 替${seat[g.dealer]}扣底` : `${seat[g.dealer]}扣底，选出 8 张牌`) : aiTurn ? `AI 替${seat[g.active]}思考中…` : `轮到${seat[g.active]}出牌`;
    const leadShape = lead ? E.combo(lead, g.ctx) : null;
    const leadSuit = leadShape ? (leadShape.suit === 'T' ? '主牌' : E.SUIT_NAMES[Number(leadShape.suit)]) : '';
    const instruction = choosing
      ? (dealerAi ? 'AI 会根据手牌选一个主花色，请稍等。' : '已收下 8 张底牌。看看手牌，再选一个主花色。')
      : burying
        ? (dealerAi ? 'AI 会从庄家手牌中扣回 8 张，请稍等。' : '点选的牌会抬起并打勾，选好后点击“扣下这 8 张”。')
        : lead
          ? (leadShape ? `本墩领出${leadSuit}${E.comboName(leadShape)}，请跟 ${lead.length} 张。` : `本墩领出${lead.length} 张（甩牌），请跟 ${lead.length} 张。`)
          : (aiTurn ? '你可以展开下方查看背面手牌，或看牌桌出牌顺序。' : '领出这一墩：单张、对子、拖拉机，或同门甩牌。');
    const hand = isHumanSeat(g.active) ? handHTML(g.hands[g.active], g.ctx, { selectable: !choosing }) : hiddenHandHTML(g.hands[g.active].length, { compact: false });
    return `<section class="panel hand-panel" id="active-hand" data-hand-seat="${g.active}"><div class="turn-title"><div><h2 id="turn-heading" tabindex="-1">${title}</h2><p>${instruction}</p></div><div class="flex"><span class="badge ${E.team(g.active) ? 'ochre' : ''}">${teamName[E.team(g.active)]} · 对家${seat[(g.active + 2) % 4]}</span><span class="muted">${g.hands[g.active].length} 张</span></div></div>${(choosing && !dealerAi) ? `<div class="trump-options" aria-label="选择主花色">${E.SUITS.map((s, i) => `<button data-action="trump" data-suit="${i}" class="trump-option ${i === 1 || i === 3 ? 'red' : ''}"><span aria-hidden="true">${s}</span>${E.SUIT_NAMES[i]}主</button>`).join('')}</div>` : ''}<div id="play-error" class="feedback" role="alert">${escape(feedback)}</div><div class="hand-scroll"${aiTurn ? ' aria-hidden="true"' : ''}>${hand}</div>${(!choosing && !(burying && dealerAi) && !aiTurn) ? `<div class="hand-actions"><span class="selection-count" aria-live="polite">${seat[g.active]} · 已选 <strong>${selected.length}</strong> 张${burying ? ' / 8' : ''}</span><button class="small-button" data-action="clear" ${!selected.length ? 'disabled' : ''}>取消选择</button>${!burying && g.trick.plays.length ? '<button class="small-button" data-action="undo">撤回上一手</button>' : ''}<button class="primary" data-action="${burying ? 'bury' : 'play'}" ${burying ? (selected.length !== 8 ? 'disabled' : '') : (!selected.length ? 'disabled' : '')}>${burying ? '扣下这 8 张' : '出牌'} <span aria-hidden="true">→</span></button></div>` : ''}</section>`;
  }

  function playing(g) {
    const end = g.phase === 'trickEnd', last = end && g.hands.every(h => !h.length);
    const throwFailMsg = g.lastThrowFail
      ? `<div class="feedback throw-fail">甩牌失败：${g.lastThrowFail.failures.map(f => f.kind === 'tractor' ? '连对' : f.kind === 'pair' ? '对子' : '单张').join('、')}被管住，强制打出最小牌型，罚 ${g.lastThrowFail.penalty} 分。</div>`
      : '';
    const onTable = TABLE_PHASES.includes(g.phase);
    const foldLabel = end ? '四家手牌' : '其余三家手牌';
    const omitOthers = end ? -1 : (g.phase === 'trump' || g.phase === 'bury' ? g.dealer : g.active);
    const side = onTable
      ? `<details class="others-fold"${othersOpen ? ' open' : ''}><summary>${foldLabel}</summary>${otherHands(g, omitOthers, { compact: false, label: foldLabel })}</details>`
      : '';
    return `<div class="play-stage">${matchStrip()}${roundInfo(g)}${['play', 'trickEnd'].includes(g.phase) ? tableHTML(g) : ''}${throwFailMsg}${end ? `<section class="panel trick-result"><div><span class="eyebrow">这一墩打完了</span><h2 id="turn-heading" tabindex="-1">${seat[g.trick.winner]}收走 ${g.trick.points} 分</h2><p class="muted">${last ? '收牌后计入底牌分数，再做三个记忆小问题。' : `接下来由${seat[g.trick.winner]}领出。收牌后，刚才的牌面会隐藏。`}</p></div><div><button class="primary" data-action="advance">${last ? '收牌，回想一下' : '收牌，下一墩'} →</button><button class="small-button quiet" data-action="undo" style="display:block;margin:8px auto 0">撤回上一手</button></div></section>` : handPanel(g)}${side}<div class="play-note flex between section-gap"><small>默认只看当前一家；需要时可展开下方「${foldLabel}」。</small><button class="small-button quiet" data-action="restart-dialog">重开本手</button></div></div>`;
  }

  function quizPage(g) {
    return `<section class="panel quiz-intro"><span class="eyebrow">第 ${g.number} 手 · 记忆练习</span><h2 id="page-heading" tabindex="-1" style="margin:8px 0">先回想一下，再翻开牌局。</h2><p class="muted">共三个小问题，不限时。想不起来也没关系，复盘时可以核对。</p></section><div class="quiz-grid">${g.quiz.map((q, i) => `<section class="panel quiz-item"><span class="badge">问题 ${i + 1} / 3</span><h3>${q.prompt}</h3><div class="quiz-options" role="group" aria-label="${q.prompt}">${q.options.map((option, j) => `<button class="quiz-option" id="answer-${i}-${j}" data-action="answer" data-question="${i}" data-value="${j}" aria-pressed="${g.answers[i] === j}">${option}</button>`).join('')}</div></section>`).join('')}</div><div class="quiz-actions"><button class="quiet" data-action="skip-quiz">跳过，查看复盘</button><button class="primary" data-action="submit-quiz" ${g.answers.filter(Number.isInteger).length !== 3 ? 'disabled' : ''}>提交答案，查看复盘 →</button></div>`;
  }

  function reviewNote(note) {
    const who = seat[note.seat], actual = inlineCard(note.chosen), alt = inlineCard(note.alternative);
    const titles = { win: '留意最后一家的收分机会', save: '可以少送一些分', feed: '有给队友加分的机会' };
    let text = note.kind === 'win' ? `${who}最后出牌，实际出了 ${actual}，这墩的 ${note.points} 分归了对手。若改出手中的 ${alt}，本队能拿下这一墩。` : note.kind === 'save' ? `${who}最后出牌，实际用 ${actual} 垫牌。改出同样合法的 ${alt}，本墩仍由对手收走，但能少送 ${-note.delta} 分。` : `轮到${who}最后出牌时，队友已经领先。把 ${actual} 换成手中的 ${alt}，本队仍能收走这一墩，并多收 ${note.delta} 分。`;
    return `<article class="review-note"><span class="badge">第 ${note.index + 1} 墩</span><h3 style="margin-top:8px">${titles[note.kind]}</h3><p>${text}</p><button class="small-button" data-action="jump-replay" data-index="${note.index}">回看这一墩 →</button></article>`;
  }

  function replayHTML(g) {
    const index = Math.max(0, Math.min(replayIndex, g.history.length - 1)), trick = g.history[index];
    return `<section class="panel section-gap" id="replay"><div class="replay-header"><h2>逐墩回放</h2><nav aria-label="回放翻页"><button class="small-button" data-action="replay-prev" ${index === 0 ? 'disabled' : ''}>← 上一墩</button><strong>第 ${index + 1} / ${g.history.length} 墩</strong><button class="small-button" data-action="replay-next" ${index === g.history.length - 1 ? 'disabled' : ''}>下一墩 →</button></nav></div>${tableHTML(g, trick, true)}<p class="replay-summary">${seat[trick.leader]}领出，${seat[trick.winner]}收走 ${trick.points} 分。${index === g.history.length - 1 ? `另收底牌 ${g.bottomPoints} 分。` : ''}</p><details><summary>展开这一墩开始时的四家手牌</summary><div class="others">${E.handsBefore(g, index).map((hand, i) => `<section class="other-hand"><h3>${seat[i]} · ${hand.length} 张</h3>${handHTML(hand, g.ctx, { compact: true })}</section>`).join('')}</div></details></section>`;
  }

  function reviewPage(g) {
    const notes = E.review(g), m = state.match, won = g.winnerTeam, correct = g.skipped ? 0 : g.answers.reduce((sum, a, i) => sum + (a === g.quiz[i].answer ? 1 : 0), 0);
    const big = g.history.reduce((best, t, i) => t.points > best.points ? { points: t.points, index: i, winner: t.winner } : best, { points: -1, index: 0, winner: 0 });
    return `${matchStrip()}<section class="panel result-banner"><span class="eyebrow">第 ${g.number} 手 · 已完成</span><h2 id="page-heading" tabindex="-1">${teamName[won]}赢得这一手</h2><p>抓分的${teamName[g.attacker]}拿到 <strong>${g.scores[g.attacker]} 分</strong>，${g.scores[g.attacker] >= 80 ? '达到' : '未达到'} 80 分。${teamName[won]}从 ${rank(g.levelsBefore[won])} 升到 ${rank(g.levelsAfter[won])}。</p><div class="result-grid">${g.scores.map((score, i) => `<div class="result-score"><span>${teamName[i]}</span>　<strong>${score}</strong> 分<small>${E.team(g.dealer) === i ? '庄家队' : '抓分队'}${won === i ? ' · 本手获胜' : ''}</small></div>`).join('')}</div><p class="total-note">底牌 ${g.bottomPoints} 分归${seat[g.bottomWinner]}，已计入上方得分；两队合计 200 分（不含甩牌罚分）。</p><details><summary>查看本手底牌</summary><div class="played-cards">${g.buried.map(id => cardHTML(id, g.ctx)).join('')}</div></details><div class="result-actions"><button class="primary" data-action="${m.completed ? 'newmatch-dialog' : 'deal'}">${m.completed ? '已到 A，开始新一场' : '继续下一手'} →</button><button data-action="stage">调整下一手</button></div><p class="muted" style="margin-top:12px;font-size:17px">${m.completed ? '本场已结束。新一场两队从 2 开始，也可以手动调整级别继续练。' : `下一手：${seat[m.dealer]}坐庄，打 ${rank(m.levels[E.team(m.dealer)])}${m.mode === 'dual' && m.levels[0] !== m.levels[1] ? '（双级牌）' : ''}。完成复盘后，按自己的节奏继续。`}</p></section><section class="panel section-gap"><div class="flex between"><h2>记忆回想</h2><span class="badge">${g.skipped ? '本手已跳过' : `答对 ${correct} / 3 题`}</span></div><p class="muted" style="margin-top:8px;font-size:17px">${g.usedOpen ? '本手曾展开四家手牌，成绩记在“全牌观察”中。' : '本手只查看当前一家，成绩记在“轮流记牌”中。'}</p><div class="answer-list">${g.quiz.map((q, i) => `<article class="answer-row ${g.skipped || g.answers[i] !== q.answer ? 'wrong' : ''}"><strong>${g.skipped ? '—' : g.answers[i] === q.answer ? '✓' : '○'} ${q.prompt}</strong><p>${!g.skipped ? `你的答案：${q.options[g.answers[i]]}。` : ''}${q.explanation}</p></article>`).join('')}</div></section><section class="panel section-gap"><h2>出牌与配合</h2><div class="review-list">${notes.length ? notes.map(reviewNote).join('') : `<article class="review-note"><h3>回看分数最多的一墩</h3><p>第 ${big.index + 1} 墩由${seat[big.winner]}收走 ${big.points} 分。想一想：当时谁在领牌？队友是否需要你留住大牌？</p><button class="small-button" data-action="jump-replay" data-index="${big.index}">回看这一墩 →</button></article>`}</div><p class="review-caveat">复盘只比较最后一家当时能看到的信息与合法单张选择，帮助理解当墩得失。是否值得留大牌、拆对子，还要结合后续牌势。</p></section>${replayHTML(g)}`;
  }

  const TABLE_PHASES = ['trump', 'bury', 'play', 'trickEnd'];

  function syncOtherHandSizing() {
    const main = document.querySelector('.is-play #active-hand .hand-scroll');
    if (!main) return;
    const style = getComputedStyle(main);
    const vars = ['--tc-w', '--tc-h', '--tc-gap', '--tc-row-gap', '--tc-peek'];
    const fan = main.classList.contains('hand-fan');
    for (const scroll of document.querySelectorAll('.is-play .other-hand .hand-scroll')) {
      for (const name of vars) scroll.style.setProperty(name, style.getPropertyValue(name));
      scroll.classList.toggle('hand-fan', fan);
    }
  }

  function fitTrumpHand() {
    const scroll = document.querySelector('.is-trump #active-hand .hand-scroll');
    if (!scroll || scroll.clientHeight < 40) return;
    const overflows = () => {
      const last = scroll.querySelector('.suit-group:last-child');
      return !!last && last.getBoundingClientRect().bottom > scroll.getBoundingClientRect().bottom + 1;
    };
    const apply = (w, scrollY) => {
      scroll.style.setProperty('--tc-w', w + 'px');
      scroll.style.setProperty('--tc-h', Math.round(w * 88 / 62) + 'px');
      scroll.style.overflowY = scrollY;
    };
    let lo = 22, hi = Math.min(62, Math.floor(scroll.clientWidth)), best = 22;
    while (lo <= hi) {
      const w = (lo + hi) >> 1;
      apply(w, 'hidden');
      if (!overflows()) { best = w; lo = w + 1; }
      else hi = w - 1;
    }
    apply(best, 'hidden');
    if (overflows()) apply(best, 'auto');
    syncOtherHandSizing();
  }

  function handOverflows(scroll) {
    if (scroll.scrollHeight > scroll.clientHeight + 1 || scroll.scrollWidth > scroll.clientWidth + 1) return true;
    const box = scroll.getBoundingClientRect();
    return [...scroll.querySelectorAll('.card')].some(card => {
      const rect = card.getBoundingClientRect();
      return rect.right > box.right + 1 || rect.bottom > box.bottom + 1 || rect.left < box.left - 1 || rect.top < box.top - 1;
    });
  }

  function fitTrick(table) {
    if (!table) return;
    const seats = [...table.querySelectorAll('.seat')];
    if (!seats.length) return;
    const counts = seats.map(seatEl => seatEl.querySelectorAll('.played-cards .card').length);
    const room = Math.min(...seats.map(seatEl => seatEl.clientWidth));
    const narrow = room > 0 && room < 140;
    const plan = E.planTrickStrip({
      seatWidth: Math.max(0, room - (narrow ? 4 : 10)),
      count: Math.max(0, ...counts),
      maxW: narrow ? 28 : 44,
      minPeek: narrow ? 11 : 14,
    });
    table.style.setProperty('--pc-w', plan.cardW + 'px');
    table.style.setProperty('--pc-h', plan.cardH + 'px');
    table.style.setProperty('--pc-peek', plan.peek + 'px');
  }

  function fitPlayHand() {
    const table = document.querySelector('.is-play .table');
    if (table) fitTrick(table);
    const scroll = document.querySelector('.is-play #active-hand .hand-scroll');
    if (!scroll || scroll.clientHeight < 24) return;
    const groups = [...scroll.querySelectorAll('.suit-cards')];
    if (!groups.length) return;
    const counts = groups.map(el => el.querySelectorAll('.card').length);
    const label = [...scroll.querySelectorAll('.suit-label')].reduce((max, el) => Math.max(max, Math.ceil(el.getBoundingClientRect().width)), 0);
    const columns = (getComputedStyle(scroll.querySelector('.hand-groups')).gridTemplateColumns || '').split(' ').filter(part => part && part !== 'none').length || 1;
    const box = getComputedStyle(scroll);
    const width = scroll.clientWidth - (parseFloat(box.paddingLeft) || 0) - (parseFloat(box.paddingRight) || 0);
    const height = scroll.clientHeight - (parseFloat(box.paddingTop) || 0) - (parseFloat(box.paddingBottom) || 0);
    let plan = E.planPlayHand({ width, height, counts, label, pad: 4 });
    const apply = (w, h) => {
      scroll.style.setProperty('--tc-w', w + 'px');
      scroll.style.setProperty('--tc-h', h + 'px');
    };
    scroll.classList.remove('hand-fan');
    if (plan.fits) {
      apply(plan.cardW, plan.cardH);
      let w = plan.cardW;
      while (handOverflows(scroll) && w > 26) {
        w -= 1;
        apply(w, Math.round(w * 88 / 62));
      }
      if (handOverflows(scroll)) plan = { fits: false };
    }
    if (!plan.fits) {
      scroll.classList.add('hand-fan');
      let budget = height;
      let fan = E.planPlayFan({ width, height: budget, counts, label: label < 12 ? 0 : label, columns });
      const applyFan = next => {
        apply(next.cardW, next.cardH);
        scroll.style.setProperty('--tc-peek', next.peek + 'px');
      };
      applyFan(fan);
      let guard = 0;
      while (handOverflows(scroll) && budget > 72 && guard < 24) {
        budget -= 6;
        guard += 1;
        fan = E.planPlayFan({ width, height: budget, counts, label: label < 12 ? 0 : label, columns });
        applyFan(fan);
      }
    }
    syncOtherHandSizing();
  }

  function aiDelay() {
    // 舒适的小延迟，难度越低思考略久（营造“Companion”感）
    const base = 600 + Math.random() * 400;
    return base + (1 - state.match.aiDifficulty) * 300;
  }

  function clearAiTimer() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    aiPending = false;
  }

  function runAiAction() {
    const g = state.game;
    if (!g || !isCompanionOn()) return;
    aiPending = false;
    const m = state.match;
    try {
      if (g.phase === 'trump' && !isHumanSeat(g.dealer)) {
        const res = AI.chooseTrump(g, g.dealer, m.aiStyle, m.aiDifficulty);
        E.chooseTrump(g, res.suit);
        selected = []; feedback = '';
      } else if (g.phase === 'bury' && !isHumanSeat(g.dealer)) {
        const res = AI.bury(g, g.dealer, m.aiStyle, m.aiDifficulty);
        E.bury(g, res.cards);
        selected = []; feedback = '';
      } else if (g.phase === 'play' && !isHumanSeat(g.active)) {
        const res = AI.play(g, g.active, m.aiStyle, m.aiDifficulty);
        E.play(g, res.cards);
        selected = []; feedback = '';
      } else if (g.phase === 'trickEnd') {
        E.advance(g);
        if (g.phase === 'finished') { recordRound(g); }
      } else {
        return;
      }
      save(); render();
      const msg = g.phase === 'play' ? `轮到${seat[g.active]}出牌。` : g.phase === 'trickEnd' ? `${seat[g.trick.winner]}收走 ${g.trick.points} 分，请点击收牌。` : g.phase === 'bury' ? '请选出 8 张牌扣底。' : '这一手结束，先回想三个小问题。';
      announce(msg);
    } catch (error) {
      feedback = error.message || 'AI 这一步没有完成，请重新选择。';
      render(); announce(feedback);
    }
  }

  function scheduleAi() {
    const g = state.game;
    if (!g || !isCompanionOn() || aiPending) return;
    const needsAi = (g.phase === 'trump' && !isHumanSeat(g.dealer)) ||
                    (g.phase === 'bury' && !isHumanSeat(g.dealer)) ||
                    (g.phase === 'play' && !isHumanSeat(g.active)) ||
                    (g.phase === 'trickEnd');
    if (!needsAi) return;
    aiPending = true;
    if (aiTimer) clearTimeout(aiTimer);
    aiTimer = setTimeout(() => { aiTimer = null; runAiAction(); }, aiDelay());
  }

  function render() {
    const focused = document.activeElement?.id;
    const g = state.game;
    const fit = g && g.phase !== 'quiz' && g.phase !== 'review';
    const trump = g && g.phase === 'trump';
    const table = g && TABLE_PHASES.includes(g.phase);
    app.innerHTML = `<div class="shell${fit ? ' play-fit' : ''}${trump ? ' is-trump' : ''}${table ? ' is-play' : ''}">${topbar(table)}<main>${!g ? welcome() : g.phase === 'quiz' ? quizPage(g) : g.phase === 'review' ? reviewPage(g) : playing(g)}</main><footer class="footer"><span class="${saveWarning ? 'save-warning' : ''}">${escape(statusText())}</span><span>无需登录 · 离线可用 · 不限时</span></footer></div>`;
    if (trump) fitTrumpHand();
    else if (table) fitPlayHand();
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
    scheduleAi();
  }

  function refreshSelectionUI() {
    const g = state.game;
    if (!g) return;
    for (const btn of document.querySelectorAll('#active-hand .card.selectable')) {
      const on = selected.includes(Number(btn.dataset.id));
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', btn.dataset.label + (on ? '，已选' : ''));
    }
    const count = document.querySelector('.selection-count strong');
    if (count) count.textContent = selected.length;
    const clearBtn = document.querySelector('.hand-actions [data-action="clear"]');
    if (clearBtn) clearBtn.disabled = !selected.length;
    const mainBtn = document.querySelector('.hand-actions [data-action="play"],.hand-actions [data-action="bury"]');
    if (mainBtn) mainBtn.disabled = g.phase === 'bury' ? selected.length !== 8 : !selected.length;
    const err = document.getElementById('play-error');
    if (err) err.textContent = feedback;
  }

  function startHand(restart = false) {
    if (!restart) state.match.round++;
    const m = state.match;
    clearAiTimer();
    state.game = E.deal(E.shuffled(), m.dealer, m.levels[E.team(m.dealer)]);
    const g = state.game;
    g.number = m.round;
    g.levelsBefore = [...m.levels];
    g.usedOpen = false;
    othersOpen = false;
    selected = []; feedback = ''; notice = '';
    save(); render(); focusHeading();
    announce(`${seat[g.dealer]}坐庄，先选择主花色。`);
  }

  function recordRound(g) {
    const next = E.progression(g.levelsBefore, g.dealer, g.winnerTeam);
    Object.assign(state.match, next);
    g.levelsAfter = [...next.levels];
    state.stats.hands++;
    state.stats.wins[g.winnerTeam]++;
    const stamp = { id: Date.now(), date: new Date().toISOString(), winner: g.winnerTeam, scores: [...g.scores], level: g.ctx.level, mode: g.usedOpen ? 'open' : 'turn', quiz: null };
    state.stats.recent.unshift(stamp);
    state.stats.recent = state.stats.recent.slice(0, 50);
    g.recordId = stamp.id;
    g.quiz = E.questions(g);
    g.answers = [null, null, null];
    g.phase = 'quiz';
    replayIndex = 0;
  }

  function submitQuiz(skip) {
    const g = state.game;
    if (g.phase !== 'quiz' || (!skip && g.answers.some(a => a === null))) return;
    g.skipped = skip;
    if (!skip) {
      const correct = g.answers.reduce((sum, a, i) => sum + (a === g.quiz[i].answer ? 1 : 0), 0), bucket = state.stats.quiz[g.usedOpen ? 'open' : 'turn'];
      bucket.correct += correct;
      bucket.total += g.quiz.length;
      const recent = state.stats.recent.find(s => s.id === g.recordId);
      if (recent) recent.quiz = correct;
    }
    g.phase = 'review';
    save(); render(); focusHeading('page-heading');
    window.scrollTo({ top: 0 });
  }

  function showDialog(title, body, actions = '') {
    dialogReturn = document.activeElement;
    dialog.innerHTML = `<div class="dialog-header"><h2 id="dialog-title">${title}</h2><button class="small-button" data-action="close-dialog" aria-label="关闭窗口">关闭</button></div><div class="dialog-body">${body}</div>${actions ? `<div class="dialog-actions">${actions}</div>` : ''}`;
    dialog.showModal();
  }
  function closeDialog() { dialog.close(); dialogReturn?.isConnected && dialogReturn.focus({ preventScroll: true }); }

  function rulesDialog() {
    showDialog('本版玩法规则', `<p>这是四家全部由你操作的双升练习。采用以下简化规则，牌局不会限时。</p><h3>发牌、选主与扣底</h3><ul><li>两副牌，共 108 张。四家各 25 张，庄家再收下 8 张底牌，选主花色后扣回 8 张。</li><li>南北一队，东西一队。按南 → 西 → 北 → 东轮流；庄家首出，此后每墩赢家领出。</li><li>本手级牌取庄家队的级别。大王、小王、所有级牌及主花色的牌，都是主牌。</li></ul><h3>主牌大小与拖拉机</h3><p>大王 ＞ 小王 ＞ 正级牌（主花色级牌）＞ 副级牌（其他花色级牌）＞ 其他主花色牌。同花色同点的两张才是一对；同门连续的对子组成拖拉机。</p><h3>甩牌（AAK 这种一次出）</h3><ul><li>首出时，可以把同门花色的多张大牌一起甩出，例如 AAK、AKK、AQQJJ、AAKKQQ、98844。</li><li>甩牌成功的条件：甩出的每个牌型（单张、对子、拖拉机）都必须是全场最大。其余三家只要有任何一张牌能大过其中任一个牌型，甩牌就失败。</li><li>甩牌失败时，强制打出甩牌中<strong>最小的那个牌型</strong>，并按被管住的张数罚分：每张 10 分，加到对方得分中。例如甩 AAK 被管住，若最小牌型是 K，则只出 K，罚 10 分。</li><li>支持的甩牌组合：纯单张（AK、AKQ）、纯对子（AA、AAKK）、单张+对子混合（AAK、AKK）、含拖拉机的组合（AAKKQQ）。</li></ul><h3>必须怎样跟牌</h3><ul><li>首出支持单张、对子、拖拉机、甩牌。</li><li>其他三家跟相同张数。有领出门类的牌必须跟；不足时必须全部跟出，再用其他牌补齐。所有主牌视为同一门。</li><li>跟对子、拖拉机时，先满足能跟出的对子数量；在这些对子中优先保留最长连对，再保留次长连对。剩余张数用同门单张补足。</li><li>只有与领出牌型相同的跟牌才可争这一墩。缺门时，可以用同样牌型的主牌毙牌；散牌、混合花色不能毙牌。</li></ul><h3>得分与升级</h3><ul><li>5 计 5 分，10 与 K 各计 10 分，两副牌共 200 分。</li><li>每墩牌分归赢家所在队；底牌分数归最后一墩的赢家，不加倍。</li><li>非庄家队拿到 80 分或以上获胜，否则庄家队获胜。胜队升一级并取得下一手庄位，升到 A 时本场结束。</li></ul><h3>双级牌模式</h3><p>在“调整级别与庄家”里可以把级牌模式改为“双级牌”。此时两队各自的级别同时生效（例如南北打 A、东西打 K，或两队都打 A、K）。级牌顺序为：正A ＞ 正K ＞ 副A ＞ 副K（按级别从高到低、同级正牌大于副牌）。</p><h3>记忆与复盘</h3><p>选牌后再按“出牌”，不会自动替任何一家出牌。每墩点击收牌后隐藏牌面，收牌前可以撤回上一家。选主、扣底与出牌时，页面下方可以展开其余三家手牌，默认收起；展开后与自己的手牌同一套牌面。展开过记入“全牌观察”成绩。</p><p>一手结束后，先做 3 个不限时回想题，再看得分与回放。出牌复盘只比较最后一家已知牌面下的合法单张选择，不能保证整局最优。</p>`);
  }

  function statsDialog() {
    const stats = state.stats, all = stats.quiz.turn.total + stats.quiz.open.total, correct = stats.quiz.turn.correct + stats.quiz.open.correct;
    const score = b => b.total ? `${Math.round(b.correct / b.total * 100)}%（${b.correct}/${b.total} 题）` : '还没有记录';
    showDialog('练习记录', `<p class="muted">只统计已完成的牌局；回想题可跳过，跳过不计分。</p><div class="stats-grid"><div class="stat-number">已完成<strong>${stats.hands} 手</strong></div><div class="stat-number">已作答<strong>${all} 题</strong></div><div class="stat-number">答对比例<strong>${all ? Math.round(correct / all * 100) + '%' : '—'}</strong></div></div><p>轮流记牌：<strong>${score(stats.quiz.turn)}</strong></p><p>全牌观察：<strong>${score(stats.quiz.open)}</strong></p><h3>最近完成的牌局</h3>${stats.recent.length ? stats.recent.slice(0, 10).map(item => `<div class="history-row"><div><strong>${teamName[item.winner]}胜 · 打 ${rank(item.level)}</strong><p>${escape(new Date(item.date).toLocaleDateString('zh-CN'))} · ${item.mode === 'open' ? '全牌观察' : '轮流记牌'} · ${item.quiz === null ? '未作答' : item.quiz + '/3 题'}</p></div><span>南北 ${item.scores[0]}<br>东西 ${item.scores[1]}</span></div>`).join('') : '<p class="muted">完整打完一手后，记录会出现在这里。</p>'}`);
  }

  function stageDialog(newMatch = false) {
    const m = state.match;
    const levels = newMatch ? [2, 2] : m.levels;
    const dealer = newMatch ? 0 : m.dealer;
    const mode = newMatch ? 'standard' : m.mode;
    const styles = AI.STYLES.map(s => `<option value="${s}" ${m.aiStyle === s ? 'selected' : ''}>${AI.STYLE_NAMES[s]}</option>`).join('');
    const companionBody = `<div class="field"><label for="companion">陪打模式</label><select id="companion"><option value="false" ${m.companion ? '' : 'selected'}>关闭（一人四家）</option><option value="true" ${m.companion ? 'selected' : ''}>开启（你坐${seat[m.humanSeat]}，AI 打其余三家）</option></select></div><div class="field"><label for="ai-style">AI 风格</label><select id="ai-style">${styles}</select></div><div class="field"><label for="ai-difficulty">AI 难度</label><input id="ai-difficulty" type="range" min="1" max="5" step="1" value="${Math.round(m.aiDifficulty * 5)}"></div>`;
    showDialog(newMatch ? '开始新一场' : '调整下一手', `<p>设置双方级别、庄家与级牌模式。已经完成的牌局和练习记录会保留。</p><div class="field-grid"><div class="field"><label for="level-0">南北队级别</label><select id="level-0">${E.RANKS.map(r => `<option value="${r}" ${r === levels[0] ? 'selected' : ''}>${rank(r)}</option>`).join('')}</select></div><div class="field"><label for="level-1">东西队级别</label><select id="level-1">${E.RANKS.map(r => `<option value="${r}" ${r === levels[1] ? 'selected' : ''}>${rank(r)}</option>`).join('')}</select></div><div class="field"><label for="dealer">下一手庄家</label><select id="dealer">${seat.map((name, i) => `<option value="${i}" ${i === dealer ? 'selected' : ''}>${name}（${teamName[E.team(i)]}）</option>`).join('')}</select></div><div class="field"><label for="mode">级牌模式</label><select id="mode"><option value="standard" ${mode === 'standard' ? 'selected' : ''}>标准（单级牌）</option><option value="dual" ${mode === 'dual' ? 'selected' : ''}>双级牌（两队级别同时生效）</option></select></div></div><h3 style="margin-top:22px">陪打</h3><div class="field-grid">${companionBody}</div>`, `<button data-action="close-dialog">取消</button><button class="primary" data-action="apply-stage" data-new="${newMatch}">${newMatch ? '设置好，发牌' : '保存设置'}</button>`);
  }

  function restartAllDialog() {
    showDialog('全部重新开始？', `<p>将重新开始整场比赛：</p><ul style="margin-top:10px"><li>双方级别回到 <strong>2</strong></li><li>庄家轮换到 <strong>南家</strong></li><li>当前这一手牌作废，回到发牌前</li></ul><p class="muted" style="margin-top:12px">已经完成的练习记录（手数、回想题正确率、最近牌局）会保留。</p>`, `<button data-action="close-dialog">取消</button><button class="primary danger" data-action="confirm-restart-all">全部重新开始</button>`);
  }


  function browserHint() {
    try {
      const ua = navigator.userAgent || '';
      const mobile = /Mobile|Android|iPhone|iPad/i.test(ua);
      const name = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '浏览器';
      return `${name}${mobile ? ' · 手机' : ' · 电脑'}`.slice(0, 200);
    } catch (_) {
      return '';
    }
  }

  function wishReady() {
    return Boolean((globalThis.APP_CONFIG || {}).feedbackUrl);
  }

  function wishDialog() {
    if (!wishReady()) {
      showDialog('反馈问题', `<p>反馈暂时还在准备中。</p>`, `<button class="primary" data-action="close-dialog">知道了</button>`);
      return;
    }
    showDialog(
      '反馈问题',
      `<p>哪里不顺手、哪里想改一改，都可以写在这里。我们会慢慢看。</p>
      <div class="field" style="margin-top:18px">
        <label for="wish-kind">类型</label>
        <select id="wish-kind">
          <option value="Bug（行为不对）">Bug（行为不对）</option>
          <option value="规则/文案疑问">规则/文案疑问</option>
          <option value="小改进">小改进</option>
          <option value="其他" selected>其他</option>
        </select>
      </div>
      <div class="field" style="margin-top:16px">
        <label for="wish-message">想说的话</label>
        <textarea id="wish-message" rows="5" maxlength="4000" placeholder="例如：选主后扣底，点出牌没有反应……" autocomplete="on"></textarea>
      </div>
      <div class="field" style="margin-top:16px">
        <label for="wish-browser">浏览器与设备（可改）</label>
        <input id="wish-browser" type="text" maxlength="200" autocomplete="on" value="${escape(browserHint())}" placeholder="例如 Chrome 120 / iPhone Safari">
      </div>
      <div class="hp-field" aria-hidden="true">
        <label for="wish-hp">网站</label>
        <input id="wish-hp" type="text" tabindex="-1" autocomplete="off">
      </div>
      <p id="wish-status" class="feedback" role="status"></p>`,
      `<button data-action="close-dialog">取消</button><button class="primary" data-action="submit-wish" id="wish-submit">送出</button>`
    );
    queueMicrotask(() => document.getElementById('wish-message')?.focus());
  }

  async function submitWish() {
    const status = document.getElementById('wish-status');
    const submitBtn = document.getElementById('wish-submit');
    const fields = {
      kind: document.getElementById('wish-kind')?.value || '其他',
      message: document.getElementById('wish-message')?.value || '',
      browser: document.getElementById('wish-browser')?.value || '',
      hp: document.getElementById('wish-hp')?.value || '',
    };

    if (submitBtn) submitBtn.disabled = true;
    if (status) status.textContent = '正在送出……';

    try {
      const result = await globalThis.Wish.submitWish(globalThis.APP_CONFIG || {}, fields);
      if (!result.ok) {
        if (status) status.textContent = result.error || '刚才没送出去，请稍后再试。';
        announce(result.error || '刚才没送出去，请稍后再试。');
        if (submitBtn) submitBtn.disabled = false;
        if (/多写几个字/.test(result.error || '')) document.getElementById('wish-message')?.focus();
        return;
      }
      closeDialog();
      notice = '已收到，我们会慢慢看。';
      render();
      announce(notice);
    } catch (err) {
      const fallback = globalThis.Wish?.submitErrorFromCause?.(err) || '刚才没送出去，请稍后再试。';
      if (status) status.textContent = fallback;
      announce(fallback);
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  function handle(action, el) {
    const g = state.game;
    if (action === 'close-dialog') return closeDialog();
    if (action === 'wish') return wishDialog();
    if (action === 'submit-wish') return submitWish();
    if (action === 'rules') return rulesDialog();
    if (action === 'stats') return statsDialog();
    if (action === 'stage') return stageDialog();
    if (action === 'newmatch-dialog') return stageDialog(true);
    if (action === 'restart-all-dialog') return restartAllDialog();
    if (action === 'confirm-restart-all') {
      closeDialog();
      clearAiTimer();
      const stats = state.stats, prefs = state.prefs;
      state = initial();
      state.stats = stats;
      state.prefs = prefs;
      selected = []; feedback = ''; replayIndex = 0; notice = '';
      save(); render(); window.scrollTo({ top: 0 });
      announce('已全部重新开始，可以发牌了。');
      return;
    }
    if (action === 'apply-stage') {
      state.match.levels = [0, 1].map(i => Number(document.getElementById('level-' + i).value));
      state.match.dealer = Number(document.getElementById('dealer').value);
      state.match.mode = document.getElementById('mode').value;
      const companionEl = document.getElementById('companion');
      if (companionEl) state.match.companion = companionEl.value === 'true';
      const styleEl = document.getElementById('ai-style');
      if (styleEl && AI.STYLES.includes(styleEl.value)) state.match.aiStyle = styleEl.value;
      const diffEl = document.getElementById('ai-difficulty');
      if (diffEl) state.match.aiDifficulty = Math.max(0, Math.min(1, Number(diffEl.value) / 5));
      state.match.completed = false;
      const fresh = el.dataset.new === 'true';
      closeDialog();
      if (fresh) { state.match.round = 0; return startHand(); }
      save(); render(); announce('下一手的级别与庄家已调整。');
      return;
    }
    if (action === 'deal') return startHand();
    if (action === 'restart-dialog') return showDialog('重新发这一手？', '<p>当前这一手会重新洗牌。双方级别与之前完成的练习记录保留。</p>', '<button data-action="close-dialog">继续当前牌局</button><button class="primary" data-action="restart">重新发牌</button>');
    if (action === 'restart') { closeDialog(); return startHand(true); }
    if (action === 'trump') { E.chooseTrump(g, Number(el.dataset.suit)); selected = []; feedback = ''; }
    else if (action === 'card') {
      const id = Number(el.dataset.id);
      feedback = '';
      if (selected.includes(id)) selected = selected.filter(c => c !== id);
      else if (g.phase === 'bury' && selected.length === 8) { feedback = '已经选了 8 张。若想更换，请先取消其中一张。'; }
      else selected.push(id);
      refreshSelectionUI();
      if (feedback) announce(feedback);
      return;
    }
    else if (action === 'clear') { selected = []; feedback = ''; render(); return; }
    else if (action === 'bury') { E.bury(g, selected); selected = []; feedback = ''; }
    else if (action === 'play') {
      try {
        E.play(g, selected);
        selected = []; feedback = '';
      } catch (err) {
        feedback = err.message || '出牌没有完成，请重新选择。';
        render(); announce(feedback);
        document.getElementById('play-error')?.scrollIntoView({ block: 'nearest' });
        return;
      }
    }
    else if (action === 'undo') { E.undo(g); selected = []; feedback = ''; clearAiTimer(); }
    else if (action === 'advance') { clearAiTimer(); E.advance(g); if (g.phase === 'finished') recordRound(g); }
    else if (action === 'answer') { g.answers[Number(el.dataset.question)] = Number(el.dataset.value); save(); render(); return; }
    else if (action === 'submit-quiz') return submitQuiz(false);
    else if (action === 'skip-quiz') return submitQuiz(true);
    else if (['replay-prev', 'replay-next', 'jump-replay'].includes(action)) {
      const jump = action === 'jump-replay';
      replayIndex = jump ? Number(el.dataset.index) : Math.max(0, Math.min(g.history.length - 1, replayIndex + (action === 'replay-next' ? 1 : -1)));
      const replay = document.getElementById('replay');
      replay.outerHTML = replayHTML(g);
      if (jump) document.getElementById('replay').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
      else document.querySelector(`[data-action="${action}"]`)?.focus({ preventScroll: true });
      announce(`回放第 ${replayIndex + 1} 墩。`);
      return;
    } else return;
    save(); render();
    const label = g.phase === 'quiz' ? 'page-heading' : 'turn-heading';
    focusHeading(label);
    if (g.phase === 'quiz') window.scrollTo({ top: 0 });
    announce(g.phase === 'play' ? `轮到${seat[g.active]}出牌。` : g.phase === 'trickEnd' ? `${seat[g.trick.winner]}收走 ${g.trick.points} 分，请点击收牌。` : g.phase === 'bury' ? '请选出 8 张牌扣底。' : '这一手结束，先回想三个小问题。');
  }

  document.addEventListener('click', event => {
    const el = event.target.closest('button[data-action]');
    if (!el || el.disabled) return;
    try { handle(el.dataset.action, el); }
    catch (error) { feedback = error.message || '这一步没有完成，请重新选择。'; render(); announce(feedback); document.getElementById('play-error')?.scrollIntoView({ block: 'nearest' }); }
  });
  document.addEventListener('change', event => {
    const el = event.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'toggle-companion') {
      state.match.companion = el.checked;
      save(); render();
      return;
    }
    if (action === 'ai-style') {
      if (AI.STYLES.includes(el.value)) { state.match.aiStyle = el.value; save(); }
      return;
    }
    if (action === 'ai-difficulty') {
      const v = Number(el.value);
      if (Number.isFinite(v)) { state.match.aiDifficulty = Math.max(0, Math.min(1, v / 5)); save(); }
    }
  });
  window.addEventListener('resize', () => {
    const phase = state.game?.phase;
    if (phase === 'trump') fitTrumpHand();
    else if (TABLE_PHASES.includes(phase)) fitPlayHand();
  });
  function noteOthersFold(fold) {
    if (!fold?.classList?.contains('others-fold') || fold.open === othersOpen) return;
    othersOpen = fold.open;
    const g = state.game;
    if (!g || !TABLE_PHASES.includes(g.phase)) return;
    if (othersOpen) {
      if (!g.usedOpen && !isCompanionOn()) { g.usedOpen = true; g.reveals++; save(); }
      if (g.phase === 'trump') fitTrumpHand();
      else fitPlayHand();
      announce(g.phase === 'trump' || g.phase === 'bury'
        ? '已展开其余三家手牌。'
        : '已展开其余三家手牌。只有当前行动的一家可以选牌。');
    } else announce('已收起其余三家手牌。');
  }
  document.addEventListener('toggle', event => noteOthersFold(event.target), true);
  document.addEventListener('click', event => {
    const from = event.target.nodeType === 1 ? event.target : event.target.parentElement;
    const summary = from?.closest?.('.others-fold > summary');
    if (!summary) return;
    const fold = summary.parentElement;
    requestAnimationFrame(() => noteOthersFold(fold));
  });
  load(); render();
})();
