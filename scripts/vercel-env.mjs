/**
 * The variables of the stage on Vercel as a file to import: .env.vercel in the root of the repository, with the keys
 * generated HERE, on this computer (never sent anywhere). Vercel → Settings → Environment Variables →
 * Add Environment Variable → Import .env (or paste its content), environment Production.
 * The file is ignored by git (.env.*). An existing file is never overwritten: a new DATA_ENCRYPTION_KEY would make
 * the encrypted data of the stage unreadable.
 * Run: npm run vercel:env
 */
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, '.env.vercel');

if (existsSync(file)) {
  console.log(`.env.vercel уже є — не перезаписую (ключі мають лишатися ті самі). Імпортуйте його у Vercel.`);
  process.exit(0);
}

const hex = () => randomBytes(32).toString('hex');
writeFileSync(
  file,
  [
    '# Vercel → Settings → Environment Variables → Add Environment Variable → Import .env — середовище Production.',
    '# Не комітьте цей файл (.gitignore: .env.*). GITHUB_TOKEN (для @mr/ui) уже доданий у Vercel окремо.',
    '#',
    '# База Neon (Франкфурт): адреса з пулом (у хості «-pooler») і ?sslmode=require — вставте перед імпортом',
    'DATABASE_URL=',
    'SESSION_SECRET=' + hex(),
    'DATA_ENCRYPTION_KEY=' + randomBytes(32).toString('base64'),
    'CRON_SECRET=' + hex(),
    '',
  ].join('\n'),
  { mode: 0o600 },
);
console.log('✓ Створено .env.vercel. Вставте в нього DATABASE_URL (Neon) і імпортуйте у Vercel (Production).');
