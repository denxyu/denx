// Shared helper (underscore prefix = not exposed as a Vercel route).
// Posts to WHOOP's token endpoint. Tries client_secret_post first and,
// if WHOOP answers invalid_client, retries with HTTP Basic auth
// (client_secret_basic) — OAuth servers accept one or the other.
export function whoopCreds() {
  return {
    clientId: (process.env.WHOOP_CLIENT_ID || '').trim(),
    clientSecret: (process.env.WHOOP_CLIENT_SECRET || '').trim(),
    redirectUri: (process.env.WHOOP_REDIRECT_URI || '').trim(),
  };
}

export async function whoopTokenRequest(params, clientId, clientSecret) {
  const url = 'https://api.prod.whoop.com/oauth/oauth2/token';
  const postBody = new URLSearchParams({ ...params, client_id: clientId, client_secret: clientSecret });
  let r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: postBody,
  });
  let text = await r.text();
  if (r.status === 401 && text.indexOf('invalid_client') !== -1) {
    const basic = Buffer.from(encodeURIComponent(clientId) + ':' + encodeURIComponent(clientSecret)).toString('base64');
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Authorization': 'Basic ' + basic },
      body: new URLSearchParams(params),
    });
    text = await r.text();
  }
  return { ok: r.ok, status: r.status, text };
}

// Safe-to-show hint about which credentials were used (never the secret).
export function credsHint(clientId, clientSecret) {
  return ' [client_id=' + clientId + ', secret length=' + clientSecret.length + ']';
}
