// Cloudflare Pages Function: /api/notes — ghi chú dùng chung giữa các thiết bị.
// Cần header X-Admin-Password cho mọi thao tác (ghi chú có thể là nội dung riêng tư).
// GET -> {items:[{id,t,at,dev}], rev}   POST {t, dev} -> thêm   DELETE ?id= -> xóa (id=all: xóa hết)
import { requireAdmin } from "../../server/auth.js";
const KEY = "notes_v1";
const MAX = 100;
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function read(env) {
  try { const d = JSON.parse((await env.STORE.get(KEY)) || "null"); if (d && Array.isArray(d.items)) return d; } catch {}
  return { items: [], rev: 0 };
}

export async function onRequest({ request, env }) {
  if (!env.STORE) return json({ error: "no_store" }, 503);
  const deny = await requireAdmin(request, env); if (deny) return deny;
  const d = await read(env);
  if (request.method === "GET") return json(d);
  if (request.method === "POST") {
    let b; try { b = await request.json(); } catch { return json({ error: "bad_json" }, 400); }
    const t = String(b.t || "").slice(0, 20000);
    if (!t.trim()) return json({ error: "empty" }, 400);
    d.items.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t, at: Math.floor(Date.now() / 1000), dev: String(b.dev || "").slice(0, 20) });
    d.items = d.items.slice(0, MAX); d.rev = Date.now();
    await env.STORE.put(KEY, JSON.stringify(d));
    return json(d);
  }
  if (request.method === "DELETE") {
    const id = new URL(request.url).searchParams.get("id") || "";
    d.items = id === "all" ? [] : d.items.filter(x => x.id !== id); d.rev = Date.now();
    await env.STORE.put(KEY, JSON.stringify(d));
    return json(d);
  }
  return json({ error: "method" }, 405);
}
