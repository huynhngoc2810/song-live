// Cloudflare Pages Function: /api/twitch
// Trả về trạng thái live + video phát lại mới nhất của các kênh Twitch trên trang.
// Dữ liệu được lưu tạm trong KV (STORE): live làm mới mỗi ~4 phút, video mỗi 6 tiếng.
// Cần secrets: TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET.

// Kênh Twitch có sẵn trong index.html. Kênh bạn tự thêm (lưu trên cloud) được thêm tự động.
const BUILTIN = ["alicopter", "antilipsi", "clap_clap_city", "eisukelol", "jayden", "kevduz", "meowdekaiser_", "mordeontop", "muckfordekaiser", "rabblelol", "snkarma", "solarbacca", "themissingward", "xthexneax", "zedking", "spencer_tft", "frodan", "k3soju", "setsuko", "dishsoap", "robivankenob", "wasianiverson", "nattynattlol", "agurin", "thebausffs", "lol_nemesis", "azzapp"];
const LIVE_TTL = 240;       // giây
const VOD_TTL = 6 * 3600;   // giây
const CACHE_KEY = "tw_cache_v1";

const json = (o, s = 200, maxAge = 60) => new Response(JSON.stringify(o), {
  status: s, headers: { "content-type": "application/json", "cache-control": `public, max-age=${maxAge}` },
});

async function getToken(env, force) {
  if (!force) {
    const c = await env.STORE.get("tw_token", "json");
    if (c && c.exp > Date.now() / 1000 + 300) return c.t;
  }
  const r = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.TWITCH_CLIENT_ID, client_secret: env.TWITCH_CLIENT_SECRET, grant_type: "client_credentials" }),
  });
  if (!r.ok) throw new Error("token " + r.status);
  const j = await r.json();
  const exp = Math.floor(Date.now() / 1000) + (j.expires_in || 3600);
  await env.STORE.put("tw_token", JSON.stringify({ t: j.access_token, exp }), { expirationTtl: Math.max(60, (j.expires_in || 3600) - 60) });
  return j.access_token;
}

async function helix(env, tok, path) {
  const r = await fetch("https://api.twitch.tv/helix/" + path, {
    headers: { "Client-Id": env.TWITCH_CLIENT_ID, Authorization: "Bearer " + tok },
  });
  if (r.status === 401) { const e = new Error("unauth"); e.unauth = true; throw e; }
  if (!r.ok) throw new Error("helix " + r.status);
  return (await r.json()).data || [];
}

function durH(s) { // "3h31m11s" -> giây
  const m = /(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/.exec(s || "");
  return (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0));
}

async function allowedLogins(env) {
  const set = new Set(BUILTIN);
  try {
    const custom = JSON.parse((await env.STORE.get("custom_channels_v1")) || "[]");
    for (const c of custom) if (c && c.plat === "tw" && /^[a-z0-9_]{2,25}$/i.test(c.ch || "")) set.add(c.ch.toLowerCase());
  } catch {}
  return [...set].slice(0, 100);
}

async function refresh(env, cache, logins, now) {
  const needLive = !cache.liveAt || now - cache.liveAt > LIVE_TTL;
  const needVods = logins.filter(l => !cache.vods[l] || now - cache.vods[l].at > VOD_TTL);
  if (!needLive && !needVods.length) return false;

  let tok = await getToken(env, false);
  const run = async fn => { try { return await fn(tok); } catch (e) { if (!e.unauth) throw e; tok = await getToken(env, true); return fn(tok); } };

  if (needLive) {
    const qs = logins.map(l => "user_login=" + encodeURIComponent(l)).join("&");
    const streams = await run(t => helix(env, t, "streams?first=100&" + qs));
    const live = {};
    for (const s of streams) live[s.user_login.toLowerCase()] = { t: s.title, s: Date.parse(s.started_at) / 1000, v: s.viewer_count, g: s.game_name };
    cache.live = live; cache.liveAt = now;
  }
  if (needVods.length) {
    const missing = needVods.filter(l => !cache.ids[l]);
    if (missing.length) {
      const users = await run(t => helix(env, t, "users?" + missing.map(l => "login=" + encodeURIComponent(l)).join("&")));
      for (const u of users) cache.ids[u.login.toLowerCase()] = u.id;
    }
    await Promise.all(needVods.map(async l => {
      const id = cache.ids[l];
      if (!id) { cache.vods[l] = { at: now, list: [] }; return; }
      const vids = await run(t => helix(env, t, "videos?type=archive&first=15&user_id=" + id));
      cache.vods[l] = { at: now, list: vids.map(v => ({ id: v.id, t: v.title, s: Date.parse(v.created_at) / 1000, d: durH(v.duration) })) };
    }));
  }
  return true;
}

export async function onRequestGet({ env }) {
  if (!env.STORE) return json({ error: "no_store" }, 503, 0);
  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) return json({ error: "no_twitch_keys" }, 503, 0);
  const now = Math.floor(Date.now() / 1000);
  const cache = (await env.STORE.get(CACHE_KEY, "json")) || {};
  cache.vods = cache.vods || {}; cache.ids = cache.ids || {}; cache.live = cache.live || {};
  const logins = await allowedLogins(env);
  let error = null;
  try {
    if (await refresh(env, cache, logins, now)) await env.STORE.put(CACHE_KEY, JSON.stringify(cache));
  } catch (e) { error = String(e.message || e); }
  const vods = {};
  for (const l of logins) if (cache.vods[l]) vods[l] = cache.vods[l].list;
  return json({ at: now, liveAt: cache.liveAt || 0, live: cache.live, vods, error }, 200, 60);
}
