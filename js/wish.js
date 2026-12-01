/* 许愿提交：只打中转 URL，页面不带 Automation/GitHub token。 */
(function (global) {
  'use strict';

  /* 阿里云 FC 需等 Automations Webhook 返回，常见十余秒；给足余量 */
  const WISH_FETCH_TIMEOUT_MS = 60000;

  const MSG = {
    short: '再多写几个字，我们才看得懂。',
    long: '太长了，精简一下再许愿吧。',
    notReady: '许愿通道还在准备中。',
    network: '当前网络好像不通，请检查一下再试。',
    timeout: '发送等太久了，请稍后再试。',
    busy: '许愿这边暂时有点忙，请过几分钟再来。',
    tooOften: '发送有点频繁，请稍等一会儿再试。',
    refresh: '没能正常送出，请刷新页面后再试。',
    generic: '刚才没送出去，请稍后再试。',
  };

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
    if (text.length < 4) return MSG.short;
    if (text.length > 4000) return MSG.long;
    return '';
  }

  function wishErrorFromBody(data) {
    const code = data && data.error;
    if (code === 'short') return MSG.short;
    if (code === 'bad_json') return MSG.refresh;
    if (code === 'upstream' || code === 'misconfigured') return MSG.busy;
    return MSG.generic;
  }

  function wishErrorFromStatus(status) {
    if (status === 408 || status === 504) return MSG.timeout;
    if (status === 429) return MSG.tooOften;
    if (status === 502 || status === 503 || status >= 500) return MSG.busy;
    if (status === 400) return MSG.refresh;
    return MSG.generic;
  }

  function submitErrorFromCause(err, timedOut) {
    if (timedOut || (err && err.name === 'AbortError')) return MSG.timeout;
    if (err && err.name === 'TypeError') return MSG.network;
    return MSG.generic;
  }

  async function submitWish(config, fields, fetchImpl) {
    const doFetch = fetchImpl || fetch;
    const err = validateWish(fields.message);
    if (err) return { ok: false, error: err };
    if (fields.hp) return { ok: true };
    const url = config && config.feedbackUrl;
    if (!url) return { ok: false, error: MSG.notReady };

    const payload = buildWishPayload(fields);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    let timer = null;
    if (controller) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, WISH_FETCH_TIMEOUT_MS);
    }

    let res;
    try {
      const init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      };
      if (controller) init.signal = controller.signal;
      res = await doFetch(url, init);
    } catch (e) {
      if (timer) clearTimeout(timer);
      return { ok: false, error: submitErrorFromCause(e, timedOut) };
    }
    if (timer) clearTimeout(timer);

    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      /* 无 JSON 时只按状态判断 */
    }

    if (!res.ok) {
      if (data && data.error) return { ok: false, error: wishErrorFromBody(data) };
      return { ok: false, error: wishErrorFromStatus(res.status) };
    }
    if (data && data.ok === false) {
      return { ok: false, error: data.error ? wishErrorFromBody(data) : MSG.generic };
    }
    return { ok: true };
  }

  global.Wish = {
    buildWishPayload,
    validateWish,
    submitWish,
    submitErrorFromCause,
    wishErrorFromStatus,
    wishErrorFromBody,
    WISH_FETCH_TIMEOUT_MS,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);