<div align="center">

<img src="app/electron/assets/logo.svg" width="96" height="96" alt="追番本 Logo" />

# 追番本

**v3.2.4 · Windows 轻量级本地追番管理、下载追踪与自动同步桌面应用**

*by 风之语、有心*

[![Windows x64](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-087e72?style=flat-square)](#快速上手)
[![Installer](https://img.shields.io/badge/安装包-约%20125%20MiB（内置便携%20qB）-10b981?style=flat-square)](https://github.com/Tokita233/zhuifanben/releases)
[![License](https://img.shields.io/badge/License-MIT-3b82f6?style=flat-square)](LICENSE)

[**下载最新安装包**](https://github.com/Tokita233/zhuifanben/releases) · [**观看介绍片**](#今晚追什么) · [**界面预览**](#界面预览) · [**快速上手**](#快速上手) · [**在线图文手册**](https://zhuifanben-guide.zin0c.chatgpt.site/) · [**常见问题**](#常见问题-faq) · [**更新日志**](#更新日志)

</div>

---

在 Windows 上用 **qBittorrent** 下载番剧、用 **弹弹play**（或 PotPlayer / mpv / VLC / MPC）看番时，追番本帮你一眼看清 **今天更新了什么、哪几集已经下好、看到哪一话了**，并把找资源、订阅字幕组 RSS、本地选集播放与观看进度同步串成顺手的闭环。

## 今晚追什么

这季度，追哪部番？跟着《冰之城墙》第 6 话，看看怎么订阅新番、换字幕组下载，以及看完后自动记录进度。

[![追番本《今晚追什么》开场预览，点击下载完整视频](docs/media/tonight.gif)](https://github.com/Tokita233/zhuifanben/releases/download/v3.2.1/Zhuifanben-Tonight-1080p60.mp4)

[**下载完整介绍片《今晚追什么》**](https://github.com/Tokita233/zhuifanben/releases/download/v3.2.1/Zhuifanben-Tonight-1080p60.mp4) · 40.5 秒 · 1080p60 · MP4 · 40.8 MB

## 界面预览

> 首页预览自动适配 GitHub 浅色 / 深色主题；所有截图均采用全宽排布，在手机与电脑端都可清晰直览。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/home-light.png" />
  <img src="docs/screenshots/home-light.png" alt="追番本主界面与本周更新" width="100%" />
</picture>

<details>
<summary><b>展开查看全部界面（浅色 / 深色双主题 · 引擎 2.0 确认 · 聚合搜源与 RSS）</b></summary>

#### 浅色主题 · 首页与本周更新
![追番本浅色主界面](docs/screenshots/home-light.png)

#### 深色主题 · 护眼青黛配色
![追番本深色主界面](docs/screenshots/home-dark.png)

#### 智能匹配引擎 2.0 · 一键确认并记住关联
![本地番剧库与智能匹配确认](docs/screenshots/matcher-library.png)

#### 聚合搜索磁链 · 状态分层与整部订阅 RSS
![搜索下载资源与冲突拦截](docs/screenshots/resource-search.png)

</details>

## 核心特性

- 安装包约 **125 MiB**，内置便携版 **qBittorrent 5.3.1**。新安装时预设本机 Web UI，启用 RSS 阅读和自动下载功能，关闭更新检查。实际下载哪些版本由订阅规则决定。
- **智能番剧识别与集数匹配引擎 2.0**：
  - 统一本地文件扫描、资源搜索、RSS 订阅与 qB 任务解析，内置零依赖繁简及日文新字体搜索折叠表（`氷の城壁`、`薬屋のひとりごと`、`彈珠汽水瓶裡的千歲同學` 等中/日/英/罗马音无缝互通）。
  - 自动处理第 2 季 / Part 2 / 第 2 クール 的连续编号溢出、区分显式 `S02E13` 与普通连号、识别 `v2/修正版/REPACK` 洗版以及 `SP/OVA/合集` 边界。
  - 严格区分 **「本地已有」「本地已有（未关联此番）」「本地已有其他版本」「qB 进行中任务」「qB 仅历史完成任务」**，并对季别待确认或季别冲突的资源明确提示、支持一键确认并永久记住。
- **追番全流程闭环**：
  - **本周更新与新番表**：一体式圆角周表（可折叠并记忆状态），绿点标出下一话本地已就绪；新番表支持从 **2020 年 1 月** 起按年份浏览、星期筛选与声优预览。
  - **一键添加老番/新番**：顶栏「+ 添加番剧」默认接入 **Bangumi 中文检索**（自动补全封面、原名、总话数、评分与标签），同时支持 AniList 与手动填写。
  - **聚合搜源与整部订阅 RSS**：聚合 **Anime Garden** 与 **蜜柑计划 Public API v1**（自动镜像切换与分页），支持版本标签筛选、跳过已看旧集、实时预览匹配结果与漏集/停更检测。
  - **弹弹play 进度同步 & 桌面小组件**：自动读取弹弹play 播放记录推进集数（默认 ≥90% 标记已看），支持悬浮透明桌面小组件与系统托盘快捷控制。
  - **局域网 NAS / 软路由 qB 支持**：在「设置 → 下载与播放」开启「允许局域网 qBittorrent」即可填入内网地址与账号密码。
- **数据安全**：本地 JSON 原子写入、升级前自动备份、仅保留最近 5 份增量快照；卸载程序仅清理软件文件，**绝不删除你的番剧视频、追番记录与 qB 下载队列**。

## 快速上手

1. 前往 [Releases](https://github.com/Tokita233/zhuifanben/releases) 下载对应版本名称中带「Setup-with-qB」的 Windows x64 安装包并运行。
   - 向导会自动检测本机是否有 D 盘（无 D 盘时默认使用 `Videos\Anime`）、检测本机播放器与已有 qBittorrent；首次使用建议保持勾选「安装内置便携版 qBittorrent」。
   - 系统需要 Windows 10 / 11 64 位与 Microsoft Edge WebView2 运行时（Win11 及更新过的 Win10 通常已自带）。
2. **加入想追的番剧**：
   - 在 **「新番表」** 直接点「追番」；或点右上角 **「+ 添加番剧」** 中文搜索老番、剧场版。
3. **搜索下载 / 订阅 RSS → 点击播放**：
   - 从番剧卡片「找资源」或侧栏「搜索下载资源」进入。只下一集就点「用 qB 下载」。想自动追更，点「整部订阅 RSS」，选字幕组和「订阅并自动下载」，核对版本与旧集范围后确认。
   - 下一话下载完成后，卡片主按钮会自动切换为 **「▶ 播放第 X 话」**，点击即可唤起播放器。

## 常见问题 (FAQ)

[四步追番长图](docs/screenshots/rss-quick.png) · [在线图文手册](https://zhuifanben-guide.zin0c.chatgpt.site/) · [下载离线手册](https://github.com/Tokita233/zhuifanben/releases/download/v3.2.4/Zhuifanben-3.2.4-Guide.html)

[qB 连不上](https://zhuifanben-guide.zin0c.chatgpt.site/#c01) · [找不到 RSS 按钮](https://zhuifanben-guide.zin0c.chatgpt.site/#c05) · [已订阅却没下载](https://zhuifanben-guide.zin0c.chatgpt.site/#d01) · [跳过已看后没任务](https://zhuifanben-guide.zin0c.chatgpt.site/#d02) · [代理设置](https://zhuifanben-guide.zin0c.chatgpt.site/#n02) · [下载没速度](https://zhuifanben-guide.zin0c.chatgpt.site/#e01) · [下载完找不到](https://zhuifanben-guide.zin0c.chatgpt.site/#e02)

<details>
<summary><b>1. Windows Defender / SmartScreen 提示「已保护你的电脑」怎么办？</b></summary>

首次运行未签名的安装包时，Windows 可能会显示 SmartScreen 提示。先核对下载来源，再用 PowerShell 运行 `Get-FileHash Zhuifanben-3.2.4-win-x64-Setup-with-qB.exe -Algorithm SHA256`，将文件名换成实际下载的版本，对照同一版本的 `SHA256SUMS.txt` 核验文件完整性。
</details>

<details>
<summary><b>2. 覆盖升级新版本，或者卸载重装，会丢失我的追番记录、RSS 规则或视频吗？</b></summary>

**不会。**
- 追番记录、设置、关联记忆与自动备份保存在 `%LOCALAPPDATA%\ZhuifanbenLite`；
- 视频文件保存在你独立的番剧目录（如 `D:\Anime`）；
- 内置 qB 的种子队列与 RSS 规则保存在 `安装目录\qBittorrent\profile`；
- 升级安装会自动沿用原有路径、局域网 qB 凭据与任务配置；卸载程序仅移除软件自身文件，不会删除你的视频、追番数据或 qB 配置文件。
</details>

<details>
<summary><b>3. 电脑没有 D 盘，或者装了 PotPlayer / mpv，没有弹弹play 也能用吗？</b></summary>

**完全可以。**
- 安装向导检测到没有本地 D 盘时，会自动改用 `用户目录\Videos\Anime`，也可以随时在「设置 → 下载与播放」点「浏览…」切换任意磁盘或中文路径；
- 播放器支持 **弹弹play、PotPlayer、mpv、VLC、MPC-HC/BE** 等任意 `.exe` 播放器。使用非弹弹play 播放器时，只需在卡片菜单或「选集」中手动点「标记已看」即可。
</details>

<details>
<summary><b>4. 本机已经装过 qBittorrent，需要再装内置版吗？</b></summary>

**不需要。** 在已有的 qB 中启用 Web UI，核对实际端口。需要登录时，在追番本「设置 → 下载与播放」勾选「允许局域网 qBittorrent」才会显示账号密码栏。本机地址可以保持不变。要自动追更，还需检查 [qB 的 RSS 开关和规则](https://zhuifanben-guide.zin0c.chatgpt.site/#c06)。
</details>

<details>
<summary><b>5. 某些字幕组命名很特殊，或第 2 季沿用第 1 季连号（如第 25 话），怎么处理？</b></summary>

- 引擎 2.0 会在同时追了前季时自动推算跨季连号；
- 若仅添加了第 2 季导致引擎拿不准，本地库会弹出 **「匹配待确认」** 提示条并提供一键 **「确认关联」**；你也可以展开「关联番剧和调整集数」手动指定所属番剧与「文件集数减去」偏移值，**保存一次后永久记住**，后续新集与搜索结果都会自动沿用。
</details>

<details>
<summary><b>6. 为什么我开了代理/梯子，搜番或 RSS 还是连不上？</b></summary>

先到「设置 → 关于与诊断 → 资源站点 → 测试连接」看具体失败的站点。如果追番本能搜、本机 qB 刷新订阅失败，再检查「设置 → 下载与播放 → 同步代理」。同步会改动 qB 的代理设置。VPN、TUN 或路由器仍可能影响实际流量，详见 [代理设置与恢复](https://zhuifanben-guide.zin0c.chatgpt.site/#n03)。
</details>

## 更新日志

### 3.2.4

- 追更卡片和选集按钮显示具体话数。播放位置达到 3 分钟、还没看完时才显示「继续」和时间，短暂试播不再影响同一话的版本优先级。

### 3.2.3

- 修复勾选「跳过已看」后 qB 没有创建任务的问题。新规则按发布标题识别单集，支持 `- 06`、`[06]`、`第 6 话` 和 `S02E06` 等写法，预览和下载使用同一套条件。
- 旧版单独关联一个订阅源的普通规则可以在「管理订阅 → 关联已有 qB 规则」中确认修复。升级不会自动修改现有规则。[操作步骤](https://zhuifanben-guide.zin0c.chatgpt.site/#d02)

### 3.2.2
- **修复大番剧库启动偶发卡死（双向管道死锁）**：
  - 将 WPF 宿主与内置 Node 后台之间的 `stdin` 写入与 `stdout` 读取全部解耦到无界 `Channel<string>` 与独立后台线程（`WriteLoop` / `PumpStdout`），彻底消除当本地追番记录体积较大时启动瞬间填满 4 KB 匿名管道缓冲区导致的界面假死。
- **Logo 视觉微调**：
  - 将极简「番」字圆标中的主体字形上移 4px，优化上下视觉留白比例，同步重新生成 7 档分辨率 `icon.ico`。

### 3.2.1
- **多版本单集文件夹与完结括号命名识别增强**：
  - 修复裸集数后紧跟圆括号或完结标注（如 `【10月】学生会也有洞！ 12（完结）【TV放送版】.mp4`、`12 (END)`、`12 (1080p)`）被误判为「未识别集数」的问题。
  - 新增多版本目录（`TV版 / 无修版 / 限制解除版 / AT-X / 未删减`）与父文件夹 `{...}` 多语别名自动回退匹配，子文件采用英文/简写命名时也能准确关联到对应番剧。

### 3.2.0
- **全新极简品牌视觉**：启用全新非拟物极简「番」字现代明朝圆标矢量 Logo、7 档全分辨率 Windows 图标（`icon.ico`）与同步更新的安装向导视觉配图。
- **智能番剧识别与集数匹配引擎 2.0**：
  - 统一本地扫描、资源搜索、RSS 订阅与 qB 任务解析链路，新增零依赖繁简与日文新字体搜索折叠表（`app/han.js`）。
  - 彻底移除单部作品硬编码特判，支持自动推断第 2 季 / Part 2 连续编号溢出、显式 `S02E13` 隔离、`v2/修正版/REPACK` 洗版以及 `SP/OVA/合集` 边界防护（不再误伤含数字番名与日期标签）。
  - 根治「本地已有其他版本」误判与合集多文件哈希串号，细分本地已有 / 未关联 / 其他版本 / qB 进行中 / qB 历史完成五种状态。
  - 新增本地库低置信度一键确认关联与永久记忆、找资源季别冲突高亮提示与下载前二次确认。
- **公开发版体检与安装包瘦身**：
  - 裁剪 204 个无用外语 `.NET` 卫星包并优化 LZMA 打包配置，安装包从 ~130 MB 瘦身回 **~91 MB**；移除历史开发机残留逻辑与示例路径，补齐卸载清单确保零文件残留。
  - 新增覆盖全新安装、覆盖升级、中文含空格路径、缺播放器/缺 D 盘、隐私与版本一致性的 44 项自动化回归测试（含 150+ 条识别引擎用例）。

### 3.1.1
- 启用全新「青柠书签」矢量 Logo 与多分辨率图标；保留淡薄荷绿与圆润视觉风格，收敛多余渐变与阴影；一体式圆角周表支持折叠记忆，全面统一追更库、新番表与标签页大封面尺寸。
- 侧栏分离「搜索下载资源」与「外部站点」，新增「待补」筛选；支持忽略全半角与标点搜索番名及别名；修复多项排序、快捷键与滚动位置问题。

### 3.1.0
- 模块化前端架构与明暗双主题联动原生 Windows 标题栏；新增「+ 添加番剧」弹窗（Bangumi 中文搜番 + AniList）；新番表支持 2020 年起按年份浏览与声优预览；新增局域网 qB 支持、系统代理一键同步、qB 任务暂停/继续/移除与跳过已看旧集 RSS 订阅。

<details>
<summary>查看 3.0.x 历史版本更新记录</summary>

- **3.0.5**：蜜柑计划接入 Public API v1 与分页加载，新增 `mikanani.kas.pub` 镜像。
- **3.0.4**：内置便携 qB 默认关闭程序更新弹窗；修复停更区间误报「找第 X 话」。
- **3.0.3**：增强双语/别名/原名匹配与分季隔离；优化找资源本地状态区分。
- **3.0.2**：高亮「整部订阅 RSS」入口并优化首次订阅引导。

</details>

## 从源码构建与验证

- **环境要求**：Windows 10/11 x64、Node.js 22/24、.NET 8 SDK（打包需 NSIS 与 7-Zip）
- **运行全部测试（44 项，含陌生环境模拟与 150+ 识别用例）**：
  ```powershell
  node --test app/electron/*.test.js
  ```
- **编译并运行隔离原生 WebView2 自检（不触碰真实数据）**：
  ```powershell
  dotnet publish native/Lite.csproj -c Release -o out
  .\out\追番本.exe --verify
  ```
- **一键发版体检、打包、SHA-256 校验与同步**：
  ```powershell
  powershell -ExecutionPolicy Bypass -File installer/build-release.ps1
  ```

## 第三方组件与致谢

- 内置便携版 [qBittorrent](https://www.qbittorrent.org/)（GPLv2+）与 [Node.js](https://nodejs.org/)（MIT），对应许可协议完整附于安装目录 `licenses/`。
- 番剧排期与资料检索支持 [Bangumi](https://bgm.tv/)、[yuc.wiki](https://yuc.wiki/)、[AniList](https://anilist.co/)、[Anime Garden](https://animes.garden/) 与蜜柑计划。
- 本项目源代码采用 **MIT License** 开源。
