# 阿里云函数计算（国内可访问，无需域名）

`*.workers.dev` 在中国大陆不可用。用阿里云 FC 的默认 HTTPS 地址做许愿中转。

> 重要：函数里必须 **await 转发 Automations 成功后再返回**。  
> 若「先返回成功、后台再 fetch」，阿里云会冻结实例，转发常被掐掉 → 前端显示成功，但 Automations / Issue 没有。

## 一次性配置

### 1. 开通

1. 登录 [阿里云](https://www.aliyun.com/)，完成实名。
2. 打开 [函数计算 FC](https://fcnext.console.aliyun.com/) → 选地域（建议 **华东1 杭州**）。

### 2. 创建函数

1. **创建函数** → 选 **事件函数** 或控制台里的 **HTTP 函数**（有 HTTP 触发器即可）。
2. 运行环境：**Node.js 18** 或更高。
3. 处理程序：`index.handler`。
4. 若控制台默认是 **`index.mjs`**：用本目录 [`index.mjs`](index.mjs) **全文覆盖**后点部署（每次改代码都要重新覆盖并部署）。  
   若你更想用 CommonJS：把 [`index.cjs`](index.cjs) 内容存成云上的 `index.js`（不要把 CJS 直接贴进 `.mjs`）。  
5. 函数超时建议 ≥ **60 秒**（Automations Webhook 有时要十多秒才返回）。
6. **创建 HTTP 触发器**：
   - 认证方式：**匿名**（浏览器才能直接 POST）
   - 请求方法：勾选 **POST**、**OPTIONS**（CORS 预检）
7. 部署/保存后，复制触发器给出的公网地址，形如：

```text
https://xxxx.cn-hangzhou.fcapp.run/
```

或带路径的 URL。手机浏览器打开它，应很快看到  
`{"ok":false,"error":"method"}`（说明国内能通；GET 被拒绝是正常的）。

### 3. 环境变量

在函数配置 → 环境变量中增加：

| 名 | 值 |
|----|----|
| `AUTOMATION_WEBHOOK_URL` | Cursor Automations 的 Webhook URL |
| `AUTOMATION_WEBHOOK_TOKEN` | Webhook token（只要 `crsr_…`，不要 `Bearer `） |
| `ALLOW_ORIGIN` | 可选，`https://jingyuan-ai.github.io` 或先用 `*` |

保存并再次部署。

### 4. 接到本仓库站点

1. GitHub 仓库 → Settings → Secrets and variables → Actions  
2. 新建或更新 Secret：**`WISH_RELAY_URL`** = 上一步的 FC 公网 URL（建议末尾带 `/`）  
3. 仓库 → Actions → **Deploy Pages** → **Run workflow**（让站点注入新地址）

### 5. 自测

电脑或手机（大陆网络、关 VPN）：

```bash
curl -s -X POST 'https://你的fc地址/' \
  -H 'Content-Type: application/json' \
  -d '{"kind":"其他","message":"阿里云中转冒烟请忽略","browser":"curl"}'
```

应很快返回 `{"ok":true}`，随后 Cursor Automation 会启动。

再打开 https://jingyuan-ai.github.io/Hailuo/ 用手机「许愿」验证。

## 费用

个人用量通常落在函数计算免费额度内；留意阿里云账单即可。

## 与 Cloudflare Worker 的关系

`../worker.js` 仅适合海外/`workers.dev` 可访问的网络。  
**面向大陆用户请用本目录阿里云方案。**
