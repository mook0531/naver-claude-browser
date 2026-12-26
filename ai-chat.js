// 대화창에서 쓰는 다른 AI (ChatGPT · Gemini). 각 회사의 공식 API에 직접 보낸다 (키는 그 회사로만 감).
// 응답은 조각(스트리밍)으로 받아 onText로 넘기고, 끝나면 { text, usage: { input_tokens, output_tokens } }를 돌려준다.
const PROVIDERS = {
  openai: {
    name: "ChatGPT", keyHint: "OpenAI API 키 (sk-...)", keyUrl: "https://platform.openai.com/api-keys",
    defaults: [{ id: "gpt-5-mini", label: "GPT-5 mini · 저렴" }, { id: "gpt-5", label: "GPT-5 · 고성능" }],
    async listModels(key) {
      const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const ids = (await r.json()).data.map((m) => m.id)
        .filter((id) => /^(gpt-[45]|o\d)/.test(id) && !/audio|realtime|transcribe|tts|image|search|codex|instruct|\d{4}-\d{2}-\d{2}/.test(id));
      return ids.sort().reverse().map((id) => ({ id, label: id }));
    },
  },
  gemini: {
    name: "Gemini", keyHint: "Google AI Studio API 키 (AIza...)", keyUrl: "https://aistudio.google.com/apikey",
    defaults: [{ id: "gemini-2.5-flash", label: "Gemini 2.5 Flash · 저렴" }, { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro · 고성능" }],
    async listModels(key) {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return (await r.json()).models
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent") && /^models\/gemini-[\d.]+-(flash|pro)(-lite)?(-latest)?$/.test(m.name))
        .map((m) => ({ id: m.name.replace(/^models\//, ""), label: m.displayName || m.name }))
        .sort((a, b) => b.id.localeCompare(a.id, "en", { numeric: true }));
    },
  },
};

// 서버가 보내는 SSE(data: ...) 줄을 하나씩 처리
async function readSse(res, onData, signal) {
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "";
  for (;;) {
    if (signal.aborted) { try { await reader.cancel(); } catch {} throw Object.assign(new Error("중단했습니다."), { aborted: true }); }
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const d = line.slice(5).trim();
      if (d === "[DONE]") return;
      try { onData(JSON.parse(d)); } catch {}
    }
  }
}

async function errorText(res, who) {
  let msg = ""; try { const j = await res.json(); msg = (j.error && (j.error.message || j.error.status)) || ""; } catch {}
  if (res.status === 401 || res.status === 403) return `${who} API 키가 올바르지 않거나 권한이 없습니다 (${res.status}).`;
  if (res.status === 429) return `${who} 요청 한도 초과 또는 크레딧 부족입니다 (429). 결제/한도를 확인하세요.`;
  if (res.status === 404) return `${who}: 이 모델을 쓸 수 없습니다 (404). 다른 모델을 골라 보세요.`;
  return `${who} API 오류 ${res.status}: ${msg}`.slice(0, 400);
}

async function askOpenAI({ key, model, system, messages, onText, signal }) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", signal,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: true, stream_options: { include_usage: true }, messages: [{ role: "system", content: system }, ...messages] }),
  });
  if (!res.ok) throw new Error(await errorText(res, "ChatGPT"));
  let text = "", usage = null;
  await readSse(res, (j) => {
    const t = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
    if (t) { text += t; onText(t); }
    if (j.usage) usage = j.usage;
  }, signal);
  return { text, usage: { input_tokens: usage ? usage.prompt_tokens : 0, output_tokens: usage ? usage.completion_tokens : 0 } };
}

async function askGemini({ key, model, system, messages, onText, signal }) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
    method: "POST", signal,
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    }),
  });
  if (!res.ok) throw new Error(await errorText(res, "Gemini"));
  let text = "", usage = null, blocked = "";
  await readSse(res, (j) => {
    const c = j.candidates && j.candidates[0];
    const t = c && c.content && (c.content.parts || []).map((p) => p.text || "").join("");
    if (t) { text += t; onText(t); }
    if (c && /SAFETY|BLOCK|PROHIBITED/.test(c.finishReason || "")) blocked = c.finishReason;
    if (j.promptFeedback && j.promptFeedback.blockReason) blocked = j.promptFeedback.blockReason;
    if (j.usageMetadata) usage = j.usageMetadata;
  }, signal);
  if (!text && blocked) throw new Error(`Gemini가 이 요청에 답변하지 않았습니다 (${blocked}).`);
  return { text, usage: { input_tokens: usage ? usage.promptTokenCount || 0 : 0, output_tokens: usage ? usage.candidatesTokenCount || 0 : 0 } };
}

module.exports = { PROVIDERS, askOpenAI, askGemini };
