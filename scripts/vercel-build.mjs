/**
 * Stage on Vercel — the whole module as ONE Vercel project (Build Output API, .vercel/output in the root):
 *   static/projects/            — the pages (Angular, client-side rendering), as under /projects/ on the domain
 *   functions/projects/api.func — the API (NestJS) as one Vercel Function: /projects/api/… (src/vercel.ts)
 *   config.json                 — routes (what nginx of the module does), security headers, Vercel Cron
 * Production stays on Cloud Run (deploy/cloudrun.yaml); this file is for the stage only.
 * Run: npm run vercel-build in the root (Vercel does it by itself, see vercel.json).
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, statSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, '.vercel', 'output');
const BASE = '/projects';
const func = path.join(out, 'functions', 'projects', 'api.func');
const step = (msg) => console.log(`\n▸ ${msg}`);
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit', env: process.env });

function sizeOf(dir) {
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? sizeOf(p) : statSync(p).size;
  }
  return total;
}

rmSync(out, { recursive: true, force: true });

step('Сторінки (Angular, під /projects/)');
const frontend = path.join(root, 'frontend');
run(`npm run build -- --base-href ${BASE}/`, frontend);
const browser = path.join(frontend, 'dist', 'frontend', 'browser');
// on the stage the pages are rendered in the browser: the SSR server of Cloud Run is not here
if (!existsSync(path.join(browser, 'index.csr.html'))) throw new Error('Немає index.csr.html — сторінки не зібрались');
cpSync(browser, path.join(out, 'static', BASE.slice(1)), { recursive: true });

step('API (NestJS → одна функція)');
const backend = path.join(root, 'backend');
run('npm run build', backend);
mkdirSync(func, { recursive: true });
// the same layout as the Docker image: dist/, assets/ (the fonts of the PDF), the production node_modules;
// vendor/ holds the packed fork of asn1.js (KEP) the lock installs from a file — no git, no ssh at install
for (const item of ['dist', 'assets', 'vendor', 'package.json', 'package-lock.json']) {
  cpSync(path.join(backend, item), path.join(func, item), { recursive: true });
}
run('npm ci --omit=dev --legacy-peer-deps --ignore-scripts --no-audit --no-fund', func);
rmSync(path.join(func, 'package-lock.json'));
rmSync(path.join(func, 'vendor'), { recursive: true, force: true });
writeFileSync(
  path.join(func, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'dist/vercel.js',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      maxDuration: 60,
      // fra1 (Frankfurt) — the nearest to Ukraine and to a Neon database in Frankfurt; VERCEL_FUNCTION_REGION=…
      regions: [process.env.VERCEL_FUNCTION_REGION || 'fra1'],
    },
    null,
    2,
  ),
);

step('Маршрути, заголовки, cron');
// the headers of the SSR server of Cloud Run (frontend/src/server.ts) for the static pages; the API sets its own
const frameSrc = (process.env.CSP_FRAME_SRC ?? '').split(/[ ,]+/).filter(Boolean);
const csp = [
  "default-src 'self'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  `frame-src 'self'${frameSrc.map((s) => ` ${s}`).join('')}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "script-src 'self'",
].join('; ');
const pageHeaders = {
  'Content-Security-Policy': csp,
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(self), hid=(self)',
};
const crons = [
  // Hobby: not more often than once a day (Pro: e.g. NOTIFY_CRON="*/5 * * * *")
  { path: `${BASE}/api/internal/notifications/tick`, schedule: process.env.NOTIFY_CRON || '0 6 * * *' },
];
// the statement of the bank — only where a bank is connected (BANK_PROVIDER), on working days
if (process.env.BANK_PROVIDER) {
  crons.push({ path: `${BASE}/api/internal/bank/tick`, schedule: process.env.BANK_CRON || '0 7 * * 1-5' });
}
writeFileSync(
  path.join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/$', status: 308, headers: { Location: `${BASE}/` } },
        { src: `^${BASE}$`, status: 308, headers: { Location: `${BASE}/` } },
        { src: `^${BASE}/(?!api(?:/|\\?|$)).*$`, headers: pageHeaders, continue: true },
        // files with a hash in the name (main-ABCD1234.js) never change — cached for a year
        {
          src: `^${BASE}/[^/]+-[A-Za-z0-9_-]{8}\\.(?:js|mjs|css|woff2)$`,
          headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
          continue: true,
        },
        { src: `^${BASE}/api(?:/.*)?$`, dest: `${BASE}/api` },
        { handle: 'filesystem' },
        // any other page of the module — the application decides (its router, the sign-in)
        { src: `^${BASE}/.*$`, dest: `${BASE}/index.csr.html`, headers: { 'Cache-Control': 'no-cache' } },
      ],
      crons,
    },
    null,
    2,
  ),
);

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
console.log(
  `\n✓ Готово: ${path.relative(root, out)} — сторінки ${mb(sizeOf(path.join(out, 'static')))}, API ${mb(sizeOf(func))}`,
);
if (sizeOf(func) > 240 * 1024 * 1024) throw new Error('Функція API більша за 250 МБ — ліміт Vercel');
