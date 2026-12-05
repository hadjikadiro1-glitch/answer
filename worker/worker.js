// answer AI proxy — Cloudflare Worker
// Keeps the Anthropic API key on the server and limits usage per device.
//
// Secrets / variables (Cloudflare dashboard > Worker > Settings > Variables):
//   ANTHROPIC_API_KEY   (Secret) -- uses Anthropic when present
//   AI binding          (Workers AI binding named AI) -- free fallback when no Anthropic key;
//                       model via CF_MODEL (default below)
//   ALLOWED_ORIGINS     (optional, comma separated, e.g. https://USER.github.io)
//   DAILY_LIMIT         (optional, requests per device per day, default 30)
//   GLOBAL_DAILY_LIMIT  (optional, requests for everyone per day, default 2000)
//   FAST_MODEL / SMART_MODEL (optional model ids)
// Optional KV binding named RL: makes limits reliable across Worker instances.

const DEFAULTS = {
  FAST_MODEL: 'claude-haiku-5-5',
  SMART_MODEL: 'claude-sonnet-5-5',
  DAILY_LIMIT: 30,
  GLOBAL_DAILY_LIMIT: 2000,
  MAX_CHARS: 24000,
  MAX_TOKENS: 1800,
  CF_MODEL: '@cf/google/gemma-4-26b-a4b-it',
};
const BASE_ORIGINS = ['http://localhost', 'https://localhost', 'capacitor://localhost'];
const memory = new Map(); // fallback counters when no KV is bound

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };

function corsHeaders(origin, allowed) {
  const h = {
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, x-client-id',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
  if (origin && allowed.includes(origin)) h['access-control-allow-origin'] = origin;
  return h;
}

function json(body, status, extra) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } });
}

async function bump(env, key, limit) {
  const ttl = 60 * 60 * 26;
  let n;
  if (env.RL) {
    n = parseInt((await env.RL.get(key)) || '0', 10) + 1;
    if (n <= limit) await env.RL.put(key, String(n), { expirationTtl: ttl });
  } else {
    n = (memory.get(key) || 0) + 1;
    if (n <= limit) memory.set(key, n);
    if (memory.size > 5000) memory.clear();
  }
  return n;
}

function validate(body, maxChars) {
  const turns = body && body.turns;
  if (!Array.isArray(turns) || turns.length < 1 || turns.length > 21) return null;
  let total = 0;
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    if (!t || (t.role !== 'user' && t.role !== 'assistant') || typeof t.content !== 'string' || !t.content.trim()) return null;
    if (t.role !== (i % 2 === 0 ? 'user' : 'assistant')) return null;
    total += t.content.length;
  }
  if (turns[turns.length - 1].role !== 'user' || total > maxChars) return null;
  return turns.map(t => ({ role: t.role, content: t.content }));
}

export default {
  async fetch(request, env) {
    const allowed = BASE_ORIGINS.concat(String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
    const origin = request.headers.get('origin');
    const cors = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') return json({ ok: true, service: 'answer-ai' }, 200, cors);
    if (url.pathname !== '/ask' || request.method !== 'POST') return json({ error: 'not_found' }, 404, cors);
    if (origin && !allowed.includes(origin)) return json({ error: 'origin_not_allowed' }, 403, cors);
    if (!env.ANTHROPIC_API_KEY && !env.AI) return json({ error: 'server_not_configured' }, 500, cors);

    let body;
    try { body = await request.json(); } catch (e) { return json({ error: 'bad_json' }, 400, cors); }
    const turns = validate(body, num(env.MAX_CHARS, DEFAULTS.MAX_CHARS));
    if (!turns) return json({ error: 'bad_request' }, 400, cors);

    const cid = request.headers.get('x-client-id') || '';
    const who = /^[A-Za-z0-9-]{8,64}$/.test(cid) ? 'c:' + cid : 'ip:' + (request.headers.get('cf-connecting-ip') || 'unknown');
    const day = new Date().toISOString().slice(0, 10);
    const dailyLimit = num(env.DAILY_LIMIT, DEFAULTS.DAILY_LIMIT);
    const globalLimit = num(env.GLOBAL_DAILY_LIMIT, DEFAULTS.GLOBAL_DAILY_LIMIT);
    const g = await bump(env, `g:${day}`, globalLimit);
    if (g > globalLimit) return json({ error: 'busy' }, 429, cors);
    const n = await bump(env, `${day}:${who}`, dailyLimit);
    if (n > dailyLimit) return json({ error: 'daily_limit', limit: dailyLimit }, 429, cors);

    const smart = body.tier === 'smart';
    const model = smart ? (env.SMART_MODEL || DEFAULTS.SMART_MODEL) : (env.FAST_MODEL || DEFAULTS.FAST_MODEL);
    const maxTokens = Math.min(num(body.maxTokens, DEFAULTS.MAX_TOKENS), num(env.MAX_TOKENS, DEFAULTS.MAX_TOKENS));

    if (!env.ANTHROPIC_API_KEY) {
      // Workers AI (free daily allowance, no API key)
      let out;
      try { out = await env.AI.run(env.CF_MODEL || DEFAULTS.CF_MODEL, { messages: turns, max_tokens: maxTokens }); }
      catch (e) { return json({ error: 'upstream_error', status: 0, detail: String((e && e.message) || e).slice(0, 300) }, 503, cors); }
      const text = typeof out === 'string' ? out
        : (out && (out.response || (out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || out.result && out.result.response)) || '';
      if (!text) return json({ error: 'upstream_error', status: 0, detail: 'empty: ' + JSON.stringify(out).slice(0, 250) }, 502, cors);
      const fin = out && out.choices && out.choices[0] && out.choices[0].finish_reason;
      return json({ text: String(text), truncated: fin === 'length', remaining: Math.max(0, dailyLimit - n) }, 200, cors);
    }

    let up;
    try {
      up = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: maxTokens, messages: turns }),
      });
    } catch (e) { return json({ error: 'upstream_unreachable' }, 502, cors); }
    if (!up.ok) {
      const code = up.status === 429 || up.status === 529 ? 503 : 502;
      return json({ error: 'upstream_error', status: up.status }, code, cors);
    }
    const data = await up.json();
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    return json({ text, truncated: data.stop_reason === 'max_tokens', remaining: Math.max(0, dailyLimit - n) }, 200, cors);
  },
};
