# 林 · 卓 | Our Love Story

正式站点：<https://lin-zhuo-love.pages.dev/>（Cloudflare Pages，跟着 `main` 自动部署）

原来的 GitHub Pages 站点已下线，`gh-pages` 分支已删除，旧链接 <https://CSL-MAX548.github.io/lin-zhuo-love/> 不再可访问。

## 文件说明

- `index.html` — 页面本体（全部板块、表单、动画、夜晚星空、照片墙、音乐控制）
- `photos/` — 照片墙图片与 `manifest.json`
- `functions/api/records.js` — Cloudflare Pages Function，共享数据读写（绑定 KV 变量 `LOVE_KV`）
- `bear-soft2.jpg` — 页面背景
- `our-song-lite.mp3` — 背景音乐《陪你度过漫长岁月》

## 数据存储

共享数据（纪念日 / 心愿 / 心情日记 / 私密信箱）存在 Cloudflare KV（同域接口 `/api/records`）。
页面优先走 KV；KV 不可用时才会退回到旧接口 getpantry.cloud。

## 部署

推送 `main` 后 Cloudflare Pages 会自动构建，无需手动发布。
