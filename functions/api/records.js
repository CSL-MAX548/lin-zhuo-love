/* Cloudflare Pages Function：情侣网站的共享数据（KV 版）
   GET  /api/records              -> { records: {...} }
   GET  /api/records?backup=1     -> { history: [{at, counts}] }  最近 5 次快照
   GET  /api/records?backup=<i>   -> { at, records }              取第 i 份快照（0 = 最近一次）
   POST /api/records              -> 只覆盖提交上来的组；没提交的组保持原样；写前自动存快照
   绑定：Pages 项目里 KV 变量名 LOVE_KV
   跨域：允许 GitHub Pages 镜像调用 */

const GROUPS = ['anniversaries', 'wishes', 'diary', 'questions', 'mail', 'firsts', 'food'];
const HISTORY_MAX = 5;
const ALLOWED_ORIGINS = ['https://csl-max548.github.io', 'https://lin-zhuo-love.pages.dev'];
const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store'
};

function corsOf(request) {
  const origin = request.headers.get('Origin') || '';
  if (!ALLOWED_ORIGINS.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    'vary': 'Origin'
  };
}

function clip(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function countsOf(records) {
  const out = {};
  for (const key of GROUPS) out[key] = Array.isArray(records && records[key]) ? records[key].length : 0;
  return out;
}

function parseRecords(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (error) {
    return null;
  }
}

async function readHistory(kv) {
  const raw = await kv.get('records:history');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

export async function onRequest(context) {
  const cors = corsOf(context.request);
  const respond = (body, status) => new Response(JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign({}, HEADERS, cors)
  });

  if (context.request.method === 'OPTIONS') {
    return new Response(null, {status: 204, headers: Object.assign({}, HEADERS, cors)});
  }

  const kv = context.env.LOVE_KV;
  if (!kv) return respond({error: 'kv_not_bound'}, 500);

  if (context.request.method === 'GET') {
    const url = new URL(context.request.url);
    const backup = url.searchParams.get('backup');
    if (backup !== null) {
      const history = await readHistory(kv);
      if (backup === '1' || backup === '') {
        return respond({history: history.map(item => ({at: item && item.at, counts: countsOf(item && item.records)}))});
      }
      const index = Number(backup);
      const item = Number.isInteger(index) && index >= 0 ? history[index] : null;
      if (!item) return respond({error: 'backup_not_found'}, 404);
      return respond({at: item.at, records: item.records});
    }
    const raw = await kv.get('records');
    return respond({records: parseRecords(raw)});
  }

  if (context.request.method === 'POST' || context.request.method === 'PUT') {
    const text = await context.request.text();
    if (text.length > 500000) return respond({error: 'too_large'}, 413);
    let body;
    try { body = JSON.parse(text); } catch (e) { return respond({error: 'bad_json'}, 400); }
    if (!body || typeof body !== 'object') return respond({error: 'bad_json'}, 400);

    if (body.restore !== undefined || body.restoreIndex !== undefined) {
      const history = await readHistory(kv);
      const index = Number(body.restoreIndex !== undefined ? body.restoreIndex : body.restore);
      const item = Number.isInteger(index) && index >= 0 ? history[index] : null;
      if (!item || !item.records) return respond({error: 'backup_not_found'}, 404);
      await kv.put('records', JSON.stringify(item.records));
      return respond({ok: true, restored: item.at, counts: countsOf(item.records)});
    }

    const rawExisting = await kv.get('records');
    const existing = parseRecords(rawExisting) || {};

    const out = {};
    const updated = [];
    for (const key of GROUPS) {
      const incoming = body[key];
      if (Array.isArray(incoming)) {
        out[key] = incoming.filter(item => item && typeof item === 'object').slice(0, 2000);
        updated.push(key);
      } else if (Array.isArray(existing[key])) {
        out[key] = existing[key];
      } else {
        out[key] = [];
      }
    }

    /* meta：只覆盖提交上来的字段，没提交的保留原值 */
    const oldMeta = existing.meta && typeof existing.meta === 'object' ? existing.meta : {};
    const newMeta = body.meta && typeof body.meta === 'object' ? body.meta : null;
    out.meta = {
      nextMeet: newMeta && 'nextMeet' in newMeta ? clip(newMeta.nextMeet, 10) : clip(oldMeta.nextMeet, 10),
      cityA: (newMeta && 'cityA' in newMeta ? clip(newMeta.cityA, 16) : clip(oldMeta.cityA, 16)) || '嘉兴',
      cityB: (newMeta && 'cityB' in newMeta ? clip(newMeta.cityB, 16) : clip(oldMeta.cityB, 16)) || '蚌埠'
    };

    /* 写前快照：保最近 5 份，误覆盖了能用 ?backup=<i> 取回来 */
    if (rawExisting) {
      let history = await readHistory(kv);
      history.unshift({at: new Date().toISOString(), records: existing});
      if (history.length > HISTORY_MAX) history = history.slice(0, HISTORY_MAX);
      let payload = JSON.stringify(history);
      while (payload.length > 400000 && history.length > 1) {
        history = history.slice(0, history.length - 1);
        payload = JSON.stringify(history);
      }
      try { await kv.put('records:history', payload); } catch (error) {}
    }

    await kv.put('records', JSON.stringify(out));
    return respond({ok: true, updated, counts: countsOf(out)});
  }

  return respond({method_not_allowed: true}, 405);
}
