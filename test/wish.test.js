import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
eval(readFileSync(join(root, 'js/wish.js'), 'utf8'));
const W = globalThis.Wish;

const FORBIDDEN = /workers\.dev|cloudflare|webhook|github|automation|bearer|token|502|503|504|http/i;

function assertPlayerSafe(msg) {
  assert.ok(msg && msg.length > 0);
  assert.doesNotMatch(msg, FORBIDDEN);
}

const fields = { kind: '其他', message: '这是一条正常长度的许愿', browser: '' };
const cfg = { feedbackUrl: 'https://example.test/wish' };

test('validateWish rejects short text', () => {
  assert.match(W.validateWish('啊'), /多写/);
  assert.equal(W.validateWish('希望能撤销两步'), '');
});

test('buildWishPayload shapes fields', () => {
  const p = W.buildWishPayload({
    kind: '小改进',
    message: '  希望增加提示  ',
    browser: 'Chrome',
    hp: '',
  });
  assert.equal(p.message, '希望增加提示');
  assert.equal(p.context, '希望增加提示');
  assert.equal(p.kind, '小改进');
  assert.equal(p.browser, 'Chrome');
  assert.equal(p.hp, '');
});

test('submitWish honeypot short-circuits', async () => {
  let called = false;
  const r = await W.submitWish(
    cfg,
    { ...fields, hp: 'bot' },
    async () => { called = true; return { ok: true, json: async () => ({ ok: true }) }; },
  );
  assert.equal(r.ok, true);
  assert.equal(called, false);
});

test('submitWish posts json to relay', async () => {
  let saw;
  const r = await W.submitWish(
    cfg,
    { kind: 'Bug', message: '出牌按钮没反应啊', browser: 'Safari' },
    async (url, init) => {
      saw = { url, init };
      return { ok: true, json: async () => ({ ok: true }) };
    },
  );
  assert.equal(r.ok, true);
  assert.equal(saw.url, 'https://example.test/wish');
  assert.equal(saw.init.method, 'POST');
  const body = JSON.parse(saw.init.body);
  assert.equal(body.kind, 'Bug');
  assert.match(body.message, /出牌按钮/);
  assert.equal(saw.init.headers['Content-Type'], 'application/json');
  assert.equal(saw.init.headers.Authorization, undefined);
});

test('submitWish without url explains calmly', async () => {
  const r = await W.submitWish({}, { message: '希望能多一点提示文字' });
  assert.equal(r.ok, false);
  assert.match(r.error, /准备中/);
  assertPlayerSafe(r.error);
});

test('submitWish network failure', async () => {
  const r = await W.submitWish(cfg, fields, async () => {
    throw new TypeError('Failed to fetch');
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /网络/);
  assertPlayerSafe(r.error);
});

test('submitWish treats aborted fetch as timeout', async () => {
  const err = new Error('The operation was aborted');
  err.name = 'AbortError';
  const r = await W.submitWish(cfg, fields, async () => { throw err; });
  assert.equal(r.ok, false);
  assert.match(r.error, /太久/);
  assertPlayerSafe(r.error);
});

test('submitWish upstream busy (502)', async () => {
  const r = await W.submitWish(cfg, fields, async () => ({
    ok: false,
    status: 502,
    json: async () => ({ ok: false, error: 'upstream' }),
  }));
  assert.equal(r.ok, false);
  assert.match(r.error, /忙/);
  assertPlayerSafe(r.error);
});

test('submitWish service misconfigured (500)', async () => {
  const r = await W.submitWish(cfg, fields, async () => ({
    ok: false,
    status: 500,
    json: async () => ({ ok: false, error: 'misconfigured' }),
  }));
  assert.equal(r.ok, false);
  assert.match(r.error, /忙/);
  assertPlayerSafe(r.error);
});

test('submitWish rate limit (429)', async () => {
  const r = await W.submitWish(cfg, fields, async () => ({
    ok: false,
    status: 429,
    json: async () => ({ ok: false }),
  }));
  assert.equal(r.ok, false);
  assert.match(r.error, /频繁/);
  assertPlayerSafe(r.error);
});

test('submitWish gateway timeout status', async () => {
  const r = await W.submitWish(cfg, fields, async () => ({
    ok: false,
    status: 504,
    json: async () => null,
  }));
  assert.equal(r.ok, false);
  assert.match(r.error, /太久/);
  assertPlayerSafe(r.error);
});

test('wishErrorFromBody maps short without leaking codes', () => {
  const msg = W.wishErrorFromBody({ ok: false, error: 'short' });
  assert.match(msg, /多写/);
  assertPlayerSafe(msg);
});

test('submitErrorFromCause distinguishes timeout and network', () => {
  const net = new TypeError('x');
  const abort = new Error('x');
  abort.name = 'AbortError';
  assert.match(W.submitErrorFromCause(net, false), /网络/);
  assert.match(W.submitErrorFromCause(abort, true), /太久/);
  assertPlayerSafe(W.submitErrorFromCause(net, false));
  assertPlayerSafe(W.submitErrorFromCause(abort, true));
});