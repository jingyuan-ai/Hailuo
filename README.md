# 双升练习 · Hailuo

一人操作四家的双升练习。验证闭环：

**许愿 → 中转 → Cursor Automations → Agent → PR → Pages**

## 约束

1. 开源可公开；无公司隐私数据。
2. 练 Agent 全流程；保持小而可验证。
3. 静态站点 + 一个许愿中转（藏 Webhook token、补 CORS）。
4. 产品只说「许愿」；不暴露仓库 / GitHub。
5. MR / `main` 必须通过 `npm test`；发布前再跑一遍测试。
6. 密钥不进 Git。

## 本地

```bash
npm test
python3 -m http.server 8080 --bind 127.0.0.1
```

## 文档

- 闭环：[`docs/AUTOMATION.md`](docs/AUTOMATION.md)
- Automation 提示词：[`docs/AUTOMATION_PROMPT.md`](docs/AUTOMATION_PROMPT.md)
- Agent 约定：[`AGENTS.md`](AGENTS.md)
- 许愿中转：[`wish-relay/README.md`](wish-relay/README.md)

## 你明天需要做的（阻塞发布许愿）

1. 在 Automations **轮换** Webhook token（曾出现在聊天里）。
2. 按 `wish-relay/README.md` 部署中转，填入新 Webhook。
3. 仓库 Secrets 设 `WISH_RELAY_URL`。
4. Pages Source 选 GitHub Actions；把 Automation 提示词设成 `docs/AUTOMATION_PROMPT.md`。
