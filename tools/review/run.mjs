import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const SHA = process.env.ASG_SHA || 'local';
const OUT = 'review/' + SHA;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const result = { ok: false, sha: SHA, steps: [], shots: [], started_at: new Date().toISOString() };
let step = 'boot';
let browser = null;
let page = null;

async function shot(name) {
  await mkdir(OUT, { recursive: true });
  if (!page) return;
  await page.screenshot({ path: OUT + '/' + name + '.png', fullPage: true });
  result.shots.push(name);
}

async function main() {
  const task = JSON.parse(await readFile('tools/review/task.json', 'utf8'));
  result.page = task.page;
  const server = createServer(async (req, res) => {
    try {
      const p = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = p === '/' ? '/' + task.page : p;
      const buf = await readFile(join(process.cwd(), rel));
      res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream' });
      res.end(buf);
    } catch (e) { res.writeHead(404); res.end('not found'); }
  });
  await new Promise((r) => server.listen(8099, '127.0.0.1', r));

  browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG' });
  page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));

  step = 'open';
  await page.goto('http://127.0.0.1:8099/' + task.page, { waitUntil: 'load' });
  await page.waitForSelector('#authCard', { timeout: 25000 });
  await shot('step-1-open');

  step = 'signup';
  const email = 'review.' + SHA.slice(0, 8) + '@asg.dev';
  const pass = 'Rv' + SHA.slice(0, 12) + '7';
  await page.fill('#email', email);
  await page.fill('#pass', pass);
  await page.click('#authBtn');
  await page.waitForSelector('#app:not(.hide)', { timeout: 40000 });
  result.email = email;
  await shot('step-2-signed-up');

  step = 'service';
  const exam = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  if (await page.$('#exam')) await page.fill('#exam', exam);
  await page.fill('#subject', task.subject || 'الكيمياء - العضوية');
  await page.fill('#hours', '3');
  await page.click('#planBtn');
  await page.waitForSelector('#result:not(.hide)', { timeout: 90000 });
  const badge = (await page.textContent('#savedBadge')) || '';
  const plan = (await page.textContent('#planText')) || '';
  await shot('step-3-plan');

  step = 'database';
  const m = /(\d+)/.exec(badge);
  const runId = m ? Number(m[1]) : 0;
  const token = await page.evaluate(() => localStorage.getItem('asg_svc_token'));
  if (!token) throw new Error('no_session_token');
  const meRes = await fetch(task.api + '/me', { headers: { authorization: 'Bearer ' + token } });
  const me = await meRes.json();
  const row = (me.runs || []).find((r) => Number(r.id) === runId);
  result.run_id = runId;
  result.plan_chars = plan.length;
  result.db_row = row ? { id: Number(row.id), kind: row.kind, chars: String(row.result || '').length } : null;
  if (!runId) throw new Error('no_row_id_on_page');
  if (!row) throw new Error('row_not_in_database');
  if (plan.length < 120) throw new Error('plan_too_short');

  step = 'looks';
  const looks = await page.evaluate(() => {
    const cs = getComputedStyle(document.body);
    const bg = cs.backgroundColor || '';
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bg) || [];
    const lum = m.length ? (Number(m[1]) * 0.299 + Number(m[2]) * 0.587 + Number(m[3]) * 0.114) / 255 : 1;
    return { bg: bg, lum: lum, font: cs.fontFamily || '', siteCss: !!document.querySelector('link[href*="style.css"]') };
  });
  result.looks = looks;
  if (looks.lum > 0.35) throw new Error('page_not_dark: background ' + looks.bg);
  if (!/plex/i.test(looks.font) && !looks.siteCss) throw new Error('page_uses_default_font: ' + String(looks.font).slice(0, 60));

  step = 'content';
  const lines = plan.split('\n').filter((l) => l.trim().length > 12).length;
  const want = (task.subject || 'الكيمياء').split(/[-–]/)[0].trim().split(' ')[0];
  result.content = { lines: lines, want: want, has_subject: plan.indexOf(want) >= 0 };
  if (lines < 3) throw new Error('plan_boilerplate: only ' + lines + ' usable lines');
  if (!result.content.has_subject) throw new Error('plan_off_subject: no mention of ' + want);
  const today = new Date().toISOString().slice(0, 10);
  const dates = plan.match(/d{4}-d{2}-d{2}/g) || [];
  const bad = dates.filter((d) => d < today || d > exam);
  result.plan_dates = { found: dates.length, exam: exam, outside_window: bad.slice(0, 5) };
  if (bad.length) throw new Error('plan_dates_outside_window: ' + bad.slice(0, 3).join(',') + ' (today ' + today + ', exam ' + exam + ')');
  await shot('step-4-database');

  result.steps = ['open', 'signup', 'service', 'database'];
  result.console_errors = errors.slice(0, 5);
  result.ok = true;
}

try {
  await main();
} catch (e) {
  result.ok = false;
  result.step = step;
  result.error = String((e && e.message) || e).slice(0, 400);
  try { await shot('failed-' + step); } catch (_) {}
} finally {
  try { if (browser) await browser.close(); } catch (_) {}
  await mkdir(OUT, { recursive: true });
  result.finished_at = new Date().toISOString();
  await writeFile(OUT + '/result.json', JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}
