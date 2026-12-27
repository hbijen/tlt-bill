import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hashSuperadminCode } from '../src/worker/lib/crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';

function generate32CharCode(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => ALPHABET[b % ALPHABET.length])
    .join('');
}

function escapeForBashDoubleQuotes(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/`/g, '\\`');
}

function resolveDbName(args: string[]): string {
  const dbArg = args.find((a) => a.startsWith('--db='));
  if (dbArg) {
    const val = dbArg.slice('--db='.length).trim();
    if (val) return val;
  }
  try {
    const raw = readFileSync(resolve(process.cwd(), 'wrangler.jsonc'), 'utf8');
    const match = raw.match(/"database_name"\s*:\s*"([^"]+)"/);
    if (match?.[1]) return match[1];
  } catch {
    // Fall back to default below
  }
  return 'tlt-billing';
}

async function main() {
  const args = process.argv.slice(2);
  const applyLocal = args.includes('--apply-local');
  const applyRemote = args.includes('--apply-remote');
  const keepSessions = args.includes('--keep-sessions');
  const dbName = resolveDbName(args);
  const codeArg = args.find((a) => a.startsWith('--code='));
  const code = codeArg ? codeArg.slice('--code='.length) : generate32CharCode();

  if (code.length !== 32) {
    console.error(`Error: Owner master code must be exactly 32 characters (got ${code.length}).`);
    process.exit(1);
  }

  const hash = await hashSuperadminCode(code);
  const now = new Date().toISOString();

  const statements = [
    `UPDATE users SET code_hash = '${hash}', is_active = 1 WHERE role = 'superadmin';`,
  ];
  if (!keepSessions) {
    statements.push(
      `UPDATE sessions SET revoked_at = '${now}' WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE role = 'superadmin');`
    );
  }
  const sql = statements.join(' ');
  const bashEscapedSql = escapeForBashDoubleQuotes(sql);

  console.log('\nNew 32-character Owner (superadmin) master code:');
  console.log(`  ${code}\n`);
  console.log('Save this code in your password manager before applying it.\n');
  console.log('PBKDF2 hash (stored in users.code_hash):');
  console.log(`  ${hash}\n`);

  if (applyLocal) {
    console.log(`Applying to LOCAL D1 database (${dbName})...`);
    execFileSync('npx', ['wrangler', 'd1', 'execute', dbName, '--local', '--command', sql], {
      stdio: 'inherit',
    });
    console.log('\nLocal Owner master code updated.\n');
  } else {
    console.log('To apply LOCALLY:');
    console.log(`  npx wrangler d1 execute ${dbName} --local --command "${bashEscapedSql}"\n`);
  }

  if (applyRemote) {
    console.log(`Applying to REMOTE (production) D1 database (${dbName})...`);
    execFileSync('npx', ['wrangler', 'd1', 'execute', dbName, '--remote', '--command', sql], {
      stdio: 'inherit',
    });
    console.log('\nRemote Owner master code updated.\n');
  } else {
    console.log('To apply to REMOTE (production):');
    console.log(`  npx wrangler d1 execute ${dbName} --remote --command "${bashEscapedSql}"\n`);
  }

  if (!keepSessions) {
    console.log('Note: Active Owner sessions will be revoked. Pass --keep-sessions to keep them.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
