/* VNmessenger v120 - /api/ai : optional same-site AI fallback (Gemini). Used by the app only when the Supabase AI function fails.
   Set GEMINI_API_KEY (and optionally GEMINI_API_KEY_2, GEMINI_MODEL) in Vercel / Cloudflare environment variables. Without a key it answers 501 and the app just keeps its normal behaviour.
   Web-standard Request/Response, shared by Vercel Edge and Cloudflare. Same-site browsers only (Origin must match Host). */
const J = (b, s) => new Response(JSON.stringify(b), { status: s || 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export async function handleAi(request, env) {
  env = env || {};
  const u = new URL(request.url);
  if (request.method === 'GET') return J({ ok: true, keys: [env.GEMINI_API_KEY, env.GEMINI_API_KEY_2].filter(Boolean).length, model: env.GEMINI_MODEL || 'gemini-3.6-flash' });
  if (request.method !== 'POST') return J({ ok: false, code: 'METHOD' }, 405);
  const o = request.headers.get('origin'); if (o && new URL(o).host !== u.host) return J({ ok: false, code: 'ORIGIN' }, 403);
  const keys = [env.GEMINI_API_KEY, env.GEMINI_API_KEY_2].filter(Boolean); if (!keys.length) return J({ ok: false, code: 'AI_NOT_CONFIGURED' }, 501);
  let b; try { b = await request.json(); } catch (_) { return J({ ok: false, code: 'INVALID_PROMPT' }, 400); }
  const prompt = typeof b.prompt === 'string' ? b.prompt : ''; if (!prompt || prompt.length > 16000) return J({ ok: false, code: 'INVALID_PROMPT' }, 400);
  const temperature = typeof b.temperature === 'number' && b.temperature >= 0 && b.temperature <= 1 ? b.temperature : 0.5;
  const models = [env.GEMINI_MODEL || 'gemini-3.6-flash', 'gemini-3.5-flash'];
  let last = 'AI_REQUEST_FAILED';
  for (const key of keys) for (const m of models) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature, maxOutputTokens: 4096 } }), signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
      if (r.status === 429) { last = 'AI_RATE_LIMITED'; continue; } /* v144: each upstream attempt is capped at 15 s so a hung provider cannot stall the whole answer */ if (!r.ok) { last = 'HTTP' + r.status; continue; }
      const j = await r.json(), t = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('').trim();
      if (t) return J({ ok: true, text: t });
      last = 'AI_EMPTY_RESPONSE';
    } catch (_) { last = 'NETWORK'; }
  }
  return J({ ok: false, code: last }, 502);
}
