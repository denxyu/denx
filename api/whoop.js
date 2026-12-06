// =============================================================
// WHOOP proxy (Vercel serverless function at /api/whoop).
// The browser can't hold the client secret or call WHOOP's token
// endpoint directly, so health.html POSTs here:
//   { action: 'token',   code, redirect_uri }  -> exchange login code
//   { action: 'refresh', refresh_token }       -> refresh access token
//   { action: 'data',    access_token }        -> recovery/sleep/cycle
// Requires the WHOOP_CLIENT_SECRET environment variable in Vercel.
// =============================================================
const CLIENT_ID = process.env.WHOOP_CLIENT_ID || '669986d9-21bf-417f-9114-7c6a40d0c28b';
const TOKEN_URL = 'https://api.prod.whoop.com/oauth/oauth2/token';
const API_BASE = 'https://api.prod.whoop.com/developer';

function validRedirect(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.pathname.endsWith('/health.html');
  } catch (e) { return false; }
}

async function whoopGet(path, accessToken) {
  const r = await fetch(API_BASE + path, { headers: { Authorization: 'Bearer ' + accessToken } });
  if (r.status === 401) { const e = new Error('unauthorized'); e.status = 401; throw e; }
  if (!r.ok) { const e = new Error('WHOOP API error ' + r.status + ' on ' + path); e.status = 502; throw e; }
  return r.json();
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const secret = process.env.WHOOP_CLIENT_SECRET;
  if (!secret) return res.status(500).json({ error: 'WHOOP_CLIENT_SECRET is not set in Vercel' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  try {
    if (body.action === 'token' || body.action === 'refresh') {
      const params = new URLSearchParams({ client_id: CLIENT_ID, client_secret: secret });
      if (body.action === 'token') {
        if (!body.code || !validRedirect(body.redirect_uri)) {
          return res.status(400).json({ error: 'Missing code or invalid redirect_uri' });
        }
        params.set('grant_type', 'authorization_code');
        params.set('code', body.code);
        params.set('redirect_uri', body.redirect_uri);
      } else {
        if (!body.refresh_token) return res.status(400).json({ error: 'Missing refresh_token' });
        params.set('grant_type', 'refresh_token');
        params.set('refresh_token', body.refresh_token);
        params.set('scope', 'offline');
      }
      const r = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const data = await r.json().catch(() => ({}));
      return res.status(r.status).json(data);
    }

    if (body.action === 'data') {
      if (!body.access_token) return res.status(400).json({ error: 'Missing access_token' });
      const [recovery, sleep, cycle] = await Promise.all([
        whoopGet('/v2/recovery?limit=10', body.access_token),
        whoopGet('/v2/activity/sleep?limit=10', body.access_token),
        whoopGet('/v2/cycle?limit=1', body.access_token),
      ]);
      return res.status(200).json({
        recovery: recovery.records || [],
        sleep: sleep.records || [],
        cycle: cycle.records || [],
      });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message || 'Server error' });
  }
};
