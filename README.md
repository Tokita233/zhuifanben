# 追番本

**v2.7.3 · by 风之语、有心**

在 Windows 上用 qBittorrent 下载番剧、用弹弹play 看番时，追番本可以帮你查看今天有哪些更新、哪几集已经下载好，以及上次看到了哪一话。

## 启动

在 Windows 上安装 Node.js 24 和 npm，在仓库根目录运行以下命令。首次运行需要下载 Electron。

```powershell
npx --yes electron@44.7.0 ./app
```

[使用说明](使用说明.txt) · 选集、同步观看进度、补集和备份

## 首次配置

1. 打开「设置 → 下载与播放」，填入本机的番剧目录和可信的弹弹play 程序路径。仓库中的默认路径仅为示例。
2. 如需下载状态，在 qBittorrent 中配置本机 Web UI。追番本默认访问 `http://127.0.0.1:8080`，仅支持本机地址。RSS 订阅和自动下载规则在 qB 中管理。
3. 保存路径后测试连接。观看记录同步依赖弹弹play 目录下的 LiteDB.dll 和 Cache 中的播放数据库，默认播放至 90% 后按连续集数推进。
4. 从「新番表」加入追更库。在本地库中可以选集、切换版本、校正集数和核对 RSS 提醒。

## 数据与备份

默认数据目录为 `%APPDATA%\LocalTodoLibrary`。已有用户启动源码版前请先退出其他版本并备份。备份可能包含文件路径、偏好和观看记录，请勿公开提交。应用会访问配置的本机服务和第三方番剧资料站点。

## 测试

```powershell
node --test app/electron/library.test.js app/electron/rss.test.js app/electron/settings.test.js
```
