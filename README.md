# 追番本

**v3.0.5 · by 风之语、有心**

在 Windows 上用 qBittorrent 下载番剧、用弹弹play（或其他本地播放器）看番时，追番本可以帮你查看今天有哪些更新、哪几集已经下载好，以及上次看到了哪一话。

> Windows 安装包（内置便携版 qBittorrent 5.3.1，开箱即用）请前往 [Releases](https://github.com/Tokita233/zhuifanben/releases/tag/v3.0.5) 下载。

## 3.0.5 更新

- 蜜柑计划搜索接入新版 Public API v1（保留旧版 HTML 搜索页自动回退），直接显示文件大小与准确的 UTC 转本地发布时间，并新增 `mikanani.kas.pub` 镜像。
- 支持「找资源」按页加载蜜柑后续搜索结果（上限 100 条/页，与 Anime Garden 独立翻页）。
- 「整部订阅 RSS」优先复用 Public API v1 的 `/api/v1/bangumi/{id}/episodes?subtitleGroupId=...` 校验并预览单集列表，失败自动回退旧版 HTML 解析。

## 3.0.4 更新

- 内置便携版 qBittorrent 安装与升级时默认写入 `Advanced\updateCheck=false`，避免自动弹出程序更新提示（保留用户显式开启的设置）。
- 修复番剧处于停更区间内时，卡片按钮仍提示「找第 X 话」的问题（未出现在本地或已关联 RSS 中时改显示「停更中」，不影响早期漏集补番提示）。

## 3.0.3 更新

- 修复下载未订阅字幕组或中英日拼接命名版本时，本地文件未能自动关联到对应番剧、卡片仍显示「找第 X 话」的问题（支持别名包含匹配、`S01` 省略匹配与原名 `jp` 匹配，同时保留分季隔离防误关联）。
- 统一「找资源」弹窗的本地状态判断：区分已关联到当前番剧的「本地已有 / 本地已有其他版本」与「未关联此番」提示，避免将已完成的 qB 任务误显示为下载中任务。

## 3.0.2 更新

- 高亮「找资源」中的「整部订阅 RSS」按钮（绿色实心按钮 + RSS 图标），避免首次使用时漏看自动追更入口。
- 修复内置 qBittorrent 5.3.1 首次冷启动迁移导致 `Proxy\Profiles\BitTorrent=false` 被重置的问题（补全 `[Meta] MigrationVersion=12`）。
- 升级安装时若原 `qBittorrent.ini` 未配置代理则自动补写 `[Network]`；兼容 `HTTP` / `SOCKS5` 与环境变量代理，并记录 `[qb]` 同步日志便于排查。
- 统一文档名称为「追番本」。

## 3.0.1 更新

- 安装时自动填入上次使用的番剧目录、播放器和 qB 地址。更改路径前会备份配置。
- 程序、安装包和快捷方式统一使用「追番本」。

## 3.0.0 主要更新

- **自定义安装器（NSIS）**：支持自由选择安装目录（默认 `追番本`）、高分屏美化向导、移除冗余 `首次使用.txt`，并在向导内提供初始配置页（番剧目录、默认播放器、qB 地址，含防误选进软件目录提醒）。
- **内置便携版 qBittorrent 5.3.1 (lt12)**：安装时自动检测本机 qB，缺失时默认勾选便携版（程序与下载目录分离）；打开追番本时自动检测并在后台静默拉起。
- **qB Web UI 开箱即用**：安装时调用内置 `runtime\node.exe` 生成独立随机 `Password_PBKDF2` 凭据并启用本机免登录、RSS 自动下载；启动与安装时自动同步 Windows 系统代理给 qB 的 RSS/常规请求（**BT 流量保持直连**，不消耗梯子流量）。
- **播放器自动识别**：按 `弹弹play → PotPlayer → mpv → VLC → MPC → Windows Media Player` 优先级检测注册表与常见安装目录，修复「浏览…」文件不存在提示弹窗。
- **重构「整部订阅 RSS」弹窗**：提供 3 张模式卡片（默认「订阅并自动下载」），自动带入外部字幕/清晰度筛选，支持一键版本标签、折叠高级关键词编辑、实时绿/灰匹配预览。
- **优化小窗口侧栏抽屉**：改为顶到底全高滑入抽屉，补上标题与关闭按钮，「本周分布」卡片化、「资源站点」默认展开、修复折叠箭头样式。

## 源码启动

在 Windows 上安装 Node.js 24 和 npm，在仓库根目录运行以下命令。首次运行需要下载 Electron。

```powershell
npx --yes electron@44.7.0 ./app
```

[使用说明](使用说明.txt) · 选集、同步观看进度、补集和备份

## 安装包脚本

[installer/](installer/) 目录保留了 Windows 安装包的构建脚本与视觉资源：

- `installer/installer-with-qb.nsi` — NSIS 3 Unicode 安装脚本
- `installer/save-config.ps1` — 安装时写入 `todos.json`、`qBittorrent.ini`（含随机 PBKDF2 哈希与 RSS 代理同步）
- `installer/header.bmp` / `installer/wizard.bmp` — 品牌渐变配图

## 数据与备份

- **追番本 3.x**：默认数据目录为 `%LOCALAPPDATA%\ZhuifanbenLite`
- **追番本 2.x**：默认数据目录为 `%APPDATA%\LocalTodoLibrary`

已有 2.x 用户迁移数据时，可在旧版「设置 → 数据 → 导出 JSON」，再到新版追番本中导入备份。备份可能包含文件路径、偏好和观看记录，请勿公开提交。

## 测试

```powershell
node --test app/electron/library.test.js app/electron/rss.test.js app/electron/settings.test.js
```