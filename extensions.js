// 크롬 확장 프로그램 지원.
// - electron-chrome-extensions: 확장이 쓰는 chrome.tabs·windows·action(툴바 버튼과 팝업)·contextMenus 등을 이 브라우저의 탭에 연결
// - electron-chrome-web-store: 크롬 웹 스토어에서 "Chrome에 추가"로 설치·자동 업데이트 (사용자 데이터 폴더의 Extensions/에 저장)
// 설치할 때마다 확장이 갖는 권한을 보여 주고 사용자에게 확인받는다.
const fs = require("fs");
const path = require("path");
const { ElectronChromeExtensions } = require("electron-chrome-extensions");
const store = require("electron-chrome-web-store");

const PERM_KO = {
  "<all_urls>": "모든 웹사이트의 내용 읽기·바꾸기", tabs: "탭 목록과 주소 보기", history: "방문 기록 읽기·바꾸기",
  bookmarks: "북마크 읽기·바꾸기", cookies: "쿠키 읽기·바꾸기", downloads: "다운로드 관리", storage: "확장 자체 데이터 저장",
  webRequest: "웹 요청 보기", declarativeNetRequest: "웹 요청 차단·바꾸기(광고 차단 등)", clipboardRead: "클립보드 읽기",
  clipboardWrite: "클립보드에 쓰기", scripting: "페이지에 코드 넣기", contextMenus: "오른쪽 클릭 메뉴 추가", notifications: "알림 표시",
  activeTab: "누른 탭의 내용 읽기", identity: "계정 정보 사용", management: "다른 확장 관리", nativeMessaging: "PC 프로그램과 통신",
};
function describePerms(manifest) {
  const hosts = [...(manifest.host_permissions || []), ...((manifest.content_scripts || []).flatMap((c) => c.matches || []))];
  const perms = [...(manifest.permissions || [])];
  const lines = new Set();
  if (hosts.some((h) => h === "<all_urls>" || /^\*:\/\/\*\/\*$|^https?:\/\/\*\/\*$/.test(h))) lines.add("⚠ " + PERM_KO["<all_urls>"] + " (네이버 광고·저장된 비밀번호 화면 포함)");
  else for (const h of new Set(hosts)) lines.add("사이트: " + h);
  for (const p of perms) lines.add(PERM_KO[p] || p);
  return [...lines];
}

// 크롬의 _locales에서 이름 찾기 (__MSG_name__ 형식)
function localName(dir, manifest) {
  const n = manifest.name || "";
  const m = n.match(/^__MSG_(.+)__$/);
  if (!m) return n;
  for (const loc of ["ko", manifest.default_locale, "en", "en_US"].filter(Boolean)) {
    try {
      const msgs = JSON.parse(fs.readFileSync(path.join(dir, "_locales", loc, "messages.json"), "utf8"));
      const k = Object.keys(msgs).find((x) => x.toLowerCase() === m[1].toLowerCase());
      if (k) return msgs[k].message;
    } catch {}
  }
  return n;
}

function setupExtensions({ session, app, dialog, logger, tabs, chromeProfileDirs }) {
  ElectronChromeExtensions.handleCRXProtocol(session); // 툴바의 확장 아이콘 표시용
  // 확장 백그라운드에 없는 크롬 기능을 빈 기능으로 채움 (없으면 시작하다 멈추는 확장이 있음)
  try { session.registerPreloadScript({ id: "ncb-ext-sw-polyfill", type: "service-worker", filePath: path.join(__dirname, "ext-sw-polyfill.js") }); }
  catch (e) { logger.log("ERROR", "확장 보조 기능 등록 실패:", e.message); }
  const ext = new ElectronChromeExtensions({
    session,
    createTab: async (details) => tabs.createTab(details), // [webContents, BrowserWindow]
    selectTab: (wc) => tabs.selectTab(wc),
    removeTab: (wc) => tabs.removeTab(wc),
    createWindow: async (details) => tabs.createWindow(details),
    removeWindow: (win) => win.close(),
  });
  const extensionsPath = path.join(app.getPath("userData"), "Extensions");
  const confirmInstall = async ({ id, localizedName, manifest, browserWindow }) => {
    const perms = describePerms(manifest || {});
    const { response } = await dialog.showMessageBox(browserWindow || tabs.focusedWindow(), {
      type: "question", buttons: ["확장 프로그램 추가", "취소"], defaultId: 1, cancelId: 1, noLink: true,
      title: "확장 프로그램 추가",
      message: `"${localizedName || (manifest && manifest.name) || id}"을(를) 추가할까요?`,
      detail: "이 확장 프로그램이 할 수 있는 일:\n" + (perms.length ? perms.map((p) => "• " + p).join("\n") : "• (특별한 권한 없음)") +
        ((manifest && (manifest.permissions || []).includes("declarativeNetRequest"))
          ? "\n\n※ 이 확장은 크롬 전용 차단 기능(declarativeNetRequest)을 써서 이 브라우저에서는 동작하지 않을 수 있습니다 (uBlock Origin Lite·AdGuard 같은 광고 차단기)." : "") +
        "\n\n믿을 수 있는 확장만 추가하세요. 확장은 Claude가 작업하는 탭에서도 동작합니다.",
    });
    logger.log("INFO", `확장 설치 ${response === 0 ? "허용" : "취소"}: ${localizedName || id} (${id})`);
    return { action: response === 0 ? "allow" : "deny" };
  };
  const ready = store.installChromeWebStore({ session, extensionsPath, beforeInstall: confirmInstall, autoUpdate: true })
    .then(() => logger.log("INFO", `확장 프로그램 ${session.extensions.getAllExtensions().length}개 불러옴`))
    .catch((e) => logger.log("ERROR", "확장 프로그램 준비 실패:", e.message));

  const list = () => session.extensions.getAllExtensions().filter((e) => e.manifest && !e.manifest.theme).map((e) => {
    const icons = e.manifest.icons || {};
    const size = Object.keys(icons).map(Number).sort((a, b) => b - a)[0];
    return { id: e.id, name: localName(e.path, e.manifest), version: e.manifest.version, description: localName(e.path, { name: e.manifest.description || "" }),
      icon: size ? `crx://extension-icon/${e.id}/32/2` : "", perms: describePerms(e.manifest) };
  });

  // 크롬에 설치된 확장 목록 (크롬 프로필의 Extensions/<id>/<버전>/manifest.json)
  function chromeInstalled() {
    const out = new Map(), mine = new Set(session.extensions.getAllExtensions().map((e) => e.id));
    for (const prof of chromeProfileDirs()) {
      let ids = []; try { ids = fs.readdirSync(path.join(prof, "Extensions")); } catch { continue; }
      for (const id of ids) {
        if (!/^[a-p]{32}$/.test(id) || out.has(id)) continue;
        try {
          const vers = fs.readdirSync(path.join(prof, "Extensions", id)).sort();
          const dir = path.join(prof, "Extensions", id, vers[vers.length - 1]);
          const mf = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
          if (mf.theme || mf.app) continue;
          out.set(id, { id, name: localName(dir, mf), version: mf.version, installed: mine.has(id) });
        } catch {}
      }
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }

  async function remove(id) { await store.uninstallExtension(id, { session, extensionsPath }); logger.log("INFO", "확장 삭제:", id); return true; }

  return { ext, ready, list, chromeInstalled, remove, contextItems: (wc, params) => { try { return ext.getContextMenuItems(wc, params); } catch { return []; } } };
}

module.exports = { setupExtensions, describePerms };
