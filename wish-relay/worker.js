/**
 * 许愿中转：浏览器 → 本 Worker（CORS）→ Cursor Automations Webhook。
 *
 * 校验通过后立刻返回 {ok:true}，上游转发放到 waitUntil 后台执行。
 * 避免 Automations 启动过慢时，手机浏览器 30s 超时误报「发送等太久了」。
 *
 * 环境变量（仅 Worker 侧）：
 *   AUTOMATION_WEBHOOK_URL
 *   AUTOMATION_WEBHOOK_TOKEN  （裸 token，不要 Bearer 前缀）
 *   ALLOW_ORIGIN  （可选，默认 *；正式可设 https://jingyuan-ai.github.io）
 */
function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

async function forwardWish(env, payload) {
  const upstream = await fetch(env.AUTOMATION_WEBHOOK_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.AUTOMATION_WEBHOOK_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!upstream.ok) {
    const text = await upstream.text().catch(() => '');
    console.error('wish upstream failed', upstream.status, text.slice(0, 200));
  }
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(env);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return Response.json({ ok: false, error: 'method' }, { status: 405, headers: cors });
    }

    const url = env.AUTOMATION_WEBHOOK_URL;
    const token = env.AUTOMATION_WEBHOOK_TOKEN;
    if (!url || !token) {
      return Response.json({ ok: false, error: 'misconfigured' }, { status: 500, headers: cors });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ ok: false, error: 'bad_json' }, { status: 400, headers: cors });
    }

    if (body.hp) return Response.json({ ok: true }, { headers: cors });

    const message = String(body.message || '').trim().slice(0, 4000);
    if (message.length < 4) {
      return Response.json({ ok: false, error: 'short' }, { status: 400, headers: cors });
    }

    const kind = String(body.kind || '其他').slice(0, 40);
    const browser = String(body.browser || '').slice(0, 200);
    const context = String(body.context || message).slice(0, 4000);
    const payload = { context, kind, message, browser };

    // 先回客户端，再后台转发（Automations 常需数秒到十余秒）
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(forwardWish(env, payload));
    } else {
      // 非 CF 运行时兜底：仍同步等待
      await forwardWish(env, payload);
    }

    return Response.json({ ok: true }, { headers: cors });
  },
};
