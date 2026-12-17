// Cloudflare Pages Function: /api/channels
// GET: public, returns the list. POST/DELETE: needs header X-Admin-Password.
const KEY = "custom_channels_v1";
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

function clean(x) {
  if (!x || typeof x.name !== "string" || !x.name.trim()) return null;
  if (x.plat !== "tw" && x.plat !== "yt") return null;
  const lanes = ["top", "jungle", "mid", "adc", "support", "other"];
  const ch = typeof x.ch === "string" ? x.ch : "";
  if (ch && !/^[A-Za-z0-9_-]{2,40}$/.test(ch)) return null;
  const vids = (Array.isArray(x.vids) ? x.vids : [])
    .filter(v => v && typeof v.id === "string" && /^[A-Za-z0-9_-]{6,20}$/.test(v.id))
    .slice(0, 60).map(v => ({ id: v.id, t: String(v.t || "").slice(0, 120) }));
  if (!ch && !vids.length) return null;
  return {
    name: x.name.trim().slice(0, 60),
    lane: lanes.includes(x.lane) ? x.lane : "other",
    plat: x.plat, ch,
    tags: (Array.isArray(x.tags) ? x.tags : []).slice(0, 8).map(t => String(t).slice(0, 30)),
    desc: String(x.desc || "").slice(0, 600),
    vids,
  };
}

async function read(env) {
  const raw = await env.STORE.get(KEY);
  try { const a = JSON.parse(raw || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function authed(req, env) {
  const p = req.headers.get("x-admin-password") || "";
  return !!env.ADMIN_PASSWORD && p.length === env.ADMIN_PASSWORD.length && p === env.ADMIN_PASSWORD;
}

export async function onRequest({ request, env }) {
  if (!env.STORE) return json({ error: "no_store" }, 503);
  if (request.method === "GET") return json(await read(env));
  if (!env.ADMIN_PASSWORD) return json({ error: "no_password" }, 503);
  if (!authed(request, env)) return json({ error: "unauthorized" }, 401);
  const list = await read(env);
  if (request.method === "POST") {
    let body; try { body = await request.json(); } catch { return json({ error: "bad_json" }, 400); }
    const items = (Array.isArray(body) ? body : [body]).map(clean);
    if (items.some(i => !i)) return json({ error: "invalid" }, 400);
    for (const it of items) {
      if (list.some(c => c.name.toLowerCase() === it.name.toLowerCase())) continue;
      list.push(it);
    }
    if (list.length > 200) return json({ error: "too_many" }, 400);
    await env.STORE.put(KEY, JSON.stringify(list));
    return json(list);
  }
  if (request.method === "PUT") {
    const old = new URL(request.url).searchParams.get("name") || "";
    let body; try { body = await request.json(); } catch { return json({ error: "bad_json" }, 400); }
    const it = clean(body);
    const i = list.findIndex(c => c.name === old);
    if (!it || i < 0) return json({ error: "invalid" }, 400);
    if (list.some((c, k) => k !== i && c.name.toLowerCase() === it.name.toLowerCase())) return json({ error: "duplicate" }, 400);
    list[i] = it;
    await env.STORE.put(KEY, JSON.stringify(list));
    return json(list);
  }
  if (request.method === "DELETE") {
    const name = new URL(request.url).searchParams.get("name") || "";
    const next = list.filter(c => c.name !== name);
    await env.STORE.put(KEY, JSON.stringify(next));
    return json(next);
  }
  return json({ error: "method" }, 405);
}
