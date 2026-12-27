// Cloudflare Pages Function: POST /api
const TYPES = ['success', 'pccsuccess', 'visa', 'pcc', 'info'];
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const sha256 = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s))));
const same = async (a, b) => { const x = await sha256(a), y = await sha256(b); return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0; };
const b64 = s => { let t = ''; for (const c of new TextEncoder().encode(s)) t += String.fromCharCode(c); return btoa(t); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
const keyOf = p => p.id || [p.date, p.title, p.image].join('|');

export async function onRequestPost({ request, env }) {
  try {
    if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || !env.GITHUB_TOKEN || !env.GITHUB_REPO)
      return reply({ error: 'Cloudflare-এ setup বাকি আছে (৪টা secret)' }, 500);
    const q = await request.json();
    const okE = await same(String(q.email || '').trim().toLowerCase(), env.ADMIN_EMAIL.trim().toLowerCase());
    const okP = await same(q.password || '', env.ADMIN_PASSWORD);
    if (!okE || !okP) { await new Promise(r => setTimeout(r, 1500)); return reply({ error: 'Email বা password ভুল' }, 401); }

    const branch = env.GITHUB_BRANCH || 'main';
    const gh = async (path, method = 'GET', body) => {
      const url = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}` + (method === 'GET' ? `?ref=${branch}` : '');
      const r = await fetch(url, { method, headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'lw-admin' }, body: body && JSON.stringify({ ...body, branch }) });
      if (!r.ok) { const e = new Error('GitHub ' + r.status); e.status = r.status; throw e; }
      return r.json();
    };

    if (q.action === 'image') {
      if (!String(q.image || '').startsWith('data:image/jpeg;base64,')) return reply({ error: 'ছবিটা নেওয়া যায়নি' }, 400);
      const path = `images/${crypto.randomUUID()}.jpg`;
      await gh(path, 'PUT', { message: '[skip ci] Add image', content: q.image.split(',')[1] });
      return reply({ path });
    }

    let data = {}, sha;
    try {
      const f = await gh('data.js');
      sha = f.sha;
      data = JSON.parse(unb64(f.content).replace(/^\s*window\.LW=/, '').replace(/;\s*$/, ''));
    } catch (e) { if (e.status !== 404) throw e; }
    data.posts = (data.posts || []).map(p => ({ ...p, id: keyOf(p) }));
    data.intake ||= [];
    let removed;

    if (q.action === 'add') {
      const p = q.post || {};
      if (!TYPES.includes(p.type) || !String(p.title || '').trim()) return reply({ error: 'শিরোনাম দিন' }, 400);
      let image = '';
      if (p.image) {
        if (!p.image.startsWith('data:image/jpeg;base64,')) return reply({ error: 'ছবিটা নেওয়া যায়নি' }, 400);
        image = `images/${crypto.randomUUID()}.jpg`;
        await gh(image, 'PUT', { message: 'Add image', content: p.image.split(',')[1] });
      }
      data.posts.unshift({ id: crypto.randomUUID(), type: p.type, title: String(p.title).trim(), text: String(p.text || '').trim(),
        date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }), image });
    } else if (q.action === 'delete') {
      removed = data.posts.find(p => p.id === q.id);
      data.posts = data.posts.filter(p => p.id !== q.id);
    } else if (q.action === 'intake') {
      data.intake = (q.intake || []).map(i => ({ name: String(i.name || '').trim(), start: String(i.start || ''), end: String(i.end || ''), note: String(i.note || '').trim() })).filter(i => i.name);
    } else if (q.action === 'count') {
      const c = String(q.count || '');
      if (c && !/^[1-9]\d{0,5}$/.test(c)) return reply({ error: 'সঠিক সংখ্যা দিন' }, 400);
      if (c) data.count = c; else delete data.count;
    } else if (q.action === 'service') {
      const s = q.svc, t = JSON.stringify(s || {});
      // chobi alada file-e thake, na hole data.js onek boro hoye jabe
      if (!Array.isArray(s?.pcc?.slots) || !Array.isArray(s?.intakes) || t.includes('data:image') || t.length > 500000) return reply({ error: 'Service data ঠিক নেই' }, 400);
      data.svc = s;
    } else if (q.action !== 'load') return reply({ error: 'Unknown action' }, 400);

    if (q.action !== 'load')
      await gh('data.js', 'PUT', { message: 'Update site content', content: b64('window.LW=' + JSON.stringify(data) + ';\n'), sha });

    // deleted post-er chobi-o muche dei
    if (removed && /^images\/[\w-]+\.jpg$/.test(removed.image) && !JSON.stringify([data.posts, data.img, data.svc]).includes(removed.image)) {
      try { const f = await gh(removed.image); await gh(removed.image, 'DELETE', { message: 'Delete image', sha: f.sha }); } catch {}
    }
    return reply({ posts: data.posts, intake: data.intake, svc: data.svc || null, count: data.count || '' });
  } catch (e) {
    return reply({ error: 'হয়নি: ' + e.message }, 502);
  }
}
