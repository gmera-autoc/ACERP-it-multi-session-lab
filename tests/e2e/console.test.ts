// Prueba extremo a extremo: un navegador "operador" usa la consola web como lo haría
// el Director (clics y teclado sobre los mosaicos), con 15 sesiones reales.
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { expect as pw } from '@playwright/test'; // aserciones con espera para locators
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effectiveViewport } from '../../shared/devices';
import { TOKEN, evalIn, loginCookie, sleep, startTarget, startTestLab, waitEval } from '../helpers';

const TP = 4631;
const SHOTS = path.resolve(import.meta.dirname, '../../docs/05-testing/evidence/screens');
let target: ChildProcess;
let env: Awaited<ReturnType<typeof startTestLab>>;
let cookie: string;
let browser: Browser;
let op: Page;
const ids15 = Array.from({ length: 15 }, (_, i) => `s${String(i + 1).padStart(2, '0')}`);
const ev = (id: string, expr: string) => evalIn(env.base, cookie, id, expr);
const loadIds = () => Promise.all(ids15.map((id) => ev(id, 'document.body.dataset.loadId')));
const shot = (name: string) => op.screenshot({ path: path.join(SHOTS, name) });

/** Clic del operador sobre un elemento de la página remota, mapeando coordenadas como lo hace la consola. */
async function clickRemote(id: string, selector: string) {
  const r = await waitEval(env.base, cookie, id, `(() => { const b = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null })()`, (v) => !!v);
  const vp = effectiveViewport(env.lab.mgr.get(id).cfg.device);
  const img = op.locator(`section[data-session="${id}"] .surface img`);
  const box = (await img.boundingBox())!;
  const scale = Math.min(box.width / vp.width, box.height / vp.height);
  const ox = box.x + (box.width - vp.width * scale) / 2, oy = box.y + (box.height - vp.height * scale) / 2;
  await op.mouse.click(ox + r.x * scale, oy + r.y * scale);
}

async function loginViaConsole(id: string, user: string) {
  await waitEval(env.base, cookie, id, "!!document.querySelector('#usuario')", (v) => v);
  await clickRemote(id, '#usuario');
  await waitEval(env.base, cookie, id, "document.activeElement?.id", (v) => v === 'usuario');
  await op.keyboard.type(user);
  await clickRemote(id, '#clave');
  await waitEval(env.base, cookie, id, "document.activeElement?.id", (v) => v === 'clave');
  await op.keyboard.type('demo');
  await op.keyboard.press('Enter');
  return waitEval(env.base, cookie, id, "document.querySelector('#welcome')?.textContent", (v) => !!v);
}

beforeAll(async () => {
  if (!fs.existsSync(path.resolve(import.meta.dirname, '../../web/dist/index.html'))) throw new Error('Compile la consola: npm run build');
  fs.mkdirSync(SHOTS, { recursive: true });
  target = await startTarget(TP);
  env = await startTestLab(TP);
  env.lab.mgr.updateWorkspace({ sessionCount: 15, projectName: 'ACERP', workspaceName: 'Laboratorio multiusuario', environment: 'pruebas', testId: 'E2E-001' });
  // Mezcla de dispositivos emulados, como en un taller real.
  const devices: Record<string, string> = { s01: 'desktop', s02: 'tablet-android', s05: 'laptop', s08: 'desktop', s10: 'ipad', s11: 'iphone' };
  for (const id of ids15) env.lab.mgr.updateSession(id, { device: (await import('../../shared/devices')).deviceFromProfile(devices[id] ?? 'android') });
  cookie = (await loginCookie(env.base)).cookie;
  browser = await chromium.launch();
  op = await browser.newPage({ viewport: { width: 1600, height: 900 } });
});
afterAll(async () => { await browser?.close(); await env?.lab.stop(); target?.kill(); });

describe('consola del Director (E2E)', () => {
  it('exige token de acceso y conecta 15 sesiones', async () => {
    await op.goto(env.base);
    await op.fill('#tok', 'incorrecto'); await op.click('button[type=submit]');
    await pw(op.getByRole('alert')).toHaveText(/inválido/);
    await op.fill('#tok', TOKEN); await op.click('button[type=submit]');
    await op.locator('.topbar').getByRole('button', { name: 'Conectar', exact: true }).click();
    await op.waitForFunction(() => /Sesiones 15\/15/.test(document.querySelector('.statusbar')?.textContent ?? ''), null, { timeout: 60_000 });
    expect(env.lab.pool.stats()).toEqual({ browsers: 3, contexts: 15 });
  });

  it('CA-01/MSL-05: inicia sesión con usuarios distintos desde la consola', async () => {
    await op.getByRole('tab', { name: 'Individual' }).click();
    expect(await loginViaConsole('s01', 'recepcion')).toContain('recepcion');
    await op.locator('.sidebar section[data-session="s02"]').click(); // CA-05: elegir otra como principal
    await pw(op.locator('.stage section[data-session="s02"]')).toBeVisible();
    expect(await loginViaConsole('s02', 'supervisor')).toContain('supervisor');
    expect(await ev('s03', "document.querySelector('#who').textContent")).toBe('Sin sesión');
    await shot('01-individual-con-miniaturas.png');
  });

  let before: string[];
  it('CA-09: deja un formulario en curso en S01', async () => {
    await op.locator('.sidebar section[data-session="s01"]').click();
    await clickRemote('s01', '#nota');
    await op.keyboard.type('Cambio de aceite pendiente');
    await waitEval(env.base, cookie, 's01', "document.getElementById('nota').value", (v) => v === 'Cambio de aceite pendiente');
    before = await loadIds();
  });

  it('CA-06: modo cuatro con sesiones elegidas (arrastrar y soltar)', async () => {
    await op.getByRole('tab', { name: 'Cuatro' }).click();
    await op.locator('.sidebar section[data-session="s09"]').dragTo(op.locator('.stage section[data-session="s03"] .tile-head'));
    await op.locator('.sidebar section[data-session="s12"]').dragTo(op.locator('.stage section[data-session="s04"] .tile-head'));
    const shown = await op.locator('.stage section[data-session]').evaluateAll((els) => els.map((e) => e.getAttribute('data-session')));
    expect(shown).toEqual(['s01', 's02', 's09', 's12']);
    await pw(op.locator('.sidebar .side-list section[data-session]')).toHaveCount(11);
    await sleep(1200);
    await shot('02-cuatro-pantallas.png');
  });

  it('CA-08: escribir en S02 desde la consola no afecta a S01', async () => {
    await op.locator('section[data-session="s02"] .surface').click({ position: { x: 5, y: 5 } });
    await clickRemote('s02', '#nota');
    await op.keyboard.type('solo S02');
    await waitEval(env.base, cookie, 's02', "document.getElementById('nota').value", (v) => v === 'solo S02');
    expect(await ev('s01', "document.getElementById('nota').value")).toBe('Cambio de aceite pendiente');
  });

  it('CA-07: modo general con las 15 sesiones y su estado', async () => {
    await op.getByRole('tab', { name: 'General' }).click();
    await pw(op.locator('.stage section[data-session]')).toHaveCount(15);
    await sleep(2500);
    const imgs = await op.locator('.stage section[data-session] .surface img').evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).style.visibility === 'visible' && (e as HTMLImageElement).naturalWidth > 0).length);
    expect(imgs).toBe(15);
    await shot('03-general-15.png');
  });

  it('CA-03: refrescar S03 desde su mosaico no recarga las otras 14', async () => {
    const pre = await loadIds();
    await op.locator('section[data-session="s03"] button[title="Refrescar esta sesión"]').click();
    await waitEval(env.base, cookie, 's03', 'document.body.dataset.loadId', (v) => v && v !== pre[2]);
    await sleep(500);
    const post = await loadIds();
    ids15.forEach((_, i) => { if (i !== 2) expect(post[i]).toBe(pre[i]); });
    before[2] = post[2];
  });

  it('CA-05/MSL-11: pantalla completa de S07, Escape vuelve a la distribución anterior', async () => {
    await op.locator('section[data-session="s07"] button[title="Ampliar"]').click();
    await pw(op.locator('.stage section[data-session]')).toHaveCount(1);
    await pw(op.locator('.topbar')).toHaveCount(0);
    await pw(op.locator('.sidebar')).toHaveCount(0);
    await sleep(800);
    await shot('04-pantalla-completa.png');
    await op.keyboard.press('Escape');
    await pw(op.locator('.stage section[data-session]')).toHaveCount(15);
  });

  it('MSL-12: distribución personalizada de seis pantallas', async () => {
    await op.getByRole('tab', { name: /Personalizada/ }).click();
    await pw(op.locator('.stage section[data-session]')).toHaveCount(6);
  });

  it('CA-04/CA-09: tras cambiar de modalidad ningún navegador se cerró ni recargó y el formulario sigue', async () => {
    await op.getByRole('tab', { name: 'Individual' }).click();
    const after = await loadIds();
    expect(after).toEqual(before);
    expect(await ev('s01', "document.getElementById('nota').value")).toBe('Cambio de aceite pendiente');
    expect(env.lab.pool.stats()).toEqual({ browsers: 3, contexts: 15 });
    expect(await ev('s01', "document.querySelector('#who').textContent")).toContain('recepcion');
  });

  it('MSL-14/15: refrescar todas pide confirmación y advierte formularios sin guardar', async () => {
    await op.getByRole('button', { name: /Refrescar todas/ }).click();
    await pw(op.getByRole('alertdialog')).toContainText('Refrescar todas las sesiones');
    await op.getByRole('button', { name: 'Refrescar todas', exact: true }).last().click();
    await pw(op.getByRole('alertdialog')).toContainText('sin guardar');
    await shot('05-advertencia-formulario.png');
    await op.getByRole('button', { name: 'Cancelar' }).click();
    expect(await loadIds()).toEqual(before);
  });

  it('MSL-13: la modalidad y el orden se conservan al recargar la consola', async () => {
    await op.getByRole('tab', { name: 'Cuatro' }).click();
    await op.reload();
    await pw(op.getByRole('tab', { name: 'Cuatro' })).toHaveAttribute('aria-selected', 'true');
    const shown = await op.locator('.stage section[data-session]').evaluateAll((els) => els.map((e) => e.getAttribute('data-session')));
    expect(shown).toEqual(['s01', 's02', 's09', 's12']);
    expect(await loadIds()).toEqual(before); // recargar la consola no recarga las sesiones
  });

  it('CA-11: captura todas desde la barra superior', async () => {
    await op.getByRole('button', { name: /Capturar todas/ }).click();
    await pw(op.getByRole('status')).toContainText('15 evidencia(s)');
    const list = await (await op.request.get(`${env.base}/api/evidence`)).json();
    expect(list.filter((r: { testId: string }) => r.testId === 'E2E-001')).toHaveLength(15);
    await shot('06-estado-final.png');
  });
});

