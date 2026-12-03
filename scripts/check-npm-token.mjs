/**
 * Before `npm ci` of the pages: is NODE_AUTH_TOKEN (frontend/.npmrc → @andrii2706/mr-ui on GitHub Packages)
 * a token GitHub accepts? A 401 of npm says only «unauthenticated»; this says why. The token itself is never
 * printed — only its kind, its length and what GitHub answers about it.
 * Run: node scripts/check-npm-token.mjs (vercel.json does it before the install; there NODE_AUTH_TOKEN falls back to
 * GITHUB_TOKEN when only that one is set).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = '@andrii2706/mr-ui';
const fail = (msg) => {
  console.error(`\n✗ NODE_AUTH_TOKEN: ${msg}\n`);
  process.exit(1);
};
const note = (msg) => console.log(`  ${msg}`);

const raw = process.env.NODE_AUTH_TOKEN;
console.log('▸ Токен для @mr/ui (GitHub Packages)');
if (!raw) {
  // the names only (never the values): a variable named otherwise, or set for another environment, shows here
  const names = Object.keys(process.env)
    .filter((k) => /TOKEN|NPM|GITHUB/i.test(k) && !k.startsWith('VERCEL_') && process.env[k])
    .sort();
  fail(
    'змінної немає в цьому деплої (ні NODE_AUTH_TOKEN, ні GITHUB_TOKEN). ' +
      `Змінні з «TOKEN/NPM/GITHUB» у назві, які Vercel передав: ${names.join(', ') || 'жодної'}. ` +
      'Vercel → Settings → Environment Variables: назва NODE_AUTH_TOKEN, позначте Production (деплой main) і Preview, ' +
      'збережіть, потім Deployments → Redeploy.',
  );
}
const token = raw.trim().replace(/^["']|["']$/g, '');
if (token !== raw) {
  fail('у значенні є пробіл, перенос рядка або лапки. Вставте у Vercel лише сам токен — без лапок і без пробілів.');
}
const kind = token.startsWith('ghp_')
  ? 'класичний (ghp_)'
  : token.startsWith('github_pat_')
    ? 'fine-grained (github_pat_)'
    : `невідомий (${token.slice(0, 4)}…)`;
note(`вид: ${kind}, довжина: ${token.length}`);
if (token.startsWith('github_pat_')) {
  fail(
    'fine-grained токени GitHub Packages для npm не приймає. Потрібен класичний токен (ghp_…) з правом read:packages.',
  );
}
if (token.startsWith('ghp_') && token.length !== 40) {
  fail(
    `класичний токен має 40 символів, а тут ${token.length} — схоже, вставлено двічі або не повністю. ` +
      'Скопіюйте токен ще раз.',
  );
}

const headers = { Authorization: `Bearer ${token}`, 'User-Agent': 'projects-vercel-build' };
let user;
try {
  user = await fetch('https://api.github.com/user', { headers });
} catch {
  note('GitHub недоступний з машини збирання — перевірку пропущено, далі npm');
  process.exit(0);
}
if (user.status === 401) {
  fail(
    'GitHub не приймає цей токен: він відкликаний, прострочений або скопійований з помилкою. Створіть новий класичний токен з правом read:packages.',
  );
}
const scopes = (user.headers.get('x-oauth-scopes') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const login = user.ok ? ((await user.json()).login ?? '?') : '?';
note(`GitHub: обліковий запис ${login}, права: ${scopes.join(', ') || '—'}`);
if (!scopes.some((s) => s === 'read:packages' || s === 'write:packages')) {
  fail(
    'у токена немає права read:packages. GitHub → Settings → Developer settings → Tokens (classic) → позначте read:packages.',
  );
}

const want =
  JSON.parse(readFileSync(path.join(root, 'frontend', 'package.json'), 'utf8')).dependencies?.['@mr/ui'] ?? '';
const pkg = await fetch(`https://npm.pkg.github.com/${PACKAGE.replace('/', '%2f')}`, { headers }).catch(() => null);
if (pkg && (pkg.status === 403 || pkg.status === 404)) {
  fail(
    `обліковий запис ${login} не бачить пакет ${PACKAGE} (${pkg.status}). Потрібен токен власника пакета або того, кому відкрито доступ.`,
  );
}
if (pkg?.ok) {
  const versions = Object.keys((await pkg.json()).versions ?? {});
  note(`пакет доступний, версії: ${versions.slice(-5).join(', ')}`);
  const exact = want.match(/(\d+\.\d+\.\d+)/)?.[1];
  if (exact && !versions.includes(exact)) {
    fail(
      `версії ${exact} (frontend/package.json: ${want}) ще немає в GitHub Packages — спершу опублікуйте її з mr-ui.`,
    );
  }
}
console.log('✓ токен підходить');
