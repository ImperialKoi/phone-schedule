/**
 * One-time setup: gets the Google refresh token the sync Action and the
 * backend use. Needs a "Desktop app" OAuth client from Google Cloud.
 *
 *   GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… npx tsx scripts/google-auth.ts
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { GOOGLE_SCOPES } from '@reminder/shared/google';

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (from your Desktop OAuth client) first.');
  process.exit(1);
}

const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256').update(verifier).digest('base64url');
const state = randomBytes(16).toString('hex');

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname !== '/callback') {
    res.writeHead(404).end();
    return;
  }
  const finish = (status: number, message: string) => {
    res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(message);
    server.close();
  };
  if (url.searchParams.get('state') !== state) return finish(400, 'State mismatch. Run the script again.');
  const code = url.searchParams.get('code');
  if (!code) return finish(400, `Google returned an error: ${url.searchParams.get('error') ?? 'unknown'}`);

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  });
  const body = (await tokenRes.json()) as { refresh_token?: string; scope?: string; error?: string; error_description?: string };
  if (!body.refresh_token) {
    finish(500, 'No refresh token returned. See the terminal.');
    console.error('Token exchange failed:', body);
    process.exitCode = 1;
    return;
  }
  finish(200, 'Done. You can close this tab and go back to the terminal.');

  const missing = GOOGLE_SCOPES.filter((s) => !body.scope?.split(' ').includes(s));
  if (missing.length) console.warn(`\nWarning: these scopes were not granted: ${missing.join(', ')}`);
  console.log(`
Refresh token:

  ${body.refresh_token}

Add these three values as GitHub Actions secrets (repo → Settings → Secrets and
variables → Actions) and as Vercel environment variables:

  GOOGLE_CLIENT_ID      ${clientId}
  GOOGLE_CLIENT_SECRET  (the secret you used to run this script)
  GOOGLE_REFRESH_TOKEN  (the token above)

Reminder: publish the OAuth consent screen to "In production", or the token
stops working after 7 days.
`);
});

let redirectUri = '';
server.listen(0, '127.0.0.1', () => {
  const { port } = server.address() as AddressInfo;
  redirectUri = `http://127.0.0.1:${port}/callback`;
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  }).toString();

  console.log(`Opening your browser to sign in with Google. If it doesn't open, visit:\n\n  ${authUrl}\n`);
  console.log('Google will warn that the app is unverified: choose Advanced → Go to (app name).');
  if (process.platform === 'darwin') spawn('open', [authUrl.toString()], { stdio: 'ignore' }).on('error', () => {});
});
