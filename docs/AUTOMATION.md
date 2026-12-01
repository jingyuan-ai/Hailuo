# 自动化迭代流程

## 已确认的问题与对策

1. 浏览器 **不能** 直打 Automations Webhook（无 `Access-Control-Allow-Origin`）→ 必须经中转。
2. 中转须 **立刻 ACK**，后台再打 Automations；同步等待易在手机上超时。
3. **`*.workers.dev` 在中国大陆不可用** → 大陆用户请用阿里云函数计算中转（见 `wish-relay/aliyun-fc/`），不要用默认 Cloudflare 域名。

## 链路

```text
玩家「许愿」
  → POST 国内可访问的中转（阿里云 FC）
  → Cursor Automations Webhook
  → Cloud Agent：建 Issue → 判定 →（可）开 PR
  → 人合并 main → Pages
```

## 密钥放哪

| 位置 | 内容 |
|------|------|
| Git / 页面 JS | 仅中转 URL |
| 阿里云 FC 环境变量 | Webhook URL + token |
| GitHub Actions Secret | `WISH_RELAY_URL`（指向 FC 公网地址） |

## 验证

- 每次 PR：`npm test`
- 发布 Pages：先 `npm test`，再注入 `WISH_RELAY_URL`
- 大陆手机：直接打开 FC URL，应很快返回 JSON（GET 为 `method` 错误亦算通）
