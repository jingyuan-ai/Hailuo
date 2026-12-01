import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { handler } = require(join(root, 'wish-relay/aliyun-fc/index.cjs'));
const { handler: handlerMjs } = await import(join(root, 'wish-relay/aliyun-fc/index.mjs'));

function httpEvent(method, bodyObj) {
  return {
    requestContext: { http: { method } },
    body: bodyObj == null ? undefined : JSON.stringify(bodyObj),
    isBase64Encoded: false,
  };
}

test('aliyun-fc OPTIONS returns 204 with CORS', async () => {
  const res = await handler(httpEvent('OPTIONS'), {});
  assert.equal(res.statusCode, 204);
  assert.equal(res.headers['Access-Control-Allow-Origin'], '*');
});

test('aliyun-fc GET rejected', async () => {
  const res = await handler(httpEvent('GET'), {});
  assert.equal(res.statusCode, 405);
  assert.equal(JSON.parse(res.body).error, 'method');
});

test('aliyun-fc short message', async () => {
  process.env.AUTOMATION_WEBHOOK_URL = 'https://example.test/hook';
  process.env.AUTOMATION_WEBHOOK_TOKEN = 'crsr_test';
  const res = await handler(httpEvent('POST', { message: '短' }), {
    callbackWaitsForEmptyEventLoop: true,
  });
  assert.equal(res.statusCode, 400);
  assert.equal(JSON.parse(res.body).error, 'short');
});

test('aliyun-fc accepts and returns quickly without waiting upstream', async () => {
  let upstreamStarted = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    upstreamStarted = true;
    await new Promise((r) => setTimeout(r, 500));
    return { ok: true, text: async () => '' };
  };
  process.env.AUTOMATION_WEBHOOK_URL = 'https://example.test/hook';
  process.env.AUTOMATION_WEBHOOK_TOKEN = 'crsr_test';

  const t0 = Date.now();
  const res = await handler(
    httpEvent('POST', { kind: '其他', message: '国内函数快速确认测试文案', browser: 'test' }),
    { callbackWaitsForEmptyEventLoop: true },
  );
  const dt = Date.now() - t0;
  globalThis.fetch = originalFetch;

  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).ok, true);
  assert.ok(dt < 200, `should return fast, took ${dt}ms`);
  // 转发已触发（不等待完成）
  assert.equal(upstreamStarted, true);
});

test('aliyun-fc index.mjs exports the same handler behavior', async () => {
  process.env.AUTOMATION_WEBHOOK_URL = 'https://example.test/hook';
  process.env.AUTOMATION_WEBHOOK_TOKEN = 'crsr_test';
  const res = await handlerMjs(httpEvent('POST', { message: '短' }), {});
  assert.equal(res.statusCode, 400);
  assert.equal(JSON.parse(res.body).error, 'short');
});
