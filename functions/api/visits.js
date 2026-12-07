/* Cloudflare Pages Function：访问记录（仅管理员可看）
   POST /api/visits  {op:'log', ...}   -> 记录一次访问（访客可调用）
   POST /api/visits  {op:'list', pass} -> 校验密码后返回最近 N 条（管理员）
   POST /api/visits  {op:'clear', pass}-> 清空
   绑定：Pages 项目里 KV 变量名 LOVE_KV
   存储：KV key = 'visits'，最多保留 500 条 */

const ADMIN_HASH = 'c3ab7dba073ee304c27fe5f805831d30528988ede12d73269bd88029aaa84319';
const MAX_ENTRIES = 500;
const DEDUPE_MS = 60 * 1000;
const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store'
};

function json(body, status) {
  return new Response(JSON.stringify(body), {status: status || 200, headers: HEADERS});
}

function clip(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

async function readList(kv) {
  const raw = await kv.get('visits');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

export async function onRequest(context) {
  const kv = context.env.LOVE_KV;
  if (!kv) return json({error: 'kv_not_bound'}, 500);

  if (context.request.method !== 'POST') return json({error: 'method_not_allowed'}, 405);

  const text = await context.request.text();
  if (text.length > 8000) return json({error: 'too_large'}, 413);
  let body;
  try { body = JSON.parse(text); } catch (error) { return json({error: 'bad_json'}, 400); }
  if (!body || typeof body !== 'object') return json({error: 'bad_json'}, 400);

  const op = clip(body.op, 16) || 'log';

  if (op === 'log') {
    const list = await readList(kv);
    const ip = clip(context.request.headers.get('CF-Connecting-IP') || context.request.headers.get('X-Forwarded-For') || '', 64) || '未知';
    const ua = clip(context.request.headers.get('User-Agent') || '', 200);
    const now = Date.now();
    const last = list[0];
    const duplicate = last && last.ip === ip && last.ua === ua && now - Date.parse(last.t || 0) < DEDUPE_MS;
    if (duplicate) return json({ok: true, skipped: 'duplicate'});

    const cf = context.request.cf || {};
    const entry = {
      t: new Date(now).toISOString(),
      ip,
      ua,
      country: clip(cf.country || '', 8),
      city: clip(cf.city || '', 40),
      region: clip(cf.region || '', 40),
      colo: clip(cf.colo || '', 8),
      path: clip(body.path || '/', 120),
      screen: clip(body.screen || '', 20),
      tz: clip(body.tz || '', 40),
      referer: clip(context.request.headers.get('Referer') || '', 120)
    };
    list.unshift(entry);
    const trimmed = list.slice(0, MAX_ENTRIES);
    try { await kv.put('visits', JSON.stringify(trimmed)); } catch (error) {
      return json({error: 'kv_write_failed'}, 500);
    }
    return json({ok: true, total: trimmed.length});
  }

  const pass = clip(body.pass, 200);
  const allowed = pass && (await sha256(pass)) === ADMIN_HASH;
  if (!allowed) return json({error: 'forbidden'}, 403);

  if (op === 'list') {
    const list = await readList(kv);
    return json({ok: true, visits: list.slice(0, MAX_ENTRIES), total: list.length});
  }

  if (op === 'clear') {
    await kv.put('visits', '[]');
    return json({ok: true, total: 0});
  }

  return json({error: 'unknown_op'}, 400);
}
