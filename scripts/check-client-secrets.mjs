import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = 'dist';
const forbiddenNames = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_WEBHOOK_SECRET',
  'TELEGRAM_ADMIN_USER_IDS',
  'CRON_SECRET',
];

const secretValues = forbiddenNames
  .map((name) => process.env[name])
  .filter((value) => typeof value === 'string' && value.length >= 16);

const files = [];
function walk(directory) {
  for (const name of readdirSync(directory)) {
    const file = join(directory, name);
    const stat = statSync(file);
    if (stat.isDirectory()) walk(file);
    else if (/\.(?:js|mjs|html)$/i.test(name)) files.push(file);
  }
}

walk(root);

const failures = [];
for (const file of files) {
  const content = readFileSync(file, 'utf8');
  for (const name of forbiddenNames) {
    if (content.includes(name)) failures.push(`${file}: server-only variable name ${name}`);
  }
  for (const value of secretValues) {
    if (content.includes(value)) failures.push(`${file}: configured server secret value detected`);
  }
}

if (failures.length) {
  console.error('Client bundle security check failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Client bundle security check passed (${files.length} JS/HTML files scanned).`);
