import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
eval(readFileSync(join(root, 'js/wish.js'), 'utf8'));
const W = globalThis.Wish;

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
    { feedbackUrl: 'https://example.test/wish' },
    { kind: '其他', message: '这是一条正常长度的许愿', hp: 'bot' },
    async () => { called = true; return { ok: true, json: async () => ({ ok: true }) }; },
  );
  assert.equal(r.ok, true);
  assert.equal(called, false);
});

test('submitWish posts json to relay', async () => {
  let saw;
  const r = await W.submitWish(
    { feedbackUrl: 'https://example.test/wish' },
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
});
