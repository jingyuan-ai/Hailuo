# 许愿中转（维护者）

浏览器不能直打 Automations Webhook（无 CORS）。  
中转负责：**CORS + 藏 token + 快速确认 + 后台转发**。

## 选哪一个

| 方案 | 适用 | 要域名吗 |
|------|------|----------|
| **[aliyun-fc/](aliyun-fc/)**（推荐） | 中国大陆手机/宽带 | **不需要** |
| [worker.js](worker.js)（Cloudflare） | 海外或已能访问 CF 的网络 | `workers.dev` 被墙；绑自定义域才可能国内可用 |

大陆用户打不开 `*.workers.dev`，会出现「发送等太久了」。请改用阿里云 FC。

## 接到站点

无论哪种中转，最后都把公网 URL 写入 GitHub Actions Secret：

- 名：`WISH_RELAY_URL`
- 值：中转 HTTPS 地址

然后重新跑 **Deploy Pages**，站点里的 `js/config.js` 才会更新。
