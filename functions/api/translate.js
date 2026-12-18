// Cloudflare Pages Function: POST /api/translate  { text, prev? }  ->  { vi }
// Dịch một câu sang tiếng Việt cho tiện ích "Sóng Live Dịch". Cần header X-Admin-Password.
import { translate } from "../../server/stt.js";
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export async function onRequestPost({ request, env }) {
  if (!env.AI) return json({ error: "no_ai" }, 503);
  const p = request.headers.get("x-admin-password") || "";
  if (!env.ADMIN_PASSWORD || p !== env.ADMIN_PASSWORD) return json({ error: "unauthorized" }, 401);
  let b; try { b = await request.json(); } catch { return json({ error: "bad_json" }, 400); }
  const text = String(b.text || "").trim().slice(0, 600);
  if (!text) return json({ vi: "" });
  try { return json({ vi: await translate(env, text, String(b.prev || ""), !!b.fast) }); }
  catch (e) { return json({ error: "ai_failed", detail: String(e.message || e).slice(0, 200) }, 502); }
}
