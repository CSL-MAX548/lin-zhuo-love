# 林 · 卓 | Our Love Story

一个只读的纪念网页：任何人都能浏览，并且只能**添加**纪念日、心愿、私密信件、提出问题或回答问题。页面上已经没有密码页、删除按钮和编辑入口，其余内容都不可以修改。

## 还差一步上线

仓库 **Settings → Pages**：

1. Source 选 **Deploy from a branch**
2. Branch 选 **main**（不要选 gh-pages），目录选 **/ (root)**
3. 点 **Save**

约 1 分钟后访问：<https://CSL-MAX548.github.io/lin-zhuo-love/>

## 文件说明

- `index.html` 页面本体（所有板块、表单、动画、星运、音乐控制）
- `bear-collage.jpg` 九宫格插画（回忆板块背景）
- `our-song.mp3` 背景音乐《陪你度过漫长岁月》

## 关于“别人添加的内容能不能被所有人看到”

默认数据保存在访客自己的浏览器里（各看各的，互不可见）。
如果想让所有人看到彼此的添加，把 `index.html` 顶部的 `CLOUD_URL` 填成 Firebase Realtime Database 地址即可，只改这一行，页面会自动切换成共享模式并定时同步。
