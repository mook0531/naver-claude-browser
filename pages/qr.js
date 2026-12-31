(async () => { const d = await api.call("qrData"); if (!d) return; $("img").src = d.dataUrl; $("u").textContent = d.url; })();
$("copy").onclick = async () => { await api.call("qrCopy"); $("copy").textContent = "복사됨 ✓"; };
$("save").onclick = async () => { const f = await api.call("qrSave"); if (f) $("save").textContent = "저장됨 ✓"; };
$("close").onclick = () => window.close();
