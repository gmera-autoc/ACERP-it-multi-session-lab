// Pruebas de integración del motor a través del protocolo real (WebSocket + Chromium).
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EvidenceRecord } from '../../shared/protocol';
import { LabClient, evalIn, loginCookie, loginViaInput, sleep, startTarget, startTestLab, waitEval, centerOf } from '../helpers';

const TP = 4611;
let target: ChildProcess;
let env: Awaited<ReturnType<typeof startTestLab>>;
let cookie: string;
let c: LabClient;
const ev = (id: string, expr: string) => evalIn(env.base, cookie, id, expr);

beforeAll(async () => {
  target = await startTarget(TP);
  env = await startTestLab(TP);
  env.lab.mgr.updateWorkspace({ sessionCount: 4 });
  cookie = (await loginCookie(env.base)).cookie;
  c = await LabClient.open(env.base, cookie);
});
afterAll(async () => { c?.close(); await env?.lab.stop(); target?.kill(); });

describe('control de acceso (seguridad)', () => {
  it('rechaza API y WebSocket sin autenticación', async () => {
    expect((await fetch(`${env.base}/api/evidence`)).status).toBe(401);
    expect((await loginCookie(env.base, 'incorrecto')).status).toBe(401);
    await expect(LabClient.open(env.base, 'msl_auth=falsa')).rejects.toThrow(/401/);
  });
  it('rechaza WebSocket de otro origen aunque tenga cookie', async () => {
    const ws = new WebSocket(env.base.replace('http', 'ws') + '/ws', { headers: { cookie, origin: 'http://evil.example' } });
    const code = await new Promise((r) => { ws.on('unexpected-response', (_q, res) => r(res.statusCode)); ws.on('open', () => r(200)); });
    expect(code).toBe(401);
  });
});

describe('sesiones aisladas', () => {
  it('CA-01: dos usuarios distintos sin compartir autenticación (entrada real por ratón y teclado)', async () => {
    await c.call({ t: 'connectAll' });
    for (const id of ['s01', 's02', 's03', 's04']) await c.waitState(id, (s) => !!s.url.includes('/login') && !s.loading);
    expect(await loginViaInput(c, env.base, cookie, 's01', 'recepcion')).toContain('recepcion');
    expect(await loginViaInput(c, env.base, cookie, 's02', 'supervisor')).toContain('supervisor');
    const [ck1, ck2] = await Promise.all([ev('s01', 'document.cookie'), ev('s02', 'document.cookie')]);
    expect(ck1).toBe(''); // cookie HttpOnly: no visible para scripts
    const ls1 = await ev('s01', "localStorage.getItem('msl-user')"), ls2 = await ev('s02', "localStorage.getItem('msl-user')");
    expect(ls1).toMatch(/^recepcion@/); expect(ls2).toMatch(/^supervisor@/);
    // s03 sigue sin sesión aunque use la misma URL
    expect(await ev('s03', "document.querySelector('#who').textContent")).toBe('Sin sesión');
    const ctxCookies = await Promise.all(['s01', 's02'].map((id) => env.lab.mgr.get(id)['ctx']!.cookies()));
    expect(ctxCookies[0][0].value).not.toBe(ctxCookies[1][0].value);
  });

  it('MSL-05: también con toque simulado en dispositivo táctil', async () => {
    expect(await loginViaInput(c, env.base, cookie, 's04', 'tecnico02', true)).toContain('tecnico02');
  });

  it('CA-08: la interacción con una sesión no envía eventos a las demás', async () => {
    for (const id of ['s01', 's02']) { await c.call({ t: 'navigate', id, url: `http://127.0.0.1:${TP}/clicks` }); await waitEval(env.base, cookie, id, "!!document.querySelector('#hit')", (v) => v); }
    const p = await centerOf(env.base, cookie, 's01', '#hit');
    c.input('s01', { k: 'mouse', type: 'down', ...p, button: 'left', clickCount: 1, mods: 0 });
    c.input('s01', { k: 'mouse', type: 'up', ...p, button: 'left', clickCount: 1, mods: 0 });
    c.input('s01', { k: 'mouse', type: 'down', ...p, button: 'left', clickCount: 2, mods: 0 });
    c.input('s01', { k: 'mouse', type: 'up', ...p, button: 'left', clickCount: 2, mods: 0 });
    c.input('s01', { k: 'wheel', ...p, dx: 0, dy: 120, mods: 0 });
    for (const k of ['a', 'b', 'c']) { c.input('s01', { k: 'key', type: 'down', key: k, code: '' }); c.input('s01', { k: 'key', type: 'up', key: k, code: '' }); }
    const counts = (id: string) => ev(id, "['c','d','k','w'].map(i => +document.getElementById(i).textContent).join(',')");
    await waitEval(env.base, cookie, 's01', "document.getElementById('k').textContent", (v) => v === '3');
    expect(await counts('s01')).toBe('2,1,3,1'); // 2 clics + 1 doble clic + 3 teclas + 1 rueda
    expect(await counts('s02')).toBe('0,0,0,0');
  });

  it('MSL-06: desplazamiento vertical y horizontal', async () => {
    await c.call({ t: 'navigate', id: 's01', url: `http://127.0.0.1:${TP}/scroll` });
    await waitEval(env.base, cookie, 's01', "!!document.getElementById('pos')", (v) => v);
    c.input('s01', { k: 'wheel', x: 100, y: 100, dx: 300, dy: 500, mods: 0 });
    // En emulación móvil la página ancha agranda el viewport de diseño: la rueda desplaza el
    // viewport visual, igual que en un teléfono real. Se mide visualViewport, no scrollX/Y.
    const pos = await waitEval(env.base, cookie, 's01', "visualViewport.pageLeft + ',' + visualViewport.pageTop", (v) => v !== '0,0');
    expect(pos).toBe('300,500');
  });

  it('MSL-06: carga de archivo de prueba autorizado', async () => {
    await c.call({ t: 'navigate', id: 's02', url: `http://127.0.0.1:${TP}/upload` });
    const p = await centerOf(env.base, cookie, 's02', '#archivo');
    c.input('s02', { k: 'mouse', type: 'down', ...p, button: 'left', clickCount: 1, mods: 0 });
    c.input('s02', { k: 'mouse', type: 'up', ...p, button: 'left', clickCount: 1, mods: 0 });
    await c.waitState('s02', (s) => !!s.pendingFileChooser);
    await expect(c.call({ t: 'fileChoose', id: 's02', file: '../../package.json' })).rejects.toThrow(/no autorizado/);
    // el rechazo consume el selector: volver a abrirlo
    c.input('s02', { k: 'mouse', type: 'down', ...p, button: 'left', clickCount: 1, mods: 0 });
    c.input('s02', { k: 'mouse', type: 'up', ...p, button: 'left', clickCount: 1, mods: 0 });
    await c.waitState('s02', (s) => !!s.pendingFileChooser);
    await c.call({ t: 'fileChoose', id: 's02', file: 'foto-prueba-vehiculo.png' });
    const b = await centerOf(env.base, cookie, 's02', '#subir');
    c.input('s02', { k: 'mouse', type: 'down', ...b, button: 'left', clickCount: 1, mods: 0 });
    c.input('s02', { k: 'mouse', type: 'up', ...b, button: 'left', clickCount: 1, mods: 0 });
    expect(await waitEval(env.base, cookie, 's02', "document.getElementById('upload-result')?.textContent", (v) => !!v)).toContain('foto-prueba-vehiculo.png');
  });
});

describe('refresco', () => {
  it('CA-03: refrescar la sesión 03 no recarga las demás', async () => {
    for (const id of ['s01', 's02', 's04']) await c.call({ t: 'navigate', id, url: `http://127.0.0.1:${TP}/` });
    await c.call({ t: 'navigate', id: 's03', url: `http://127.0.0.1:${TP}/login` });
    await sleep(800);
    const ids = ['s01', 's02', 's03', 's04'];
    const before = await Promise.all(ids.map((id) => ev(id, 'document.body.dataset.loadId')));
    await c.call({ t: 'reloadMany', ids: ['s03'] });
    await waitEval(env.base, cookie, 's03', 'document.body.dataset.loadId', (v) => v && v !== before[2]);
    const after = await Promise.all(ids.map((id) => ev(id, 'document.body.dataset.loadId')));
    expect(after[0]).toBe(before[0]); expect(after[1]).toBe(before[1]); expect(after[3]).toBe(before[3]);
    expect(after[2]).not.toBe(before[2]);
  });

  it('MSL-14: advierte antes de perder un formulario modificado', async () => {
    await waitEval(env.base, cookie, 's01', "!!document.getElementById('nota')", (v) => v);
    await ev('s01', "document.getElementById('nota').value = 'borrador'");
    const r = await c.call<{ reloaded: string[]; dirty: string[] }>({ t: 'reloadMany', ids: ['s01', 's02'] });
    expect(r.dirty).toEqual(['s01']); expect(r.reloaded).toEqual([]);
    expect(await ev('s01', "document.getElementById('nota').value")).toBe('borrador');
  });

  it('MSL-16: refresco selectivo con confirmación forzada solo de las elegidas', async () => {
    const before = await Promise.all(['s01', 's02', 's04'].map((id) => ev(id, 'document.body.dataset.loadId')));
    const r = await c.call<{ reloaded: string[] }>({ t: 'reloadMany', ids: ['s01', 's02'], force: true });
    expect(r.reloaded.sort()).toEqual(['s01', 's02']);
    await waitEval(env.base, cookie, 's01', 'document.body.dataset.loadId', (v) => v && v !== before[0]);
    expect(await ev('s04', 'document.body.dataset.loadId')).toBe(before[2]);
    // la autenticación sobrevive a la recarga
    expect(await waitEval(env.base, cookie, 's01', "document.querySelector('#who')?.textContent", (v) => !!v)).toContain('recepcion');
  });

  it('MSL-17: refresco automático configurable, desactivado por defecto', async () => {
    expect(c.states.get('s04')!.autoRefreshSec).toBe(0);
    await c.call({ t: 'autoRefresh', id: 's04', sec: 1 }); // por debajo del mínimo: se desactiva
    expect((await c.waitState('s04', () => true)).autoRefreshSec).toBe(0);
    const before = await ev('s04', 'document.body.dataset.loadId');
    await c.call({ t: 'autoRefresh', id: 's04', sec: 5 });
    await waitEval(env.base, cookie, 's04', 'document.body.dataset.loadId', (v) => v && v !== before, 9000);
    await c.call({ t: 'autoRefresh', id: 's04', sec: 0 });
  });
});

describe('transmisión visual (MSL-18/19)', () => {
  it('ocultar una sesión suspende fotogramas sin cerrar ni recargar la página', async () => {
    c.send({ t: 'view', tiers: { s01: 'high', s02: 'hidden', s03: 'thumb', s04: 'hidden' } });
    await sleep(800);
    const loadId = await ev('s02', 'document.body.dataset.loadId');
    c.frames.clear();
    await ev('s02', "document.body.style.background = 'red'");
    await ev('s01', "document.body.style.background = 'blue'");
    await sleep(800);
    expect(c.frames.get('s02') ?? 0).toBe(0);
    expect(c.frames.get('s01') ?? 0).toBeGreaterThan(0);
    expect(await ev('s02', 'document.body.dataset.loadId')).toBe(loadId);
    c.send({ t: 'view', tiers: { s02: 'medium' } });
    await sleep(800);
    expect(c.frames.get('s02') ?? 0).toBeGreaterThan(0);
  });
});

describe('seguridad de navegación (SSRF)', () => {
  it('rechaza URLs no autorizadas', async () => {
    await expect(c.call({ t: 'navigate', id: 's01', url: 'http://169.254.169.254/' })).rejects.toThrow(/no autorizado/);
    await expect(c.call({ t: 'navigate', id: 's01', url: 'file:///etc/passwd' })).rejects.toThrow(/Esquema/);
  });
  it('bloquea redirecciones hacia destinos no autorizados', async () => {
    await c.call({ t: 'navigate', id: 's03', url: `http://127.0.0.1:${TP}/redirect?to=${encodeURIComponent('http://127.0.0.2:' + TP + '/health')}` });
    const s = await c.waitState('s03', (x) => x.status === 'error');
    expect(s.error).toMatch(/ERR_BLOCKED_BY_CLIENT/);
    expect(env.lab.log.all().some((e) => e.type === 'seguridad' && e.message.includes('127.0.0.2'))).toBe(true);
  });
});

describe('errores y recuperación', () => {
  it('CA-12: detecta y muestra un error real de conexión', async () => {
    await c.call({ t: 'navigate', id: 's03', url: 'http://127.0.0.1:4999/' });
    const s = await c.waitState('s03', (x) => x.status === 'error' && !!x.error?.includes('ERR_CONNECTION_REFUSED'));
    expect(s.error).toMatch(/Error de conexión/);
  });

  it('CA-10: recupera una sesión con crash sin afectar las demás y conserva la autenticación', async () => {
    const others = await Promise.all(['s02', 's04'].map((id) => ev(id, 'document.body.dataset.loadId')));
    await fetch(`${env.base}/api/test/crash/s01`, { method: 'POST', headers: { cookie } });
    await c.waitState('s01', (s) => s.status === 'error' && !!s.error?.includes('crash'));
    const r = await c.call<{ mode: string; authPreserved: boolean }>({ t: 'action', id: 's01', action: 'recover' });
    expect(r).toEqual({ mode: 'page', authPreserved: true });
    expect(await waitEval(env.base, cookie, 's01', "document.querySelector('#who')?.textContent", (v) => !!v)).toContain('recepcion');
    expect(await Promise.all(['s02', 's04'].map((id) => ev(id, 'document.body.dataset.loadId')))).toEqual(others);
  });

  it('MSL-22: pérdida del proceso del navegador -> recuperación con contexto nuevo (requiere autenticarse)', async () => {
    await fetch(`${env.base}/api/test/kill-browser/s03`, { method: 'POST', headers: { cookie } });
    // las 4 sesiones de esta prueba comparten un navegador (5 contextos por navegador, ADR-004)
    await c.waitState('s03', (s) => s.status === 'error' && !!s.error?.includes('proceso del navegador'));
    for (const id of ['s01', 's02', 's03', 's04']) {
      const r = await c.call<{ mode: string; authPreserved: boolean }>({ t: 'action', id, action: 'recover' });
      expect(r).toEqual({ mode: 'context', authPreserved: false });
    }
    expect(await waitEval(env.base, cookie, 's01', "document.querySelector('#who')?.textContent", (v) => !!v)).toBe('Sin sesión');
    expect(await loginViaInput(c, env.base, cookie, 's01', 'recepcion')).toContain('recepcion');
    expect(await loginViaInput(c, env.base, cookie, 's02', 'supervisor')).toContain('supervisor');
  });

  it('reinicio individual: contexto nuevo y autenticación descartada', async () => {
    await c.call({ t: 'action', id: 's04', action: 'restart' });
    expect(await waitEval(env.base, cookie, 's04', "document.querySelector('#who')?.textContent", (v) => !!v)).toBe('Sin sesión');
    expect(await ev('s02', "document.querySelector('#who')?.textContent")).toContain('supervisor');
  });
});

describe('evidencias (CA-11, MSL-24/26)', () => {
  it('captura identificada por sesión y exportable sin datos sensibles', async () => {
    await c.call({ t: 'navigate', id: 's02', url: `http://127.0.0.1:${TP}/?token=SECRETO123` });
    await sleep(500);
    const recs = await c.call<EvidenceRecord[]>({ t: 'capture', ids: ['s01', 's02'], testId: 'CA-11' });
    expect(recs.map((r) => r.sessionIndex)).toEqual([1, 2]);
    expect(recs[1].url).toBe(`http://127.0.0.1:${TP}/?token=***`);
    expect(recs[0].profile).toBe('Recepción');
    const png = fs.readFileSync(path.join(env.dataDir, 'evidence', recs[0].file));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    const csv = await (await fetch(`${env.base}/api/export/evidence.csv`, { headers: { cookie } })).text();
    expect(csv).toContain('CA-11'); expect(csv).not.toContain('SECRETO123');
    const evs = await (await fetch(`${env.base}/api/export/events.json`, { headers: { cookie } })).text();
    expect(evs).not.toContain('SECRETO123'); expect(evs).not.toContain('demo');
    expect((await fetch(`${env.base}/api/evidence/file/${encodeURIComponent('../workspace.json')}`, { headers: { cookie } })).status).toBe(404);
    const report = await (await fetch(`${env.base}/api/export/report.html`, { headers: { cookie } })).text();
    expect(report).toContain('Prueba CA-11');
  });
});
