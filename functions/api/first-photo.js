/* Cloudflare Pages Function：票根照片存储（KV）
   POST /api/first-photo  {"id":"xxx","data":"data:image/jpeg;base64,..."} -> {ok:true}
   GET  /api/first-photo?id=xxx -> 图片二进制
   绑定：Pages 项目里 KV 变量名 LOVE_KV */

const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store'
};
const ID_RE = /^[A-Za-z0-9_-]{6,48}$/;

function json(body, status) {
  return new Response(JSON.stringify(body), {status: status || 200, headers: HEADERS});
}

export async function onRequest(context) {
  const kv = context.env.LOVE_KV;
  if (!kv) return json({error: 'kv_not_bound'}, 500);

  const url = new URL(context.request.url);

  if (context.request.method === 'GET') {
    const id = (url.searchParams.get('id') || '').trim();
    if (!ID_RE.test(id)) return json({error: 'bad_id'}, 400);
    const buffer = await kv.get('photo:' + id, 'arrayBuffer');
    if (!buffer) return new Response('not found', {status: 404});
    return new Response(buffer, {
      headers: {
        'content-type': 'image/jpeg',
        'cache-control': 'public, max-age=31536000, immutable'
      }
    });
  }

  if (context.request.method === 'POST') {
    const text = await context.request.text();
    if (text.length > 4000000) return json({error: 'too_large'}, 413);
    let body;
    try { body = JSON.parse(text); } catch (e) { return json({error: 'bad_json'}, 400); }
    const id = String((body && body.id) || '').trim();
    if (!ID_RE.test(id)) return json({error: 'bad_id'}, 400);
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String((body && body.data) || ''));
    if (!m) return json({error: 'bad_image'}, 400);
    const bytes = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0));
    if (bytes.length > 2600000) return json({error: 'too_large'}, 413);
    await kv.put('photo:' + id, bytes.buffer);
    return json({ok: true, bytes: bytes.length});
  }

  return json({error: 'method_not_allowed'}, 405);
}
