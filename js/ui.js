(() => {
  'use strict';
  const E = globalThis.Tractor;
  const W = globalThis.Wish;
  const KEY = 'tractor-trainer.v1';
  const app = document.getElementById('app');
  const dialog = document.getElementById('dialog');
  let selected = [];
  let feedback = '';
  let notice = '';
  let saveWarning = '';
  let replayIndex = 0;
  let dialogReturn = null;

  const initial = () => ({
    version: 1,
    prefs: { view: 'turn' },
    match: { levels: [2, 2], dealer: 0, round: 0, completed: false, mode: 'standard' },
    game: null,
    stats: { hands: 0, wins: [0, 0], quiz: { turn: { correct: 0, total: 0 }, open: { correct: 0, total: 0 } }, recent: [] },
  });
  let state = initial();

  const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rank = E.rankName;
  const seat = E.SEATS;
  const teamName = E.TEAMS;
  const levelText = (ctx) => (ctx.levels || [ctx.level]).map(rank).join('、');
  const cfg = () => globalThis.APP_CONFIG || {};

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.version !== 1) throw new Error('ver');
      if (parsed.game && !E.validateSavedGame(parsed.game)) throw new Error('game');
      if (parsed.game && ['quiz', 'review'].includes(parsed.game.phase)) parsed.game.quiz = E.questions(parsed.game);
      state = parsed;
      notice = state.game ? '已恢复上次练习。' : '已读取练习记录。';
    } catch (_) {
      saveWarning = '上次存档无法读取，可以继续练习。';
    }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      saveWarning = '';
    } catch (_) {
      saveWarning = '本地保存未成功。';
    }
  }
  function announce(text) {
    document.getElementById('announcer').textContent = text;
  }
  function statusText() {
    return saveWarning || notice || '进度自动保存在此浏览器';
  }

  function cardHTML(id, ctx, { selectable = false, compact = false } = {}) {
    const c = E.card(id);
    const red = c.suit === 1 || c.suit === 3 || c.rank === 16;
    const on = selected.includes(id);
    const classes = ['card', red ? 'red' : '', c.suit === 4 ? 'joker' : '', compact ? 'compact' : '', selectable ? 'selectable' : '', selectable && on ? 'selected' : ''].filter(Boolean).join(' ');
    const label = c.suit === 4 ? E.name(id) : E.SUIT_NAMES[c.suit] + rank(c.rank);
    const inner = `<span class="card-rank">${c.suit === 4 ? (c.rank === 15 ? '小王' : '大王') : rank(c.rank)}</span><span class="card-suit" aria-hidden="true">${c.suit === 4 ? '♛' : E.SUITS[c.suit]}</span>`;
    return selectable
      ? `<button type="button" class="${classes}" data-action="card" data-id="${id}" aria-pressed="${on}" aria-label="${label}">${inner}</button>`
      : `<span class="${classes}" role="img" aria-label="${label}">${inner}</span>`;
  }

  function handHTML(ids, ctx, options = {}) {
    if (!ids.length) return '<p class="muted">手牌已出完</p>';
    const groups = new Map();
    for (const id of E.sorted(ids, ctx)) {
      const s = E.effectiveSuit(id, ctx);
      if (!groups.has(s)) groups.set(s, []);
      groups.get(s).push(id);
    }
    return `<div class="hand-groups">${[...groups].map(([s, cards]) =>
      `<div><div class="suit-label">${s === 'T' ? '主牌' : E.SUIT_NAMES[Number(s)]} · ${cards.length}</div><div class="suit-cards">${cards.map((id) => cardHTML(id, ctx, options)).join('')}</div></div>`
    ).join('')}</div>`;
  }

  function topbar() {
    return `<header class="topbar"><div class="brand"><div class="brand-mark" aria-hidden="true">♠</div><div><h1>双升练习</h1><small>慢慢打，记得牢</small></div></div>
      <nav class="toolbar" aria-label="工具">
        <button data-action="view">${state.prefs.view === 'open' ? '看牌：四家' : '看牌：当前'} ⇄</button>
        <button data-action="rules">规则</button>
        <button data-action="stats">记录</button>
        <button data-action="wish">许愿</button>
        <button data-action="restart-all">重开整场</button>
      </nav></header>`;
  }

  function matchStrip() {
    const m = state.match;
    return `<div class="panel match-strip"><strong>南北 ${rank(m.levels[0])}</strong><span class="muted">|</span><strong>东西 ${rank(m.levels[1])}</strong>
      <span class="muted">${state.game ? '第 ' + state.game.number + ' 手' : '准备发牌'}</span>
      ${!state.game || state.game.phase === 'review' ? '<button class="small-button quiet" data-action="stage">调整级别</button>' : ''}</div>`;
  }

  function welcome() {
    return `${matchStrip()}<section class="panel intro"><span class="eyebrow">一人练习 · 四家轮流</span>
      <h2>把每一手，慢慢想清楚。</h2>
      <p class="muted">你来替四家出牌。想记牌就只看当前一家；想琢磨配合就展开四家。</p>
      <button class="primary" data-action="deal">发牌，开始练习 →</button>
      <p class="muted" style="margin-top:12px">本手庄家：${seat[state.match.dealer]} · 级牌 ${rank(state.match.levels[E.team(state.match.dealer)])}</p></section>
      <div class="steps">
        <section class="panel"><div class="step-number">1</div><h3>选主扣底</h3><p class="muted">庄家选主花色，扣回 8 张。</p></section>
        <section class="panel"><div class="step-number">2</div><h3>轮流出牌</h3><p class="muted">点选后出牌，每墩点收牌。</p></section>
        <section class="panel"><div class="step-number">3</div><h3>回想复盘</h3><p class="muted">三个小问题，再回看。</p></section>
      </div>`;
  }

  function roundInfo(g) {
    const attack = 1 - E.team(g.dealer);
    const trump = g.ctx.trump === null ? '待选' : E.SUIT_NAMES[g.ctx.trump];
    return `<div class="round-info"><span>${seat[g.dealer]}坐庄</span><span>级牌 <strong>${levelText(g.ctx)}</strong></span>
      <span>主花色 <strong>${trump}</strong></span>
      <span class="right">${teamName[attack]} <strong>${g.scores[attack]}</strong><span class="muted"> / 80</span></span></div>`;
  }

  function tableHTML(g, trick = g.trick) {
    const ended = trick.plays.length === 4;
    return `<section class="table"><div class="flex between"><strong>第 ${g.history.length + (ended || g.phase !== 'review' ? 1 : 0)} 墩</strong><small class="muted">南→西→北→东</small></div>
      <div class="seats">${seat.map((label, i) => {
        const p = trick.plays.find((x) => x.seat === i);
        const current = !ended && g.phase === 'play' && g.active === i;
        const won = ended && trick.winner === i;
        return `<div class="seat ${current ? 'current' : ''} ${won ? 'winner' : ''}"><div class="flex between"><strong>${label}</strong>
          <span class="badge ${won ? 'ochre' : ''}">${won ? '收走' : current ? '出牌' : p ? '已出' : '等待'}</span></div>
          ${p ? `<div class="played-cards">${E.sorted(p.cards, g.ctx).map((id) => cardHTML(id, g.ctx, { compact: true })).join('')}</div>`
            : `<p class="muted" style="margin-top:18px;text-align:center">${current ? '请在下面选牌' : '…'}</p>`}</div>`;
      }).join('')}</div></section>`;
  }

  function handPanel(g) {
    const choosing = g.phase === 'trump';
    const burying = g.phase === 'bury';
    const lead = g.trick.plays[0]?.cards;
    const title = choosing ? `${seat[g.dealer]}请选主` : burying ? `${seat[g.dealer]}扣底（8 张）` : `轮到${seat[g.active]}`;
    const tip = choosing ? '已收下底牌，选择主花色。' : burying ? '点选 8 张后扣下。'
      : lead ? `请跟 ${lead.length} 张。` : '领出本墩：单张 / 对子 / 拖拉机 / 甩牌。';
    return `<section class="panel hand-panel"><div class="flex between"><div><h2>${title}</h2><p class="muted">${tip}</p></div>
      <span class="badge">${teamName[E.team(g.active)]} · ${g.hands[g.active].length} 张</span></div>
      ${choosing ? `<div class="trump-options">${E.SUITS.map((s, i) =>
        `<button data-action="trump" data-suit="${i}" class="${i === 1 || i === 3 ? 'red' : ''}"><span style="font-size:28px">${s}</span><br>${E.SUIT_NAMES[i]}主</button>`).join('')}</div>` : ''}
      <div class="feedback" id="play-error">${escape(feedback)}</div>
      ${handHTML(g.hands[g.active], g.ctx, { selectable: !choosing })}
      ${!choosing ? `<div class="hand-actions"><span>已选 <strong>${selected.length}</strong>${burying ? ' / 8' : ''}</span>
        <button class="small-button" data-action="clear" ${selected.length ? '' : 'disabled'}>取消选择</button>
        ${!burying && g.trick.plays.length ? '<button class="small-button" data-action="undo">撤回</button>' : ''}
        <button class="primary" data-action="${burying ? 'bury' : 'play'}" ${burying ? (selected.length === 8 ? '' : 'disabled') : (selected.length ? '' : 'disabled')}">${burying ? '扣下' : '出牌'} →</button></div>` : ''}
    </section>`;
  }

  function otherHands(g) {
    if (state.prefs.view !== 'open') return '';
    return `<div class="section-gap" style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">${
      seat.map((label, i) => i === g.active && g.phase === 'play' ? '' :
        `<section class="panel"><h3>${label} <small class="muted">${g.hands[i].length}</small></h3>${handHTML(g.hands[i], g.ctx, { compact: true })}</section>`).join('')
    }</div>`;
  }

  function playing(g) {
    const end = g.phase === 'trickEnd';
    const last = end && g.hands.every((h) => !h.length);
    return `${matchStrip()}${roundInfo(g)}${tableHTML(g)}
      ${end ? `<section class="panel trick-result"><div><span class="eyebrow">本墩结束</span><h2>${seat[g.trick.winner]}收走 ${g.trick.points} 分</h2></div>
        <button class="primary" data-action="advance">${last ? '收牌，去回想' : '收牌，下一墩'} →</button></section>`
        : handPanel(g)}
      ${otherHands(g)}
      <div class="flex between section-gap"><small class="muted">${state.prefs.view === 'turn' ? '只显示当前一家' : '四家已展开'}</small>
        <button class="small-button quiet" data-action="restart-hand">重开本手</button></div>`;
  }

  function quizPage(g) {
    return `<section class="panel"><span class="eyebrow">第 ${g.number} 手 · 记忆</span><h2>先回想一下</h2>
      <p class="muted">三个小问题，不限时。</p></section>
      <div class="quiz-grid section-gap">${g.quiz.map((q, i) => `<section class="panel"><span class="badge">问题 ${i + 1}</span><h3 style="margin-top:8px">${q.prompt}</h3>
        <div class="quiz-options">${q.options.map((opt, j) =>
          `<button class="quiz-option" data-action="answer" data-q="${i}" data-v="${j}" aria-pressed="${g.answers[i] === j}">${opt}</button>`).join('')}</div></section>`).join('')}</div>
      <div class="flex section-gap" style="justify-content:flex-end">
        <button class="quiet" data-action="skip-quiz">跳过</button>
        <button class="primary" data-action="submit-quiz" ${g.answers.every((a) => a !== null) ? '' : 'disabled'}>提交复盘 →</button></div>`;
  }

  function reviewPage(g) {
    const m = state.match;
    const correct = g.skipped ? 0 : g.answers.reduce((n, a, i) => n + (a === g.quiz[i].answer ? 1 : 0), 0);
    return `${matchStrip()}<section class="panel"><span class="eyebrow">第 ${g.number} 手完成</span>
      <h2>${teamName[g.winnerTeam]}获胜</h2>
      <p>抓分方 ${g.scores[g.attacker]} 分。${teamName[g.winnerTeam]} ${rank(g.levelsBefore[g.winnerTeam])} → ${rank(g.levelsAfter[g.winnerTeam])}</p>
      <div class="result-grid section-gap">${g.scores.map((s, i) => `<div class="panel"><div>${teamName[i]}</div><strong style="font-size:28px">${s}</strong> 分</div>`).join('')}</div>
      <div class="flex section-gap"><button class="primary" data-action="${m.completed ? 'newmatch' : 'deal'}">${m.completed ? '新一场' : '下一手'} →</button>
        <button data-action="stage">调整下一手</button></div></section>
      <section class="panel section-gap"><h2>回想 ${g.skipped ? '已跳过' : correct + ' / 3'}</h2>
        ${g.quiz.map((q, i) => `<p style="margin-top:10px"><strong>${g.skipped || g.answers[i] !== q.answer ? '○' : '✓'} ${q.prompt}</strong><br><span class="muted">${q.explanation}</span></p>`).join('')}</section>
      <section class="panel section-gap"><div class="flex between"><h2>逐墩回放</h2>
        <div class="flex"><button class="small-button" data-action="replay-prev">←</button>
          <strong>${replayIndex + 1}/${g.history.length}</strong>
          <button class="small-button" data-action="replay-next">→</button></div></div>
        ${tableHTML(g, g.history[replayIndex])}</section>`;
  }

  function render() {
    const g = state.game;
    app.innerHTML = `<div class="shell">${topbar()}<main>${!g ? welcome() : g.phase === 'quiz' ? quizPage(g) : g.phase === 'review' ? reviewPage(g) : playing(g)}</main>
      <footer class="footer"><span>${escape(statusText())}</span><span>无需登录 · 离线可玩</span></footer></div>`;
  }

  function startHand(restart = false) {
    if (!restart) state.match.round += 1;
    const m = state.match;
    const level = m.mode === 'dual' ? [...new Set(m.levels)].sort((a, b) => b - a) : m.levels[E.team(m.dealer)];
    state.game = E.deal(E.shuffled(), m.dealer, level);
    const g = state.game;
    g.number = m.round;
    g.levelsBefore = [...m.levels];
    g.usedOpen = state.prefs.view === 'open';
    g.reveals = 0;
    selected = [];
    feedback = '';
    notice = '';
    save();
    render();
    announce(`${seat[g.dealer]}坐庄，先选主。`);
  }

  function recordRound(g) {
    const next = E.progression(g.levelsBefore, g.dealer, g.winnerTeam);
    Object.assign(state.match, next);
    g.levelsAfter = [...next.levels];
    state.stats.hands += 1;
    state.stats.wins[g.winnerTeam] += 1;
    const stamp = {
      id: Date.now(), date: new Date().toISOString(), winner: g.winnerTeam,
      scores: [...g.scores], level: g.ctx.level, mode: g.usedOpen ? 'open' : 'turn', quiz: null,
    };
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
    if (g.phase !== 'quiz') return;
    g.skipped = skip;
    if (!skip) {
      const correct = g.answers.reduce((n, a, i) => n + (a === g.quiz[i].answer ? 1 : 0), 0);
      const bucket = state.stats.quiz[g.usedOpen ? 'open' : 'turn'];
      bucket.correct += correct;
      bucket.total += g.quiz.length;
      const recent = state.stats.recent.find((s) => s.id === g.recordId);
      if (recent) recent.quiz = correct;
    }
    g.phase = 'review';
    save();
    render();
  }

  function showDialog(title, body, actions = '') {
    dialogReturn = document.activeElement;
    dialog.innerHTML = `<div class="dialog-header"><h2 id="dialog-title">${title}</h2>
      <button class="small-button" data-action="close-dialog">关闭</button></div>
      <div class="dialog-body">${body}</div>${actions ? `<div class="dialog-actions">${actions}</div>` : ''}`;
    dialog.showModal();
  }
  function closeDialog() {
    dialog.close();
    dialogReturn?.isConnected && dialogReturn.focus({ preventScroll: true });
  }

  function wishDialog() {
    const browser = navigator.userAgent.slice(0, 120);
    showDialog('许个愿', `
      <p class="muted">哪里不顺手，或希望怎样——写下来就好。</p>
      <div class="field"><label for="wish-kind">类型</label>
        <select id="wish-kind"><option>小改进</option><option>Bug（行为不对）</option><option>规则/文案疑问</option><option>其他</option></select></div>
      <div class="field"><label for="wish-msg">你的想法</label>
        <textarea id="wish-msg" maxlength="4000" placeholder="例如：希望能一次撤回两步…"></textarea></div>
      <input class="hp" id="wish-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <input type="hidden" id="wish-browser" value="${escape(browser)}">
      <p id="wish-status" class="muted" style="margin-top:10px"></p>`,
      `<button data-action="close-dialog">取消</button><button class="primary" data-action="submit-wish">送出许愿</button>`);
  }

  async function submitWish() {
    const status = document.getElementById('wish-status');
    const btn = dialog.querySelector('[data-action="submit-wish"]');
    const fields = {
      kind: document.getElementById('wish-kind')?.value,
      message: document.getElementById('wish-msg')?.value,
      browser: document.getElementById('wish-browser')?.value,
      hp: document.getElementById('wish-hp')?.value,
    };
    if (btn) btn.disabled = true;
    if (status) status.textContent = '正在送出…';
    try {
      const result = await W.submitWish(cfg(), fields);
      if (result.ok) {
        if (status) status.textContent = '已收到，我们会慢慢看。';
        setTimeout(closeDialog, 900);
      } else {
        if (status) status.textContent = result.error || '没送出去。';
        if (btn) btn.disabled = false;
      }
    } catch (_) {
      if (status) status.textContent = '刚才没送出去，请稍后再试。';
      if (btn) btn.disabled = false;
    }
  }

  function handle(action, el) {
    const g = state.game;
    if (action === 'close-dialog') return closeDialog();
    if (action === 'wish') return wishDialog();
    if (action === 'submit-wish') return submitWish();
    if (action === 'rules') {
      return showDialog('玩法摘要', `<ul><li>两副牌，四家各 25 张，庄家扣底 8 张并选主。</li>
        <li>南北一队，东西一队。5/10/K 计分，抓分方满 80 获胜升级。</li>
        <li>支持单张、对子、拖拉机与同门甩牌；甩败罚分并打出最小牌型。</li>
        <li>本页为练习版：你替四家操作，可撤回、可看牌切换。</li></ul>`);
    }
    if (action === 'stats') {
      const s = state.stats;
      return showDialog('练习记录', `<p>已完成 <strong>${s.hands}</strong> 手</p>
        <p>南北胜 ${s.wins[0]} · 东西胜 ${s.wins[1]}</p>
        <p class="muted">回想：轮流 ${s.quiz.turn.correct}/${s.quiz.turn.total}，全牌 ${s.quiz.open.correct}/${s.quiz.open.total}</p>`);
    }
    if (action === 'stage' || action === 'newmatch') {
      const fresh = action === 'newmatch';
      const levels = fresh ? [2, 2] : state.match.levels;
      showDialog(fresh ? '开始新一场' : '调整下一手', `
        <div class="field"><label>南北级别</label><select id="lv0">${E.RANKS.map((r) => `<option value="${r}" ${r === levels[0] ? 'selected' : ''}>${rank(r)}</option>`).join('')}</select></div>
        <div class="field"><label>东西级别</label><select id="lv1">${E.RANKS.map((r) => `<option value="${r}" ${r === levels[1] ? 'selected' : ''}>${rank(r)}</option>`).join('')}</select></div>
        <div class="field"><label>庄家</label><select id="dealer">${seat.map((n, i) => `<option value="${i}" ${i === (fresh ? 0 : state.match.dealer) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`,
        `<button data-action="close-dialog">取消</button><button class="primary" data-action="apply-stage" data-fresh="${fresh}">保存</button>`);
      return;
    }
    if (action === 'apply-stage') {
      state.match.levels = [Number(document.getElementById('lv0').value), Number(document.getElementById('lv1').value)];
      state.match.dealer = Number(document.getElementById('dealer').value);
      state.match.completed = false;
      const fresh = el.dataset.fresh === 'true';
      closeDialog();
      if (fresh) { state.match.round = 0; return startHand(); }
      save(); render(); return;
    }
    if (action === 'restart-all') {
      const stats = state.stats; const prefs = state.prefs;
      state = initial(); state.stats = stats; state.prefs = prefs;
      selected = []; feedback = ''; notice = '';
      save(); render(); return;
    }
    if (action === 'view') {
      state.prefs.view = state.prefs.view === 'turn' ? 'open' : 'turn';
      if (g && ['trump', 'bury', 'play', 'trickEnd'].includes(g.phase) && state.prefs.view === 'open') {
        g.usedOpen = true; g.reveals += 1;
      }
      save(); render(); return;
    }
    if (action === 'deal') return startHand();
    if (action === 'restart-hand') return startHand(true);
    if (action === 'trump') { E.chooseTrump(g, Number(el.dataset.suit)); selected = []; feedback = ''; }
    else if (action === 'card') {
      const id = Number(el.dataset.id);
      feedback = '';
      if (selected.includes(id)) selected = selected.filter((x) => x !== id);
      else if (g.phase === 'bury' && selected.length === 8) feedback = '已经选了 8 张。';
      else selected.push(id);
      render(); return;
    } else if (action === 'clear') { selected = []; feedback = ''; }
    else if (action === 'bury') { E.bury(g, selected); selected = []; feedback = ''; }
    else if (action === 'play') {
      try { E.play(g, selected); selected = []; feedback = ''; }
      catch (err) { feedback = err.message || '出牌未完成'; render(); return; }
    } else if (action === 'undo') { E.undo(g); selected = []; feedback = ''; }
    else if (action === 'advance') { E.advance(g); if (g.phase === 'finished') recordRound(g); }
    else if (action === 'answer') { g.answers[Number(el.dataset.q)] = Number(el.dataset.v); save(); render(); return; }
    else if (action === 'submit-quiz') return submitQuiz(false);
    else if (action === 'skip-quiz') return submitQuiz(true);
    else if (action === 'replay-prev' || action === 'replay-next') {
      replayIndex = Math.max(0, Math.min(g.history.length - 1, replayIndex + (action === 'replay-next' ? 1 : -1)));
      render(); return;
    } else return;
    save(); render();
  }

  document.addEventListener('click', (event) => {
    const el = event.target.closest('button[data-action]');
    if (!el || el.disabled) return;
    try { handle(el.dataset.action, el); }
    catch (err) { feedback = err.message || '这一步没完成'; render(); }
  });

  load();
  render();
})();
