/* Cloudflare Pages Function：情侣网站的共享数据（KV 版）
   GET  /api/records              -> { records: {...} }
   GET  /api/records?backup=1     -> { history: [{at, counts}] }  最近 5 次快照
   GET  /api/records?backup=<i>   -> { at, records }              取第 i 份快照（0 = 最近一次）
   POST /api/records              -> 只覆盖提交上来的组；没提交的组保持原样；写前自动存快照
   绑定：Pages 项目里 KV 变量名 LOVE_KV */

const GROUPS = ['anniversaries', 'wishes', 'diary', 'questions', 'mail', 'firsts', 'food'];
const HISTORY_MAX = 5;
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
  const kv = context.env.LOVE_KV;
  if (!kv) return json({error: 'kv_not_bound'}, 500);

  if (context.request.method === 'GET') {
    const url = new URL(context.request.url);
    const backup = url.searchParams.get('backup');
    if (backup !== null) {
      const history = await readHistory(kv);
      if (backup === '1' || backup === '') {
        return json({history: history.map(item => ({at: item && item.at, counts: countsOf(item && item.records)}))});
      }
      const index = Number(backup);
      const item = Number.isInteger(index) && index >= 0 ? history[index] : null;
      if (!item) return json({error: 'backup_not_found'}, 404);
      return json({at: item.at, records: item.records});
    }
    const raw = await kv.get('records');
    return json({records: parseRecords(raw)});
  }

  if (context.request.method === 'POST' || context.request.method === 'PUT') {
    const text = await context.request.text();
    if (text.length > 500000) return json({error: 'too_large'}, 413);
    let body;
    try { body = JSON.parse(text); } catch (e) { return json({error: 'bad_json'}, 400); }
    if (!body || typeof body !== 'object') return json({error: 'bad_json'}, 400);

    if (body.restore !== undefined || body.restoreIndex !== undefined) {
      const history = await readHistory(kv);
      const index = Number(body.restoreIndex !== undefined ? body.restoreIndex : body.restore);
      const item = Number.isInteger(index) && index >= 0 ? history[index] : null;
      if (!item || !item.records) return json({error: 'backup_not_found'}, 404);
      await kv.put('records', JSON.stringify(item.records));
      return json({ok: true, restored: item.at, counts: countsOf(item.records)});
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
    return json({ok: true, updated, counts: countsOf(out)});
  }

  return json({method_not_allowed: true}, 405);
}
