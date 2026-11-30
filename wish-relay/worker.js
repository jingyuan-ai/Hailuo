/**
 * 许愿中转：浏览器 → 本 Worker（CORS）→ Cursor Automations Webhook。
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

export default {
  async fetch(request, env) {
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

    const upstream = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ context, kind, message, browser }),
    });

    if (!upstream.ok) {
      return Response.json({ ok: false, error: 'upstream' }, { status: 502, headers: cors });
    }

    return Response.json({ ok: true }, { headers: cors });
  },
};
