# 自动化迭代流程

## 已确认的问题与对策

浏览器 **不能** 直打 `api2.cursor.sh` Automations Webhook：响应没有 `Access-Control-Allow-Origin`，预检失败。  
因此必须经 `wish-relay`：补 CORS，并在服务端持有 Webhook token（页面不再带 Bearer）。

`wish-relay` 校验通过后应立刻 ACK，用 `waitUntil` 后台转发。若同步等待 Automations，手机上易超过页面 30s 超时（提示「发送等太久了」）。

## 链路

```text
玩家「许愿」
  → POST wish-relay（公开 URL，无 GitHub 痕迹）
  → Cursor Automations Webhook
  → Cloud Agent：建 feedback Issue → 判定 →（可）开 PR
  → 人合并 main → CI/Pages（先 npm test）
```

## 密钥放哪

| 位置 | 内容 |
|------|------|
| Git / 页面 JS | 仅中转 URL |
| Cloudflare Worker 环境 | Webhook URL + token |
| GitHub Actions Secret | `WISH_RELAY_URL` |

## 验证

- 每次 PR：`.github/workflows/ci.yml` → `npm test`
- 发布 Pages：先 `npm test`，再注入 `WISH_RELAY_URL` 并部署
