// Chat widget relay used by client sites (see VPW_Chatbot_Setup_Instructions.md).
// Hardened 2026-11-28: https upstream, origin allowlist (log-and-allow for now),
// per-instance rate limit, size cap, timeout, no raw error text sent back.
// The old upstream (http://152.70.137.246:5678) stopped answering; port 5678 should stay firewalled.
const UPSTREAM = 'https://n8n.timloseewinstonai.xyz/webhook/vpw-chat';
const MAX_BYTES = 8000;

// Add each client's domain here when their chatbot goes live.
// Once every live client domain is listed, set BLOCK_UNKNOWN = true.
const ALLOWED_HOSTS = ['vantagepointwebdesign.us', 'www.vantagepointwebdesign.us'];
const ALLOWED_SUFFIXES = ['.vantagepointwebdesign.us', '.demovantagepointweb.us'];
const BLOCK_UNKNOWN = false;

// Per-IP limit. Counts per serverless instance, so it slows abuse but is not a hard cap.
const LIMIT = 20;
const WINDOW_MS = 60_000;
const hits = new Map();

function originHost(req) {
  const o = req.headers.origin || req.headers.referer || '';
  try { return new URL(o).hostname.toLowerCase(); } catch { return ''; }
}

function allowed(host) {
  if (!host) return false;
  return ALLOWED_HOSTS.includes(host) || ALLOWED_SUFFIXES.some((s) => host.endsWith(s));
}

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const host = originHost(req);
  if (!allowed(host)) {
    console.warn('chat-relay unknown origin', host || '(none)');
    if (BLOCK_UNKNOWN) return res.status(403).json({ error: 'Not allowed' });
  }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many messages, try again in a minute' });

  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
  if (Buffer.byteLength(body) > MAX_BYTES) return res.status(413).json({ error: 'Message too long' });

  try {
    const response = await fetch(UPSTREAM, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json();
    return res.status(200).json(data);
  } catch (err) {
    console.error('chat-relay upstream error', err);
    return res.status(502).json({ error: 'Chat is unavailable right now' });
  }
}
