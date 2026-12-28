// 크롬처럼 사이트 권한(알림·위치·카메라/마이크): 처음 요청하면 묻고, 사이트별로 기억한다.
// 저장: 이 PC의 사용자 데이터 폴더 site-permissions.json
const fs = require("fs");
const path = require("path");

const KINDS = {
  notifications: { name: "알림", ask: (h) => `${h}에서 알림을 표시하려고 합니다` },
  geolocation: { name: "위치", ask: (h) => `${h}에서 내 위치를 알려고 합니다` },
  media: { name: "카메라·마이크", ask: (h, d) => `${h}에서 ${d && d.mediaTypes && d.mediaTypes.length === 1 ? (d.mediaTypes[0] === "video" ? "카메라" : "마이크") : "카메라·마이크"}를 사용하려고 합니다` },
};

function create({ app, session, dialog, BrowserWindow, loadPrefs, logger, isInternal, onChange = () => {} }) {
  const file = () => path.join(app.getPath("userData"), "site-permissions.json");
  let data = null;
  const load = () => { if (data) return data; try { data = JSON.parse(fs.readFileSync(file(), "utf8")); } catch { data = {}; } return data; };
  const save = () => { try { fs.writeFileSync(file(), JSON.stringify(load(), null, 1)); } catch (e) { logger.log("ERROR", "사이트 권한 저장 실패:", e.message); } onChange(); };
  const originOf = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : null; } catch { return null; } };
  const hostOf = (o) => { try { return new URL(o).host.replace(/^www\./, ""); } catch { return o; } };
  const get = (origin, kind) => (load()[origin] || {})[kind] || null;
  const set = (origin, kind, value) => {
    const d = load();
    if (!value || value === "ask") { if (d[origin]) { delete d[origin][kind]; if (!Object.keys(d[origin]).length) delete d[origin]; } }
    else (d[origin] = d[origin] || {})[kind] = value;
    save();
  };
  const notifyDefault = () => (loadPrefs().notifyDefault === "block" ? "block" : "ask");
  const asking = new Map(); // origin|kind → Promise (같은 사이트가 여러 번 물어도 창은 하나)

  async function ask(wc, origin, kind, details) {
    const key = origin + "|" + kind;
    if (asking.has(key)) return asking.get(key);
    const p = (async () => {
      const win = BrowserWindow.fromWebContents(wc.hostWebContents || wc) || BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
      const r = await dialog.showMessageBox(win, {
        type: "question", noLink: true, defaultId: 0, cancelId: 2,
        buttons: ["허용", "차단", "나중에"],
        message: KINDS[kind].ask(hostOf(origin), details),
        detail: `${origin}\n\n선택은 기억되고, 주소창 왼쪽 자물쇠(사이트 정보)나 ⋮ → 설정 → '알림·사이트 권한'에서 언제든 바꿀 수 있습니다.`,
      });
      const v = r.response === 0 ? "allow" : r.response === 1 ? "block" : null;
      if (v) { set(origin, kind, v); logger.log("INFO", `사이트 권한: ${origin} ${KINDS[kind].name} → ${v === "allow" ? "허용" : "차단"}`); }
      return v === "allow";
    })().finally(() => asking.delete(key));
    asking.set(key, p);
    return p;
  }

  function install(ses = session.defaultSession) {
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
      const url = (details && (details.requestingUrl || details.securityOrigin)) || (wc && wc.getURL()) || "";
      if (isInternal(url) || /^chrome-extension:/.test(url)) return callback(true);
      const origin = originOf(url);
      if (!KINDS[permission]) return callback(true); // 전체 화면·클립보드 쓰기 등은 예전처럼 허용
      if (!origin) return callback(false);
      const saved = get(origin, permission);
      if (saved) return callback(saved === "allow");
      if (permission === "notifications" && notifyDefault() === "block") return callback(false);
      ask(wc, origin, permission, details).then(callback, () => callback(false));
    });
    ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
      if (!KINDS[permission]) return true;
      const origin = originOf(requestingOrigin) || (wc && originOf(wc.getURL()));
      if (!origin) return isInternal(requestingOrigin || "");
      const saved = get(origin, permission);
      if (saved) return saved === "allow";
      return permission !== "notifications"; // 알림은 허용한 사이트만 '허용됨'
    });
  }

  const list = () => Object.entries(load()).map(([origin, p]) => ({ origin, host: hostOf(origin), ...p })).sort((a, b) => a.host.localeCompare(b.host));
  return { install, get, set, list, originOf, hostOf, notifyDefault, KINDS };
}

module.exports = { create, KINDS };
