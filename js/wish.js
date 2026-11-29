/* 许愿提交辅助。页面主路径也可内联；此模块供测试与可选复用。 */
(function (global) {
  'use strict';

  function buildWishPayload({ kind, message, browser, hp }) {
    const text = String(message || '').trim();
    return {
      context: text,
      kind: String(kind || '其他').slice(0, 40),
      message: text.slice(0, 4000),
      browser: String(browser || '').slice(0, 200),
      hp: hp ? String(hp) : '',
    };
  }

  function validateWish(message) {
    const text = String(message || '').trim();
    if (text.length < 4) return '再多写几个字，我们才看得懂。';
    if (text.length > 4000) return '太长了，精简一下再许愿吧。';
    return '';
  }

  async function submitWish(config, fields, fetchImpl) {
    const doFetch = fetchImpl || fetch;
    const err = validateWish(fields.message);
    if (err) return { ok: false, error: err };
    if (fields.hp) return { ok: true };
    const url = config && config.feedbackUrl;
    const token = config && config.feedbackToken;
    if (!url) return { ok: false, error: '许愿通道还在准备中。' };

    const payload = buildWishPayload(fields);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await doFetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { ok: false, error: '刚才没送出去，请稍后再试。' };
    let data = null;
    try { data = await res.json(); } catch (_) { /* ignore */ }
    if (data && data.ok === false) return { ok: false, error: '刚才没送出去，请稍后再试。' };
    return { ok: true };
  }

  global.Wish = { buildWishPayload, validateWish, submitWish };
})(typeof globalThis !== 'undefined' ? globalThis : window);
