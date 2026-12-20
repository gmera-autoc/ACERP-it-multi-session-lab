// Arnés de pruebas: destino sintético + laboratorio en proceso + cliente WebSocket autenticado.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import type { ClientMsg, InputEvent, ServerMsg, SessionState } from '../shared/protocol';
import { loadConfig } from '../server/src/config';
import { startLab } from '../server/src/index';

export const TOKEN = 'token-de-prueba-integracion';

export async function startTarget(port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [path.resolve(import.meta.dirname, '../target-app/server.mjs')], { env: { ...process.env, TARGET_PORT: String(port) }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return child; } catch { /* aún no */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('el destino sintético no arrancó');
}

export async function startTestLab(targetPort: number, extra: Record<string, string> = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'msl-test-'));
  const cfg = loadConfig({
    MSL_PORT: '0', MSL_ACCESS_TOKEN: TOKEN, MSL_TEST_HOOKS: '1', MSL_DATA_DIR: dataDir,
    MSL_ALLOWED_HOSTS: `127.0.0.1:${targetPort},127.0.0.1:4999`, ...extra,
  });
  const lab = await startLab(cfg);
  lab.mgr.updateWorkspace({ baseUrl: `http://127.0.0.1:${targetPort}/login` });
  return { lab, dataDir, base: `http://127.0.0.1:${lab.port}` };
}

export async function loginCookie(base: string, token = TOKEN): Promise<{ status: number; cookie: string }> {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ token }) });
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}

export class LabClient {
  ws!: WebSocket;
  states = new Map<string, SessionState>();
  frames = new Map<string, number>();
  private rid = 0;
  private pending = new Map<string, (m: Extract<ServerMsg, { t: 'result' }>) => void>();

  static async open(base: string, cookie: string): Promise<LabClient> {
    const c = new LabClient();
    c.ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie, origin: base } });
    await new Promise<void>((res, rej) => {
      c.ws.on('message', (raw) => {
        const m = JSON.parse(String(raw)) as ServerMsg;
        if (m.t === 'hello') { m.sessions.forEach((s) => c.states.set(s.id, s)); res(); }
        if (m.t === 'state') c.states.set(m.s.id, m.s);
        if (m.t === 'frame') c.frames.set(m.id, (c.frames.get(m.id) ?? 0) + 1);
        if (m.t === 'result') { const f = c.pending.get(m.rid); c.pending.delete(m.rid); f?.(m); }
      });
      c.ws.on('error', rej);
      c.ws.on('unexpected-response', (_req, r) => rej(new Error(`HTTP ${r.statusCode}`)));
    });
    return c;
  }

  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)); }

  async call<T = unknown>(m: ClientMsg): Promise<T> {
    const rid = `t${++this.rid}`;
    const r = await new Promise<Extract<ServerMsg, { t: 'result' }>>((res) => { this.pending.set(rid, res); this.send({ ...m, rid } as ClientMsg); });
    if (!r.ok) throw new Error(r.error);
    return r.data as T;
  }

  async waitState(id: string, pred: (s: SessionState) => boolean, ms = 20_000): Promise<SessionState> {
    const end = Date.now() + ms;
    while (Date.now() < end) { const s = this.states.get(id); if (s && pred(s)) return s; await sleep(50); }
    throw new Error(`timeout esperando estado de ${id}: ${JSON.stringify(this.states.get(id)?.status)} ${this.states.get(id)?.error ?? ''}`);
  }

  input(id: string, ev: InputEvent) { this.send({ t: 'input', id, ev }); }

  close() { this.ws.close(); }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Evalúa una expresión en la página de una sesión (gancho de prueba, MSL_TEST_HOOKS=1). */
export async function evalIn(base: string, cookie: string, id: string, expr: string): Promise<any> {
  const r = await fetch(`${base}/api/test/eval/${id}`, { method: 'POST', headers: { cookie }, body: JSON.stringify({ expr }) });
  return (await r.json()).value;
}

export async function waitEval(base: string, cookie: string, id: string, expr: string, pred: (v: any) => boolean, ms = 15_000) {
  const end = Date.now() + ms; let v: any;
  while (Date.now() < end) { try { v = await evalIn(base, cookie, id, expr); if (pred(v)) return v; } catch { /* navegando */ } await sleep(100); }
  throw new Error(`timeout: ${expr} => ${JSON.stringify(v)}`);
}

/** Centro de un elemento en coordenadas CSS del viewport emulado. */
export async function centerOf(base: string, cookie: string, id: string, selector: string) {
  return waitEval(base, cookie, id, `(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null })()`, (v) => !!v);
}

/** Inicia sesión en el destino sintético usando SOLO eventos de entrada del laboratorio (clic + teclado). */
export async function loginViaInput(c: LabClient, base: string, cookie: string, id: string, user: string, touch = false) {
  await waitEval(base, cookie, id, `!!document.querySelector('#usuario')`, (v) => v === true);
  const tap = async (sel: string) => {
    const p = await centerOf(base, cookie, id, sel);
    if (touch) { c.input(id, { k: 'touch', type: 'start', ...p }); c.input(id, { k: 'touch', type: 'end', ...p }); }
    else { c.input(id, { k: 'mouse', type: 'down', ...p, button: 'left', clickCount: 1, mods: 0 }); c.input(id, { k: 'mouse', type: 'up', ...p, button: 'left', clickCount: 1, mods: 0 }); }
    await waitEval(base, cookie, id, `document.activeElement?.matches(${JSON.stringify(sel)})`, (v) => v === true, 5000);
  };
  const type = (text: string) => { for (const ch of text) { c.input(id, { k: 'key', type: 'down', key: ch, code: '' }); c.input(id, { k: 'key', type: 'up', key: ch, code: '' }); } };
  await tap('#usuario'); type(user);
  await tap('#clave'); type('demo');
  c.input(id, { k: 'key', type: 'down', key: 'Enter', code: 'Enter' }); c.input(id, { k: 'key', type: 'up', key: 'Enter', code: 'Enter' });
  return waitEval(base, cookie, id, `document.querySelector('#welcome')?.textContent`, (v) => typeof v === 'string' && v.includes(user));
}
