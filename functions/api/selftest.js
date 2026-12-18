// TẠM THỜI: so sánh các mô hình dịch. Sẽ xóa sau khi thử xong.
import { SYS, llmText } from "../../server/stt.js";
export async function onRequestGet({ env }) {
  const out = {};
  const text = "卧槽这个瑞文怎么这么强啊,兄弟们我先去打龙,等下再抓上路。";
  const base = { messages: [{ role: "system", content: SYS }, { role: "user", content: text }], max_tokens: 300, temperature: 0.2 };
  const tries = [
    ["gemma none", "@cf/google/gemma-4-26b-a4b-it", { reasoning_effort: "none" }],
    ["gemma kw", "@cf/google/gemma-4-26b-a4b-it", { chat_template_kwargs: { enable_thinking: false } }],
    ["glm kw", "@cf/zai-org/glm-4.7-flash", { chat_template_kwargs: { enable_thinking: false } }],
    ["glm none", "@cf/zai-org/glm-4.7-flash", { reasoning_effort: "none" }],
    ["llama70", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", {}],
    ["llama8", "@cf/meta/llama-3.1-8b-instruct-fast", {}],
  ];
  for (const [k, m, extra] of tries) {
    try { const t = Date.now(); const r = await env.AI.run(m, { ...base, ...extra });
      out[k] = { ms: Date.now() - t, text: llmText(r), usage: r.usage, reasoning: !!(r.choices && r.choices[0] && (r.choices[0].message.reasoning || r.choices[0].message.reasoning_content)) }; } catch (e) { out[k] = "ERR " + String(e.message || e).slice(0, 200); }
  }
  return new Response(JSON.stringify(out, null, 1), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
