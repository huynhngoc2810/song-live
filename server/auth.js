// Kiểm tra mật khẩu quản trị, có khóa tạm khi đoán sai nhiều lần.
// 5 lần sai trong 15 phút từ cùng một địa chỉ IP -> khóa IP đó 15 phút.
const LIMIT = 5, WINDOW = 15 * 60, LOCK = 15 * 60;

function same(a, b) {               // so sánh không lộ thời gian
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}
const res = (o, s, extra) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...(extra || {}) } });

// Trả về null nếu đúng mật khẩu, ngược lại trả về Response lỗi.
export async function requireAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return res({ error: "no_password" }, 503);
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const key = "authfail:" + ip, now = Math.floor(Date.now() / 1000);
  let st = null;
  if (env.STORE) { try { st = JSON.parse((await env.STORE.get(key)) || "null"); } catch {} }
  if (st && st.until && st.until > now) {
    const wait = st.until - now;
    return res({ error: "locked", wait }, 429, { "retry-after": String(wait) });
  }
  const p = request.headers.get("x-admin-password") || "";
  if (same(p, env.ADMIN_PASSWORD)) {
    if (st && env.STORE) await env.STORE.delete(key);
    return null;
  }
  if (env.STORE) {
    const fresh = st && st.first && now - st.first < WINDOW;
    const n = fresh ? st.n + 1 : 1;
    const next = { n, first: fresh ? st.first : now };
    if (n >= LIMIT) next.until = now + LOCK;
    await env.STORE.put(key, JSON.stringify(next), { expirationTtl: WINDOW + LOCK });
    if (next.until) return res({ error: "locked", wait: LOCK }, 429, { "retry-after": String(LOCK) });
    return res({ error: "unauthorized", left: LIMIT - n }, 401);
  }
  return res({ error: "unauthorized" }, 401);
}
