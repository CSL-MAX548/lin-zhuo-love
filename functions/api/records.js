/* Cloudflare Pages Function：情侣网站的共享数据（KV 版）
   GET  /api/records  -> { records: {...} }
   POST /api/records  -> 覆盖保存整份数据（与原来 Pantry 的规则一致）
   绑定：Pages 项目里 KV 变量名 LOVE_KV */

const GROUPS = ['anniversaries', 'wishes', 'diary', 'questions', 'mail'];
const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store'
};

function json(body, status) {
  return new Response(JSON.stringify(body), {status: status || 200, headers: HEADERS});
}

export async function onRequest(context) {
  const kv = context.env.LOVE_KV;
  if (!kv) return json({error: 'kv_not_bound'}, 500);

  if (context.request.method === 'GET') {
    const raw = await kv.get('records');
    let records = null;
    if (raw) {
      try { records = JSON.parse(raw); } catch (e) { records = null; }
    }
    return json({records: records});
  }

  if (context.request.method === 'POST' || context.request.method === 'PUT') {
    const text = await context.request.text();
    if (text.length > 500000) return json({error: 'too_large'}, 413);
    let body;
    try { body = JSON.parse(text); } catch (e) { return json({error: 'bad_json'}, 400); }
    if (!body || typeof body !== 'object') return json({error: 'bad_json'}, 400);

    const out = {};
    for (const key of GROUPS) {
      const value = body[key];
      out[key] = Array.isArray(value)
        ? value.filter(item => item && typeof item === 'object').slice(0, 2000)
        : [];
    }
    await kv.put('records', JSON.stringify(out));
    return json({ok: true, counts: Object.fromEntries(GROUPS.map(k => [k, out[k].length]))});
  }

  return json({error: 'method_not_allowed'}, 405);
}
