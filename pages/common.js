// 내부 화면 공용
const api = window.browserApi;
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
let favs = {};
function favicon(u) {
  const img = el("img"); let o = ""; try { o = new URL(u).origin; } catch {}
  img.src = favs[o] || (o ? o + "/favicon.ico" : "");
  img.onerror = () => { img.replaceWith(el("span", "ico", "🌐")); };
  return img;
}
const loadFavs = async () => { try { favs = (await api.call("favicons")) || {}; } catch {} };
