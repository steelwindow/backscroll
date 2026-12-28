// Loads the real extension in a real Chromium, with the sites' names pointed at sites.js.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sites from './sites.js';

const { chromium } = createRequire(import.meta.url)('playwright');

/** Serves the stand-in sites over HTTPS. */
export async function serve(port = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'backscroll-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=test',
    '-keyout', join(dir, 'k'), '-out', join(dir, 'c')], { stdio: 'ignore' });
  const server = createServer({ key: readFileSync(join(dir, 'k')), cert: readFileSync(join(dir, 'c')) }, (req, res) => {
    const name = req.headers.host.replace(/:\d+$/, '').split('.').slice(-2)[0];
    sites.opened.push(name + req.url);
    const { type, body } = (sites[name] ?? sites.media)(req);
    // Video seeking needs byte ranges.
    const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
    if (range && Buffer.isBuffer(body)) {
      const from = +range[1];
      const to = range[2] ? +range[2] : body.length - 1;
      res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${body.length}` });
      return res.end(body.subarray(from, to + 1));
    }
    res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes' });
    res.end(body);
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { server, dir };
}

/** Stands in for Chrome's own AI. status: what availability() says. answer({question, schema, system}) → its reply. */
async function fakeAi(app, { status = 'available', answer }) {
  await app.exposeFunction('fakeAnswer', async (question, schema) => JSON.stringify(await answer(JSON.parse(question), schema)));
  await app.addInitScript((first) => {
    let status = sessionStorage.fakeAi ?? first;
    const session = () => ({
      clone: async () => session(),
      destroy() {},
      prompt: (question, { responseConstraint, signal }) => Promise.race([
        window.fakeAnswer(question, responseConstraint),
        new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))),
      ]),
    });
    globalThis.LanguageModel = {
      availability: async () => status,
      create: async ({ monitor }) => {
        if (status === 'downloadable') {
          if (!navigator.userActivation.isActive) throw new DOMException('needs a click', 'NotAllowedError');
          monitor?.({ addEventListener: (_, tell) => setTimeout(() => tell({ loaded: 0.4 }), 50) });
          await new Promise((r) => setTimeout(r, 600));
          sessionStorage.fakeAi = status = 'available';
        }
        return session();
      },
    };
  }, status);
}

/** Opens the app and agrees. Without ai, the browser has none. */
export async function start({ beforeConsent, ai } = {}) {
  const { server, dir } = await serve();
  const extension = fileURLToPath(new URL('../extension', import.meta.url));
  const browser = await chromium.launchPersistentContext(join(dir, 'profile'), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1360, height: 900 },
    // Playwright switches off the slowdown real people get in tabs they aren't looking at.
    ignoreDefaultArgs: ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'],
    args: [
      `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      `--host-resolver-rules=MAP *:443 127.0.0.1:${server.address().port}`,
      '--ignore-certificate-errors', '--no-proxy-server',
    ],
  });
  const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'));
  const app = await browser.newPage();
  app.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  app.on('console', (m) => m.type() === 'error' && !/Estimating resolution/.test(m.text()) && console.log('CONSOLE', m.text()));
  if (ai) await fakeAi(app, ai);
  else await app.addInitScript(() => { delete globalThis.LanguageModel; });
  await app.goto(`chrome-extension://${new URL(worker.url()).host}/app.html`);
  const stop = async () => {
    await browser.close();
    server.close();
  };
  await beforeConsent?.(app);
  await app.locator('#cookie-ok').click();
  await app.locator('#age-adult').check();
  for (const box of await app.locator('.consent input[type=checkbox]:visible').all()) await box.check();
  await app.getByRole('button', { name: 'Agree and continue' }).click();
  return { app, stop };
}

export async function scan(app, platform, name) {
  await app.locator(`#nav-${platform}`).click();
  await app.locator('#username').fill(name);
  await app.locator('#username').press('Enter');
}

/** Waits for the scan to end and returns {author: card text}. */
export async function results(app) {
  await app.locator('#restart').waitFor({ timeout: 40_000 }).catch(async () => {
    throw new Error(`The scan didn’t finish. The page says:\n${await app.locator('main').innerText()}`);
  });
  return Object.fromEntries((await app.locator('article').allInnerTexts()).map((t) => [t.split('\n')[0].replace('@', ''), t]));
}
