const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  watchHistory: enabled=>ipcRenderer.send('library:watchHistory',enabled),
  onHistory: cb=>ipcRenderer.on('library:history',(_,records)=>cb(records)),
  library: force => ipcRenderer.invoke('library:scan',force),
  transfers: () => ipcRenderer.invoke('library:transfers'),
  libraryPrefs: values=>ipcRenderer.sendSync('library:prefs',values),
  publishLibrary: value=>ipcRenderer.send('library:summary',value),
  librarySummary: ()=>ipcRenderer.invoke('library:summary'),
  onLibrary: cb=>ipcRenderer.on('library:changed',(_,value)=>cb(value)),
  revealLocal: file => ipcRenderer.invoke('library:reveal',file),
  playLocal: file => ipcRenderer.invoke('library:play',file),
  librarySettings: () => ipcRenderer.invoke('library:settingsGet'),
  testLibrarySettings: value => ipcRenderer.invoke('library:settingsStatus', value),
  setWindowAndAlerts: value => ipcRenderer.invoke('settings:windowAndAlerts', value),
  diagnostics: () => ipcRenderer.invoke('settings:diagnostics'),
  openLogs: () => ipcRenderer.invoke('settings:logs'),
  exportBackup: data=>ipcRenderer.invoke('store:export',data),
  importBackup: data=>ipcRenderer.invoke('store:import',data),
  snapshot: () => ipcRenderer.invoke('store:snapshot'),
  // 数据
  load: () => ipcRenderer.invoke('store:load'),
  save: (data, forceBackup) => ipcRenderer.invoke('store:save', data, !!forceBackup),
  onChanged: (cb) => { ipcRenderer.on('store:changed', () => cb()); },
  // 数据备份
  listBackups: () => ipcRenderer.invoke('store:listBackups'),
  restoreLatest: () => ipcRenderer.invoke('store:restoreLatest'),
  restoreBackup: (name) => ipcRenderer.invoke('store:restoreBackup', name),
  // 小组件
  toggleWidget: () => ipcRenderer.invoke('widget:toggle'),
  showWidget: () => ipcRenderer.invoke('widget:show'),
  hideWidget: () => ipcRenderer.invoke('widget:hide'),
  setWidgetTop: (v) => ipcRenderer.invoke('widget:setTop', v),
  setWidgetOpacity: (v) => ipcRenderer.invoke('widget:setOpacity', v),
  onOpacity: (cb) => { ipcRenderer.on('widget:opacity', (e, v) => cb(v)); },
  // 应用
  getState: () => ipcRenderer.invoke('app:getState'),
  setAutostart: (v) => ipcRenderer.invoke('app:setAutostart', v),
  openDataFolder: () => ipcRenderer.invoke('app:openData'),
  openMain: () => ipcRenderer.invoke('app:openMain'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  openTask: (id) => ipcRenderer.invoke('app:openTask', id),
  onOpenTask: (cb) => { ipcRenderer.on('open-task', (e, id) => cb(id)); },
  onState: (cb) => { ipcRenderer.on('app:state', () => cb()); },
  quit: () => ipcRenderer.invoke('app:quit'),
  // 新番表：按季度抓取 yuc.wiki 页面源码（HTML 字符串）
  fetchSeason: (quarter) => ipcRenderer.invoke('season:fetch', quarter),
  readSeasonCache: (quarter) => ipcRenderer.invoke('season:cached', quarter),
  // Anime Garden / AniList / 蜜柑计划：资料补全 / 磁链搜索 / 连通性检查
  enrichTitle: (title, jp) => ipcRenderer.invoke('ag:enrich', title, jp),
  resourceQueue: () => ipcRenderer.invoke('resource:queue'),
  addResource: magnet => ipcRenderer.invoke('resource:add',magnet),
  searchResources: (title, opts) => ipcRenderer.invoke('ag:resources', title, opts),
  checkSources: () => ipcRenderer.invoke('source:check'),
  // 内嵌资源窗口
  openResource: (title, source) => ipcRenderer.invoke('resource:open', title, source),
  onResourceFound: (cb) => { ipcRenderer.on('resource:found', (e, payload) => cb(payload)); },
  // 到点提醒
  setNotifySchedule: (list) => ipcRenderer.invoke('notify:setSchedule', list),
  setNotifyEnabled: (v) => ipcRenderer.invoke('notify:setEnabled', v),
  platform: process.platform
});
