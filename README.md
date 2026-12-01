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
7. **面向大陆用户**：中转不要用 `*.workers.dev`（会被墙）；用阿里云 FC 等国内可访问地址。

## 本地

```bash
npm test
python3 -m http.server 8080 --bind 127.0.0.1
```

## 文档

- 闭环：[`docs/AUTOMATION.md`](docs/AUTOMATION.md)
- Automation 提示词：[`docs/AUTOMATION_PROMPT.md`](docs/AUTOMATION_PROMPT.md)
- Agent 约定：[`AGENTS.md`](AGENTS.md)
- 许愿中转（**大陆请看阿里云**）：[`wish-relay/README.md`](wish-relay/README.md)
  - [`wish-relay/aliyun-fc/README.md`](wish-relay/aliyun-fc/README.md)

## 维护者：切换到阿里云中转

1. 按 `wish-relay/aliyun-fc/README.md` 创建函数并配置环境变量。
2. 仓库 Secret `WISH_RELAY_URL` 改为 FC 公网 URL。
3. Actions → Deploy Pages → Run workflow。
4. 用大陆手机（关 VPN）再试「许愿」。
