// Chat widget relay used by client sites (see VPW_Chatbot_Setup_Instructions.md).
// Hardened 2026-11-28: size cap, timeout, no raw error text sent back.
// TODO(Tim): move the upstream to an https n8n host and firewall port 5678.
const UPSTREAM = 'http://152.70.137.246:5678/webhook/vpw-chat';
const MAX_BYTES = 8000;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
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
