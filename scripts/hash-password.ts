/**
 * Prints the scrypt hash to store in the web app's APP_PASSWORD_HASH variable.
 * Must stay in sync with verifyPassword() in apps/web/lib/password.ts.
 *
 *   npx tsx scripts/hash-password.ts
 */
import { randomBytes, scrypt } from 'node:crypto';

const N = 16384;
const r = 8;
const p = 1;
const KEY_LENGTH = 32;

function readHidden(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    // Piped input: read it all.
    return new Promise((resolve) => {
      let data = '';
      stdin.setEncoding('utf8');
      stdin.on('data', (c) => (data += c));
      stdin.on('end', () => resolve(data.replace(/\r?\n$/, '')));
    });
  }
  process.stdout.write(prompt);
  return new Promise((resolve) => {
    let value = '';
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') process.exit(130); // Ctrl-C
        if (ch === '\u007f') value = value.slice(0, -1); // Backspace
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const password = await readHidden('Password: ');
  if (password.length < 12) {
    console.error('Use at least 12 characters: this password guards your schedule on the public internet.');
    process.exit(1);
  }
  if (process.stdin.isTTY && (await readHidden('Again: ')) !== password) {
    console.error('The passwords did not match.');
    process.exit(1);
  }
  const salt = randomBytes(16);
  const hash = await new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, KEY_LENGTH, { N, r, p }, (err, key) => (err ? reject(err) : resolve(key))),
  );
  // Colons, not $: Next.js expands $NAME inside .env files.
  console.log(`\nAPP_PASSWORD_HASH=scrypt:${N}:${r}:${p}:${salt.toString('base64url')}:${hash.toString('base64url')}`);
}

main();
