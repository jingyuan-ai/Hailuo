# 许愿中转（维护者）

浏览器不能直打 Automations Webhook（无 `Access-Control-Allow-Origin`）。  
本 Worker 负责：**CORS + 转发 + 藏 token**。

## 部署（Cloudflare Workers 免费档）

1. 创建 Worker，粘贴 `worker.js`。
2. 变量：
   - `AUTOMATION_WEBHOOK_URL` = Automations Webhook URL
   - `AUTOMATION_WEBHOOK_TOKEN` = Webhook token（不要 `Bearer `）
   - `ALLOW_ORIGIN` = 站点源（如 `https://jingyuan-ai.github.io`）
3. 把 Worker URL 配进仓库 Secrets：`WISH_RELAY_URL`（发布时写入 `js/config.js` 的 `feedbackUrl`）。

页面**不再**需要 `feedbackToken`。
