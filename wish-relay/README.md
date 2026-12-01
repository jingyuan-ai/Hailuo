# 许愿中转（维护者）

浏览器不能直打 Automations Webhook（无 `Access-Control-Allow-Origin`）。  
本 Worker 负责：**CORS + 转发 + 藏 token**。

校验通过后**立即**返回 `{ok:true}`，用 `waitUntil` 在后台打 Automations。  
这样手机网络下不会因为 Automations 启动慢而触发页面「发送等太久了」。

## 部署（Cloudflare Workers 免费档）

1. 创建 Worker，粘贴 `worker.js`（或更新已有 Worker 后 **Save and Deploy**）。
2. 变量：
   - `AUTOMATION_WEBHOOK_URL` = Automations Webhook URL
   - `AUTOMATION_WEBHOOK_TOKEN` = Webhook token（不要 `Bearer `）
   - `ALLOW_ORIGIN` = 站点源（如 `https://jingyuan-ai.github.io`）
3. 把 Worker URL 配进仓库 Secrets：`WISH_RELAY_URL`（发布时写入 `js/config.js` 的 `feedbackUrl`）。

页面**不再**需要 `feedbackToken`。

## 改完 Worker 后

必须在 Cloudflare 重新部署本文件；只合并 GitHub **不会**自动更新已上线的 Worker。
