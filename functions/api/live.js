// Cloudflare Pages Function: /api/live
// Trạng thái đang live của các kênh Twitch qua DecAPI (decapi.me, không cần mã).
// Kết quả lưu tạm 5 phút trong KV để không gọi DecAPI quá nhiều (giới hạn 100 lượt/phút).

const BUILTIN = ["alicopter", "antilipsi", "clap_clap_city", "eisukelol", "jayden", "kevduz", "meowdekaiser_", "mordeontop", "muckfordekaiser", "rabblelol", "snkarma", "solarbacca", "themissingward", "xthexneax", "zedking", "spencer_tft", "frodan", "k3soju", "setsuko", "dishsoap", "robivankenob", "wasianiverson", "nattynattlol", "agurin", "thebausffs", "lol_nemesis", "azzapp"];
const TTL = 300;
const KEY = "live_cache_v1";
const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s, headers: { "content-type": "application/json", "cache-control": "public, max-age=60" },
});

async function dec(path) {
  const r = await fetch("https://decapi.me/twitch/" + path, { headers: { "user-agent": "song-live (personal viewer site)" } });
  if (!r.ok) throw new Error("decapi " + r.status);
  return (await r.text()).trim();
}

function parseUptime(txt) { // "2 hours, 5 minutes, 3 seconds" -> giây; null nếu offline
  if (/offline|not found|error/i.test(txt)) return null;
  let s = 0, hit = false;
  for (const [, n, u] of txt.matchAll(/(\d+)\s*(day|hour|minute|second)/gi)) {
    hit = true;
    s += +n * ({ day: 86400, hour: 3600, minute: 60, second: 1 })[u.toLowerCase()];
  }
  return hit ? s : null;
}

export async function onRequestGet({ env }) {
  if (!env.STORE) return json({ error: "no_store" }, 503);
  const now = Math.floor(Date.now() / 1000);
  const cache = await env.STORE.get(KEY, "json");
  if (cache && now - cache.at < TTL) return json(cache);

  const logins = new Set(BUILTIN);
  try {
    for (const c of JSON.parse((await env.STORE.get("custom_channels_v1")) || "[]"))
      if (c && c.plat === "tw" && /^[a-z0-9_]{2,25}$/i.test(c.ch || "")) logins.add(c.ch.toLowerCase());
  } catch {}
  const list = [...logins].slice(0, 40);

  const live = {};
  let errors = 0;
  const res = await Promise.allSettled(list.map(l => dec("uptime/" + l)));
  const onAir = [];
  res.forEach((r, i) => {
    if (r.status !== "fulfilled") { errors++; return; }
    const sec = parseUptime(r.value);
    if (sec !== null) onAir.push([list[i], sec]);
  });
  const detail = Math.max(0, Math.floor((48 - list.length) / 2)); // tối đa 50 lượt gọi ngoài mỗi request (gói miễn phí)
  await Promise.all(onAir.map(async ([l, sec], i) => {
    if (i >= detail) { live[l] = { t: "", s: now - sec, v: null }; return; }
    let t = "", v = null;
    try { t = await dec("title/" + l); if (/^\[?error|not found/i.test(t)) t = ""; } catch {}
    try { const n = parseInt(await dec("viewercount/" + l), 10); if (!isNaN(n)) v = n; } catch {}
    live[l] = { t, s: now - sec, v };
  }));

  const out = { at: now, live, src: "decapi", errors };
  // Nếu lỗi hết thì giữ bản cũ, không ghi đè.
  if (errors < list.length) await env.STORE.put(KEY, JSON.stringify(out));
  else if (cache) return json(cache);
  return json(out);
}
