# Agent 约定（必须遵守）

1. 先读 `README.md`、`docs/AUTOMATION.md`、`docs/AUTOMATION_PROMPT.md`。
2. **改动前**在本地跑 `npm test`；**提交前**再跑一遍。失败不准开 PR。
3. 只改公开内容；禁止提交 token、`.env`、`config.local.js`。
4. 优先小改 `js/`、`css/`、`index.html`、`test/`；禁止无必要加框架/打包器。
5. 玩家可见文案禁用：GitHub、仓库、Issue、PR、Webhook、Automation、Cursor。入口叫「许愿」。
6. 处理许愿/Issue：
   - 接受：最小修复 + PR 写 `Fixes #n`
   - 拒绝：评论理由并关闭
   - 吃不准：只建/更新 Issue，标需要人工确认
7. 不删不改测试来“凑绿”；应修产品或补测。
8. 保持仓库瘦：少文件、少抽象、文档短。
