/**
 * 阿里云函数计算 FC（HTTP 触发器）许愿中转 — CommonJS 版。
 * 若控制台用 index.js，粘贴本文件内容（仓库扩展名为 .cjs）。
 * 处理程序：index.handler
 *
 * 环境变量：
 *   AUTOMATION_WEBHOOK_URL
 *   AUTOMATION_WEBHOOK_TOKEN   （裸 token，不要 Bearer）
 *   ALLOW_ORIGIN              （可选，默认 *；可设 https://jingyuan-ai.github.io）
 *
 * 必须 await 转发后再返回：阿里云在 handler 结束后会冻结实例，
 * 「先返回再后台 fetch」常被掐掉，会出现前端成功但 Automations 无记录。
 */

'use strict';

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

function parseEvent(event) {
  if (Buffer.isBuffer(event)) {
    try {
      return JSON.parse(event.toString('utf8'));
    } catch {
      return {};
    }
  }
  if (typeof event === 'string') {
    try {
      return JSON.parse(event);
    } catch {
      return {};
    }
  }
  return event || {};
}

function readBody(evt) {
  let raw = evt.body;
  if (raw == null) return {};
  if (evt.isBase64Encoded && typeof raw === 'string') {
    raw = Buffer.from(raw, 'base64').toString('utf8');
  }
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw || '{}'));
  } catch {
    return null;
  }
}

function methodOf(evt) {
  return (
    evt.requestContext?.http?.method ||
    evt.httpMethod ||
    evt.method ||
    'GET'
  ).toUpperCase();
}

async function forwardWish(env, payload) {
  const res = await fetch(env.AUTOMATION_WEBHOOK_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.AUTOMATION_WEBHOOK_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error('wish upstream failed', res.status, text.slice(0, 200));
    const err = new Error('upstream');
    err.status = res.status;
    throw err;
  }
}

function json(statusCode, data, env) {
  return {
    statusCode,
    headers: corsHeaders(env),
    body: JSON.stringify(data),
  };
}

exports.handler = async (event, context) => {
  const env = process.env;
  const evt = parseEvent(event);
  const method = methodOf(evt);

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: corsHeaders(env),
      body: '',
    };
  }

  if (method !== 'POST') {
    return json(405, { ok: false, error: 'method' }, env);
  }

  if (!env.AUTOMATION_WEBHOOK_URL || !env.AUTOMATION_WEBHOOK_TOKEN) {
    return json(500, { ok: false, error: 'misconfigured' }, env);
  }

  const body = readBody(evt);
  if (body == null) {
    return json(400, { ok: false, error: 'bad_json' }, env);
  }

  if (body.hp) {
    return json(200, { ok: true }, env);
  }

  const message = String(body.message || '').trim().slice(0, 4000);
  if (message.length < 4) {
    return json(400, { ok: false, error: 'short' }, env);
  }

  const payload = {
    context: String(body.context || message).slice(0, 4000),
    kind: String(body.kind || '其他').slice(0, 40),
    message,
    browser: String(body.browser || '').slice(0, 200),
  };

  try {
    await forwardWish(env, payload);
  } catch (err) {
    console.error('wish forward error', err && err.message);
    return json(502, { ok: false, error: 'upstream' }, env);
  }

  return json(200, { ok: true }, env);
};
