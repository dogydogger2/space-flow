// Writes the public pages the stores ask for, from legal/*.html and app.config.json, to ../legal/ (served by GitHub Pages).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), cfg = JSON.parse(readFileSync(join(root, 'app.config.json'), 'utf8'));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const vars = { APP: cfg.appName, PUBLISHER: cfg.publisherName, EMAIL: cfg.supportEmail, DATE: 'December 25, 2026' };
const shell = readFileSync(join(root, 'legal/_page.html'), 'utf8'), out = join(root, '../legal');
mkdirSync(out, { recursive: true });
for (const f of readdirSync(join(root, 'legal')).filter(f => f.endsWith('.html') && f !== '_page.html')) {
  const body = readFileSync(join(root, 'legal', f), 'utf8'), title = body.match(/<h1>(.*?)<\/h1>/)[1];
  const html = shell.replace('%BODY%', () => body).replace('%TITLE%', () => title);
  writeFileSync(join(out, f), html.replace(/%([A-Z]+)%/g, (_, k) => esc(vars[k])));
  console.log('legal/' + f);
}
