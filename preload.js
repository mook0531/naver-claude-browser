// 렌더러(위쪽 화면: 탭 막대·주소창·북마크·대화창)에 안전하게 노출할 API
// 페이지 자체는 main 프로세스가 탭마다 WebContentsView로 띄운다.
const { contextBridge, ipcRenderer } = require("electron");
// 확장 프로그램 툴바 (<browser-action-list>): 주소창 오른쪽에 확장 아이콘과 팝업
try { require("electron-chrome-extensions/browser-action").injectBrowserAction(); } catch (e) { console.error("확장 툴바를 불러오지 못함:", e.message); }

contextBridge.exposeInMainWorld("api", {
  // 앱 안 대화창 (Claude API)
  hasKey: (provider) => ipcRenderer.invoke("settings:hasKey", provider),
  saveKey: (key, provider) => ipcRenderer.invoke("settings:saveKey", key, provider),
  ask: (requestId, messages, model, provider) => ipcRenderer.invoke("claude:ask", { requestId, messages, model, provider }),
  aiProviders: () => ipcRenderer.invoke("ai:providers"),
  aiModels: (provider) => ipcRenderer.invoke("ai:models", provider),
  onSideGoogle: (cb) => ipcRenderer.on("side:google", (_e, p) => cb(p)),
  appSetup: (app) => ipcRenderer.send("app:setup", app),
  sideOpen: (provider) => ipcRenderer.send("side:open", provider),
  sideBounds: (b) => ipcRenderer.send("side:bounds", b),
  sideReload: () => ipcRenderer.send("side:reload"),
  sideChrome: (provider) => ipcRenderer.send("side:chrome", provider),
  sideInsert: (text) => ipcRenderer.invoke("side:insert", text),
  aiOpenKeyPage: (provider) => ipcRenderer.invoke("ai:openKeyPage", provider),
  abort: (requestId) => ipcRenderer.invoke("claude:abort", requestId),
  onDelta: (cb) => ipcRenderer.on("claude:delta", (_e, data) => cb(data)),

  // 확인 창 설정
  getConfirm: () => ipcRenderer.invoke("prefs:confirm:get"),
  setConfirm: (on) => ipcRenderer.invoke("prefs:confirm:set", on),
  onConfirmChanged: (cb) => ipcRenderer.on("prefs:confirm", (_e, on) => cb(on)),

  // 북마크
  bookmarks: {
    list: () => ipcRenderer.invoke("bm:list"),                           // 폴더가 있는 트리
    add: (title, url, folderId) => ipcRenderer.invoke("bm:add", title, url, folderId), // 새 항목 id
    remove: (id) => ipcRenderer.invoke("bm:remove", id),
    removeUrl: (url) => ipcRenderer.invoke("bm:remove-url", url),
    rename: (id, title) => ipcRenderer.invoke("bm:rename", id, title),
    newFolder: (title, parentId) => ipcRenderer.invoke("bm:new-folder", title, parentId),
    move: (id, folderId, index) => ipcRenderer.invoke("bm:move", id, folderId, index),
    favicons: () => ipcRenderer.invoke("favicons:get"),
    onFavicons: (cb) => ipcRenderer.on("favicons:changed", (_e, f) => cb(f)),
    open: (url, mode) => ipcRenderer.send("bm:open", url, mode),
    folderPopup: (id, x, y) => ipcRenderer.invoke("bm:folder-popup", id, x, y),
    menu: (id) => ipcRenderer.invoke("bm:menu", id),
    barMenu: () => ipcRenderer.invoke("bm:bar-menu"),
    chooseFolder: (id, x, y) => ipcRenderer.invoke("bm:choose-folder", id, x, y),
    openWindow: (url) => ipcRenderer.send("bm:open-window", url),
    importChrome: () => ipcRenderer.invoke("bm:import-chrome"),
    onChanged: (cb) => ipcRenderer.on("bm:changed", (_e, tree) => cb(tree)),
  },


  // 탭과 이동
  tabs: {
    getState: () => ipcRenderer.invoke("tabs:get"),
    onState: (cb) => ipcRenderer.on("tabs:state", (_e, s) => cb(s)),
    create: (url, opts) => ipcRenderer.send("tabs:create", url, opts),
    activate: (id) => ipcRenderer.send("tabs:activate", id),
    close: (id) => ipcRenderer.send("tabs:close", id),
    setBounds: (b) => ipcRenderer.send("tabs:bounds", b),
    extract: () => ipcRenderer.invoke("tabs:extract"),
    move: (id, index) => ipcRenderer.send("tabs:move", id, index),
    detach: (id, x, y) => ipcRenderer.send("tabs:detach", id, x, y),
    mute: (id) => ipcRenderer.send("tabs:mute", id),
    menu: (id) => ipcRenderer.send("tabs:menu", id),
    groupMenu: (gid) => ipcRenderer.send("tabs:group-menu", gid),
    groupToggle: (gid) => ipcRenderer.send("tabs:group-toggle", gid),
    groupRename: (gid, name) => ipcRenderer.send("tabs:group-rename", gid, name),
    onAskGroupName: (cb) => ipcRenderer.on("tabs:ask-group-name", (_e, gid) => cb(gid)),
  },
  nav: (op, arg) => ipcRenderer.send("nav", op, arg),
  suggest: (q) => ipcRenderer.invoke("suggest", q),
  overlay: (open) => ipcRenderer.invoke("ui:overlay", open),
  openExternal: (url) => ipcRenderer.send("open-external", url),
  naverApi: {
    status: () => ipcRenderer.invoke("naverapi:status"),
    save: (id, secret) => ipcRenderer.invoke("naverapi:save", id, secret),
    test: () => ipcRenderer.invoke("naverapi:test"),
    exportKeyFile: () => ipcRenderer.invoke("naverapi:export"),
  },
  newWindow: () => ipcRenderer.send("win:new"),
  find: (text, opts) => ipcRenderer.send("find:start", text, opts),
  stopFind: () => ipcRenderer.send("find:stop"),
  onFind: (cb) => ipcRenderer.on("ui:find", () => cb()),
  onFindResult: (cb) => ipcRenderer.on("find:result", (_e, r) => cb(r)),
  zoom: (dir) => ipcRenderer.send("zoom", dir),
  command: (key) => ipcRenderer.send("ui:command", key),
  appMenu: (x, y) => ipcRenderer.send("ui:app-menu", x, y),
  onDownloads: (cb) => ipcRenderer.on("dl:state", (_e, s) => cb(s)),
  onDownloadDone: (cb) => ipcRenderer.on("dl:done", (_e, d) => cb(d)),
  onHtmlFull: (cb) => ipcRenderer.on("ui:html-full", (_e, on) => cb(on)),
  version: () => ipcRenderer.invoke("app:version"),
  onFocusAddress: (cb) => ipcRenderer.on("ui:focus-address", () => cb()),
  onTabsShortcut: (cb) => ipcRenderer.on("tabs:shortcut", (_e, key) => cb(key)),
  onAiTalk: (cb) => ipcRenderer.on("ai:talk", (_e, m) => cb(m)),
  onMcpActivity: (cb) => ipcRenderer.on("mcp:activity", (_e, label) => cb(label)),
  updateStatus: () => ipcRenderer.invoke("update:status"),
  onUpdateReady: (cb) => ipcRenderer.on("update:ready", (_e, r) => cb(r)),
  updateNow: () => ipcRenderer.send("update:now"),
  updateInfo: () => ipcRenderer.invoke("update:info"),
  onUpdateInfo: (cb) => ipcRenderer.on("update:info", (_e, r) => cb(r)),
  updateCheck: () => ipcRenderer.send("update:check"),
  aiState: () => ipcRenderer.invoke("ai:state"),
  onAiState: (cb) => ipcRenderer.on("ai:state", (_e, s) => cb(s)),
  aiMenu: (name, x, y) => ipcRenderer.send("ai:menu", name, x, y),
  claudePause: (tabId, takeover) => ipcRenderer.invoke("claude:pause", tabId, !!takeover),
  claudeResume: (tabId) => ipcRenderer.invoke("claude:resume", tabId),
  onNotice: (cb) => ipcRenderer.on("ui:notice", (_e, text) => cb(text)),
});
