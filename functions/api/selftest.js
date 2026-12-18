// TẠM THỜI: thử Whisper + dịch với một tệp âm thanh mẫu cố định. Sẽ xóa sau khi thử xong.
import { transcribe, SYS, llmText } from "../../server/stt.js";
export async function onRequestGet({ env, request }) {
  const out = {};
  try {
    const a = await env.ASSETS.fetch(new URL("/test/t.webm", request.url));
    const buf = await a.arrayBuffer(); out.bytes = buf.byteLength;
    let t = Date.now(); const w = await transcribe(env, buf, "auto"); out.stt = { ms: Date.now() - t, ...w };
    const text = w.text || "I am going to gank bot lane now, then we take dragon.";
    for (const m of ["@cf/google/gemma-4-26b-a4b-it", "@cf/zai-org/glm-4.7-flash", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"]) {
      try { t = Date.now(); const r = await env.AI.run(m, { messages: [{ role: "system", content: SYS }, { role: "user", content: text }], max_tokens: 300, temperature: 0.2 });
        out[m] = { ms: Date.now() - t, text: llmText(r), raw: JSON.stringify(r).slice(0, 400) }; } catch (e) { out[m] = "ERR " + String(e.message || e).slice(0, 300); }
    }
    try { t = Date.now(); const r = await env.AI.run("@cf/meta/m2m100-1.2b", { text, source_lang: "english", target_lang: "vietnamese" }); out.m2m = { ms: Date.now() - t, raw: JSON.stringify(r).slice(0, 300) }; } catch (e) { out.m2m = "ERR " + String(e.message || e).slice(0, 300); }
  } catch (e) { out.error = String(e.message || e); }
  return new Response(JSON.stringify(out, null, 1), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
