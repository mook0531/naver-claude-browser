// Playwright 연결 통로 (CDP 중계). Playwright·Playwright MCP는 이 주소에 붙는다: http://127.0.0.1:<port>
// 브라우저의 진짜 조종 통로(port+1) 앞에서 걸러 준다:
//  - 보이는 것: 일반 웹사이트 탭(http/https)만. 브라우저 자체 화면(주소창·설정·저장된 비밀번호 화면 등)과 확장 프로그램은 숨김
//  - 막는 것: 내부 화면·파일 주소로 이동, 브라우저 끄기, 다운로드 설정 바꾸기
//  - 새 탭 만들기(newPage)는 이 브라우저의 탭으로 만들어 준다
// 다른 웹사이트가 이 통로에 붙지 못하게 Host·Origin을 확인한다 (크롬의 원격 디버깅과 같은 방식).
const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");

const WEB_URL = /^(https?:|about:blank|data:)/i;
const okUrl = (u) => u === "" || WEB_URL.test(u || "");

function create({ port, upstreamPort, logger, isTabWc, createTab, closeTab, webContents, onClients = () => {} }) {
  const upBase = `http://127.0.0.1:${upstreamPort}`;
  const getJson = (p) => new Promise((res, rej) => {
    http.get(upBase + p, (r) => { let b = ""; r.on("data", (d) => (b += d)); r.on("end", () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on("error", rej);
  });
  const wcOf = (targetId) => { try { return webContents.fromDevToolsTargetId(targetId); } catch { return null; } };
  // 페이지 대상: 이 브라우저의 탭이고, 지금 주소가 웹 주소일 때만
  const pageOk = (info) => {
    const wc = wcOf(info.targetId);
    return !!(wc && !wc.isDestroyed() && isTabWc(wc) && okUrl(wc.getURL()) && okUrl(info.url));
  };
  const clients = new Set();
  const report = () => onClients(clients.size);

  const server = http.createServer(async (req, res) => {
    const host = String(req.headers.host || "");
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) { res.writeHead(403); return res.end("forbidden host"); }
    const p = (req.url || "/").split("?")[0].replace(/\/+$/, "") || "/";
    try {
      if (p === "/json/version") {
        const v = await getJson("/json/version");
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ Browser: v.Browser, "Protocol-Version": v["Protocol-Version"], "User-Agent": v["User-Agent"], "V8-Version": v["V8-Version"], webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/browser/naver-claude` }));
      }
      if (p === "/json" || p === "/json/list") {
        const list = (await getJson("/json/list")).filter((t) => t.type === "page" && pageOk({ targetId: t.id, url: t.url }))
          .map((t) => ({ id: t.id, type: t.type, title: t.title, url: t.url }));
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(list));
      }
      res.writeHead(404); res.end("not found");
    } catch (e) { res.writeHead(503); res.end("브라우저 조종 통로에 연결하지 못했습니다: " + e.message); }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 * 1024 });
  server.on("upgrade", (req, socket, head) => {
    const host = String(req.headers.host || "");
    if (req.headers.origin || (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || !/^\/devtools\/browser\//.test(req.url || "")) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n"); return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => session(ws));
  });

  async function session(client) {
    // 연결하자마자 Playwright가 보내는 첫 메시지를 놓치지 않게, 준비될 때까지 모아 둔다
    const early = []; const keep = (d) => early.push(d);
    client.on("message", keep);
    let up;
    try { const v = await getJson("/json/version"); up = new WebSocket(v.webSocketDebuggerUrl, { maxPayload: 256 * 1024 * 1024, perMessageDeflate: false }); }
    catch (e) { client.close(1011, "upstream"); return; }
    clients.add(client); report();
    const queue = []; let open = false;
    const allowed = new Map();   // sessionId → targetId (Playwright에게 보인 것)
    const parentOf = new Map();  // sessionId → 부모 sessionId
    const blocked = new Set();   // 숨긴 sessionId
    const targets = new Map();   // targetId → targetInfo (전체)
    const clientReq = new Map(); // 요청 id → method
    let discover = false, autoAttach = false;
    let iid = 1e9; const waits = new Map();
    const toUp = (m) => { const s = JSON.stringify(m); open ? up.send(s) : queue.push(s); };
    const toClient = (m) => { if (client.readyState === 1) client.send(JSON.stringify(m)); };
    const inner = (method, params = {}, sessionId) => new Promise((res) => { const id = ++iid; waits.set(id, res); toUp(sessionId ? { id, method, params, sessionId } : { id, method, params }); });
    const reply = (m, result) => toClient(m.sessionId ? { id: m.id, result, sessionId: m.sessionId } : { id: m.id, result });
    const refuse = (m, why) => toClient(m.sessionId ? { id: m.id, error: { code: -32000, message: why }, sessionId: m.sessionId } : { id: m.id, error: { code: -32000, message: why } });
    const sidOfTarget = (tid) => { for (const [s, t] of allowed) if (t === tid) return s; return null; };
    const infoOk = (info, parentSid) => {
      if (info.type === "page") return pageOk(info);
      if (["iframe", "worker", "service_worker", "shared_worker"].includes(info.type)) return okUrl(info.url) && (!parentSid || allowed.has(parentSid)) && !/^(file|chrome|chrome-extension|devtools):/i.test(info.url || "");
      return false;
    };
    const hide = (sid, parentSid, waiting) => {
      blocked.add(sid);
      if (waiting) inner("Runtime.runIfWaitingForDebugger", {}, sid);
      inner("Target.detachFromTarget", { sessionId: sid }, parentSid);
    };
    const kick = (tid) => { // 보이던 탭이 내부 화면으로 바뀜 → Playwright에서 떼어 냄
      const sid = sidOfTarget(tid); if (!sid) return;
      allowed.delete(sid); blocked.add(sid); hiddenPages.add(tid);
      const p = parentOf.get(sid);
      toClient(p ? { method: "Target.detachedFromTarget", params: { sessionId: sid, targetId: tid }, sessionId: p } : { method: "Target.detachedFromTarget", params: { sessionId: sid, targetId: tid } });
      inner("Target.detachFromTarget", { sessionId: sid }, p);
    };
    const attaching = new Set();
    const ours = new Set(); // Playwright가 만든 새 탭 (빈 페이지로 시작하므로 기다리지 않는다)
    const hiddenPages = new Set(); // 내부 화면이라 숨긴 탭 (웹 주소로 바뀌면 다시 보여 준다)
    const tryExpose = (info) => { // 내부 화면이던 탭이 웹 주소로 바뀜 → Playwright에게 보여 줌
      if (!autoAttach || info.type !== "page" || !hiddenPages.has(info.targetId) || sidOfTarget(info.targetId) || attaching.has(info.targetId) || !pageOk(info)) return;
      hiddenPages.delete(info.targetId); attaching.add(info.targetId);
      inner("Target.attachToTarget", { targetId: info.targetId, flatten: true }).finally(() => attaching.delete(info.targetId));
    };

    async function onAttached(m) {
      const { sessionId: sid, targetInfo: info, waitingForDebugger } = m.params;
      parentOf.set(sid, m.sessionId);
      targets.set(info.targetId, info);
      // 막 만들어진 탭은 주소가 아직 비어 있다: 어떤 화면을 여는지 잠깐 보고 정한다
      if (info.type === "page" && (!info.url || info.url === "about:blank")) {
        const wc = wcOf(info.targetId);
        if (wc && isTabWc(wc) && !ours.has(wc.id)) for (let i = 0; i < 15 && !wc.isDestroyed() && !wc.getURL(); i++) await new Promise((r) => setTimeout(r, 100));
      }
      if (DBG) { const wc = wcOf(info.targetId); console.log("ATTACH?", info.type, JSON.stringify(info.url), "wc:", !!wc, wc && isTabWc(wc), wc && JSON.stringify(wc.getURL()), "ok:", infoOk(info, m.sessionId)); }
      if (infoOk(info, m.sessionId)) { allowed.set(sid, info.targetId); toClient(m); }
      else { if (info.type === "page" && !m.sessionId) { const wc = wcOf(info.targetId); if (wc && isTabWc(wc)) hiddenPages.add(info.targetId); } hide(sid, m.sessionId, waitingForDebugger); }
    }

    up.on("open", () => { open = true; for (const s of queue.splice(0)) up.send(s); });
    inner("Target.setDiscoverTargets", { discover: true });
    const DBG = process.env.NCB_PW_DEBUG;
    up.on("message", (data) => {
      let m; try { m = JSON.parse(data); } catch { return; }
      if (DBG) console.log("UP<", m.id || "", m.method || "", m.sessionId ? m.sessionId.slice(0, 6) : "", m.params && m.params.targetInfo ? m.params.targetInfo.type + " " + m.params.targetInfo.url.slice(0, 50) : "", m.error ? JSON.stringify(m.error) : "");
      if (m.id >= 1e9) { const w = waits.get(m.id); waits.delete(m.id); if (w) w(m); return; }
      if (m.sessionId && blocked.has(m.sessionId)) return;
      if (m.id != null) {
        const method = clientReq.get(m.id); clientReq.delete(m.id);
        if (method === "Target.getTargets" && m.result) m.result.targetInfos = (m.result.targetInfos || []).filter((t) => infoOk(t));
        return toClient(m);
      }
      switch (m.method) {
        case "Target.attachedToTarget": onAttached(m); return;
        case "Target.detachedFromTarget": {
          const sid = m.params.sessionId;
          if (blocked.has(sid)) { blocked.delete(sid); return; }
          allowed.delete(sid); parentOf.delete(sid); return toClient(m);
        }
        case "Target.targetCreated": case "Target.targetInfoChanged": {
          const info = m.params.targetInfo; targets.set(info.targetId, info);
          if (m.method === "Target.targetInfoChanged") {
            if (sidOfTarget(info.targetId) && info.type === "page" && !pageOk(info)) kick(info.targetId);
            else tryExpose(info);
          }
          if (!m.sessionId && !discover) return;
          return infoOk(info) ? toClient(m) : undefined;
        }
        case "Target.targetDestroyed": { const ok = targets.has(m.params.targetId) && infoOk(targets.get(m.params.targetId) || {}); targets.delete(m.params.targetId); if (!m.sessionId && !discover) return; return ok ? toClient(m) : undefined; }
        default: return toClient(m);
      }
    });

    const onClient = async (data) => {
      let m; try { m = JSON.parse(data); } catch { return; }
      if (DBG) console.log("CL>", m.id, m.method, m.sessionId ? m.sessionId.slice(0, 6) : "");
      if (m.sessionId && !allowed.has(m.sessionId)) return refuse(m, "이 대상은 Playwright에 보이지 않습니다 (브라우저 자체 화면)");
      const p = m.params || {};
      switch (m.method) {
        case "Browser.close": case "Browser.crash": case "Browser.crashGpuProcess": return reply(m, {}); // 연결만 끊음 (브라우저는 끄지 않음)
        case "Browser.setDownloadBehavior": return reply(m, {}); // 사용자의 다운로드 폴더 설정을 바꾸지 않음
        case "Target.attachToBrowserTarget": case "Target.exposeDevToolsProtocol": case "Target.sendMessageToTarget": case "Target.setRemoteLocations": case "Target.createBrowserContext": case "Target.disposeBrowserContext": case "Browser.executeBrowserCommand":
          return refuse(m, "이 브라우저에서는 지원하지 않는 기능입니다 (" + m.method + ")");
        case "Target.setDiscoverTargets":
          if (!m.sessionId) { discover = !!p.discover; reply(m, {}); if (discover) for (const info of targets.values()) if (infoOk(info)) toClient({ method: "Target.targetCreated", params: { targetInfo: info } }); return; }
          break;
        case "Target.setAutoAttach": if (!m.sessionId) autoAttach = !!p.autoAttach; break;
        case "Target.attachToTarget": case "Target.activateTarget": case "Target.getTargetInfo": {
          const info = targets.get(p.targetId);
          if (p.targetId && !(info && infoOk(info))) return refuse(m, "이 대상은 Playwright에 보이지 않습니다");
          break;
        }
        case "Target.closeTarget": {
          const wc = wcOf(p.targetId);
          if (!wc || !isTabWc(wc)) return refuse(m, "이 대상은 닫을 수 없습니다");
          closeTab(wc); return reply(m, { success: true });
        }
        case "Target.createTarget": {
          if (!okUrl(p.url || "about:blank")) return refuse(m, "웹 주소(http/https)만 열 수 있습니다");
          try {
            const wc = await createTab(p.url || "about:blank", { background: !!p.background, newWindow: !!p.newWindow });
            ours.add(wc.id);
            for (let i = 0; i < 50; i++) {
              const r = await inner("Target.getTargets");
              const t = ((r.result && r.result.targetInfos) || []).find((x) => x.type === "page" && wcOf(x.targetId) === wc);
              if (DBG) console.log("CREATE look", i, wc.id, wc.isDestroyed(), JSON.stringify(((r.result && r.result.targetInfos) || []).filter((x) => x.type === "page").map((x) => [x.url.slice(0, 30), wcOf(x.targetId) && wcOf(x.targetId).id])));
              if (t) { // 크롬처럼: 새 탭이 Playwright에 붙은 뒤에 대답한다
                for (let j = 0; j < 40 && autoAttach && !sidOfTarget(t.targetId); j++) await new Promise((res) => setTimeout(res, 50));
                return reply(m, { targetId: t.targetId });
              }
              await new Promise((res) => setTimeout(res, 100));
            }
            return refuse(m, "새 탭을 찾지 못했습니다");
          } catch (e) { return refuse(m, "새 탭을 만들지 못했습니다: " + e.message); }
        }
        case "Page.navigate": case "Page.navigateToHistoryEntry":
          if (m.method === "Page.navigate" && !okUrl(p.url)) return refuse(m, "웹 주소(http/https)만 열 수 있습니다. 브라우저 자체 화면·파일은 열 수 없습니다");
          break;
      }
      if (m.id != null) clientReq.set(m.id, m.method);
      toUp(m);
    };
    client.off("message", keep);
    client.on("message", onClient);
    for (const d of early.splice(0)) onClient(d);

    const end = () => { clients.delete(client); report(); try { up.close(); } catch {} try { client.close(); } catch {} };
    client.on("close", end); client.on("error", end);
    up.on("close", end); up.on("error", (e) => { logger && logger.log("WARN", "Playwright 통로 오류:", e.message); end(); });
  }

  let listening = false;
  server.on("error", (e) => logger && logger.log("ERROR", `Playwright 통로를 열지 못함 (포트 ${port}):`, e.message));
  server.listen(port, "127.0.0.1", () => { listening = true; logger && logger.log("INFO", `Playwright 통로 열림: http://127.0.0.1:${port}`); });
  return { endpoint: `http://127.0.0.1:${port}`, clients: () => clients.size, listening: () => listening, close: () => { for (const c of clients) try { c.close(); } catch {} server.close(); } };
}

module.exports = { create };
