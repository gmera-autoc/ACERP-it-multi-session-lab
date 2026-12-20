// MSL-T00: prueba de concepto de dos sesiones independientes a nivel de motor.
// Valida: contextos aislados, autenticación independiente, entrada CDP de
// ratón/teclado, screencast CDP concurrente y refresco independiente.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const OUT = process.env.POC_OUT || 'evidence/poc';
fs.mkdirSync(OUT, { recursive: true });
const target = spawn(process.execPath, ['target-app/server.mjs'], { env: { ...process.env, TARGET_PORT: '4690' }, stdio: 'inherit' });
const BASE = 'http://127.0.0.1:4690';
const results: Record<string, unknown> = {};
const t0 = Date.now();

try {
  await new Promise((r) => setTimeout(r, 400));
  const browser = await chromium.launch();
  results.launchMs = Date.now() - t0;
  const users = ['recepcion', 'supervisor'];
  const sessions = await Promise.all(users.map(async (u) => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 800 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    const frames: number[] = [];
    cdp.on('Page.screencastFrame', (f: { sessionId: number; data: string }) => {
      frames.push(Date.now()); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await page.goto(BASE + '/login');
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 412, maxHeight: 800 });
    return { u, ctx, page, cdp, frames };
  }));

  // Interacción por CDP (como lo hará el motor): clic en campo y escritura.
  for (const s of sessions) {
    const box = (await s.page.locator('#usuario').boundingBox())!;
    const x = box.x + 10, y = box.y + 10;
    for (const type of ['mousePressed', 'mouseReleased'] as const) {
      await s.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }
    await s.page.keyboard.type(s.u);
    await s.page.locator('#clave').click();
    await s.page.keyboard.type('demo');
    await s.page.keyboard.press('Enter');
    await s.page.waitForSelector('#welcome');
  }
  const who = await Promise.all(sessions.map((s) => s.page.textContent('#welcome')));
  const cookies = await Promise.all(sessions.map(async (s) => (await s.ctx.cookies()).map((c) => c.name + '=' + c.value.slice(0, 6) + '…')));
  const ls = await Promise.all(sessions.map((s) => s.page.textContent('#ls')));
  results.auth = who; results.cookiePrefixes = cookies; results.localStorage = ls;
  results.isolated = who[0] !== who[1] && cookies[0][0] !== cookies[1][0] && ls[0] !== ls[1];

  // Refresco independiente: recargar solo la sesión 2.
  const before = await Promise.all(sessions.map((s) => s.page.evaluate(() => document.body.dataset.loadId)));
  await sessions[0].page.fill('#nota', 'borrador sin guardar');
  await sessions[1].page.reload();
  const after = await Promise.all(sessions.map((s) => s.page.evaluate(() => document.body.dataset.loadId)));
  const draft = await sessions[0].page.inputValue('#nota');
  results.independentReload = before[0] === after[0] && before[1] !== after[1] && draft === 'borrador sin guardar';

  await new Promise((r) => setTimeout(r, 1500));
  results.screencastFrames = sessions.map((s) => s.frames.length);
  results.concurrentScreencast = sessions.every((s) => s.frames.length > 0);
  for (const [i, s] of sessions.entries()) await s.page.screenshot({ path: `${OUT}/poc-sesion-0${i + 1}.png` });
  await browser.close();
  results.totalMs = Date.now() - t0;
  results.ok = results.isolated && results.independentReload && results.concurrentScreencast;
} finally {
  target.kill();
}
fs.writeFileSync(`${OUT}/poc-result.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
process.exit(results.ok ? 0 : 1);
