<div align="center">

<img src="app/electron/assets/logo.svg" width="96" height="96" alt="追番本 Logo" />

# 追番本

**v3.2.2 · Windows 轻量级本地追番管理、下载追踪与自动同步桌面应用**

*by 风之语、有心*

[![Windows x64](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-087e72?style=flat-square)](#快速上手)
[![Installer](https://img.shields.io/badge/安装包-约%2094%20MB（内置便携%20qB）-10b981?style=flat-square)](https://github.com/Tokita233/zhuifanben/releases)
[![License](https://img.shields.io/badge/License-MIT-3b82f6?style=flat-square)](LICENSE)

[**下载最新安装包**](https://github.com/Tokita233/zhuifanben/releases) · [**观看介绍片**](#今晚追什么) · [**界面预览**](#界面预览) · [**快速上手**](#快速上手) · [**常见问题**](#常见问题-faq) · [**更新日志**](#更新日志)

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

- **开箱即用，告别繁琐配置**：安装包约 **94 MB**，内置便携版 **qBittorrent 5.3.1**（已预配独立随机凭据、本机免登录 Web UI、自动关闭更新弹窗与 RSS 自动下载）；自动识别本机已装播放器与系统代理（**仅代理 RSS 与元信息，BT 下载始终直连**）。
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

1. **下载安装**：前往 [Releases](https://github.com/Tokita233/zhuifanben/releases) 下载 `追番本-3.2.2-win-x64-安装-含qB.exe` 运行安装。
   - 向导会自动检测本机是否有 D 盘（无 D 盘时默认使用 `Videos\Anime`）、检测本机播放器与已有 qBittorrent；首次使用建议保持勾选「安装内置便携版 qBittorrent」。
   - 系统需要 Windows 10 / 11 64 位与 Microsoft Edge WebView2 运行时（Win11 及更新过的 Win10 通常已自带）。
2. **加入想追的番剧**：
   - 在 **「新番表」** 直接点「追番」；或点右上角 **「+ 添加番剧」** 中文搜索老番、剧场版。
3. **搜索下载 / 订阅 RSS → 点击播放**：
   - 在番剧卡片或侧栏点 **「搜索下载资源」**，可单集用 qB 下载，或点 **「整部订阅 RSS」** 后续自动追更。
   - 下一话下载完成后，卡片主按钮会自动切换为 **「▶ 播放第 X 话」**，点击即可唤起播放器。

## 常见问题 (FAQ)

<details>
<summary><b>1. Windows Defender / SmartScreen 提示「已保护你的电脑」怎么办？</b></summary>

开源个人项目未购买商业 EV 代码签名证书，首次运行安装包时 Windows 可能会弹出蓝色 SmartScreen 提示。点击 **「更多信息」→「仍要运行」** 即可。你也可以用 PowerShell 运行 `Get-FileHash 追番本-3.2.2-win-x64-安装-含qB.exe -Algorithm SHA256` 对照 Release 页面的 `SHA256SUMS.txt` 核验文件完整性。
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

**不需要。** 安装向导检测到本机已有 qBittorrent 时会自动取消勾选内置版。你只需在自己的 qB 中开启 Web UI（默认 `http://127.0.0.1:8080`），若设置了账号密码则在追番本「设置 → 下载与播放」填写即可；若想隔离追番任务，也可手动勾选安装便携版并换用其他端口（如 `8085`）。
</details>

<details>
<summary><b>5. 某些字幕组命名很特殊，或第 2 季沿用第 1 季连号（如第 25 话），怎么处理？</b></summary>

- 引擎 2.0 会在同时追了前季时自动推算跨季连号；
- 若仅添加了第 2 季导致引擎拿不准，本地库会弹出 **「匹配待确认」** 提示条并提供一键 **「确认关联」**；你也可以展开「关联番剧和调整集数」手动指定所属番剧与「文件集数减去」偏移值，**保存一次后永久记住**，后续新集与搜索结果都会自动沿用。
</details>

<details>
<summary><b>6. 为什么我开了代理/梯子，搜番或 RSS 还是连不上？</b></summary>

打开「设置 → 下载与播放」点击 **「同步系统代理到 qB」**，追番本会自动读取当前 Windows 系统代理并只应用到 qB 的 RSS 与常规请求（**BT 流量保持直连，不消耗代理流量**）。也可以在「设置 → 关于与诊断」点「测试连接」逐项排查各数据源连通性。
</details>

## 更新日志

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
