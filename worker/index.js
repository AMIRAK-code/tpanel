/*
 * TPanel landing — tiny Worker in front of the static assets.
 * Static assets don't answer HTTP Range requests, which Safari needs to play
 * MP4 and every browser uses for seeking. This runs only for the film files
 * (see run_worker_first in wrangler.jsonc) and turns Range requests into 206s.
 */
export default {
  async fetch(request, env) {
    const res = await env.ASSETS.fetch(request);
    const range = request.headers.get('Range');

    if (res.status !== 200 || request.method !== 'GET' || !range) {
      const out = new Response(res.body, res);
      if (res.status === 200) out.headers.set('Accept-Ranges', 'bytes');
      return out;
    }

    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!m || (m[1] === '' && m[2] === '')) return res;

    const buf = await res.arrayBuffer();
    const size = buf.byteLength;
    let start, end;
    if (m[1] === '') { // suffix range: last N bytes
      start = Math.max(0, size - Number(m[2]));
      end = size - 1;
    } else {
      start = Number(m[1]);
      end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
    }

    const headers = new Headers(res.headers);
    headers.set('Accept-Ranges', 'bytes');
    if (start >= size || start > end) {
      headers.set('Content-Range', `bytes */${size}`);
      headers.delete('Content-Length');
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
    headers.set('Content-Length', String(end - start + 1));
    return new Response(buf.slice(start, end + 1), { status: 206, headers });
  }
};
