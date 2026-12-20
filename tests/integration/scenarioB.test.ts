// Escenario B (D-01): el Director abre la consola desde otro equipo de la red.
// Comprueba el generador de certificado, el filtro de equipos (MSL_ALLOWED_CLIENTS) y HTTPS con ese certificado.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { afterAll, describe, expect, it } from 'vitest';
import { clientAllowed, loadConfig } from '../../server/src/config';
import { startLab } from '../../server/src/index';
import { TOKEN } from '../helpers';

const root = path.resolve(import.meta.dirname, '../..');
const tsx = path.join(root, 'node_modules/.bin/tsx');
const runCreate = (args: string[]) => execFileSync(tsx, ['scripts/create-tls.ts', ...args], { cwd: root, stdio: 'pipe' }).toString();
const lanIp = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;

const get = (url: string, ca: Buffer) => new Promise<number>((res, rej) => {
  https.get(url, { ca }, (r) => { r.resume(); res(r.statusCode!); }).on('error', rej);
});

describe('escenario B: acceso desde otro equipo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'msl-b-'));
  const stops: (() => Promise<void>)[] = [];
  afterAll(async () => { for (const s of stops) await s(); fs.rmSync(dir, { recursive: true, force: true }); });

  it('clientAllowed: sin lista permite todo; con lista solo esas IP y el propio equipo', () => {
    expect(clientAllowed('192.168.1.20', [])).toBe(true);
    expect(clientAllowed('::ffff:192.168.1.20', ['192.168.1.20'])).toBe(true);
    expect(clientAllowed('192.168.1.21', ['192.168.1.20'])).toBe(false);
    expect(clientAllowed('127.0.0.1', ['192.168.1.20'])).toBe(true);
    expect(clientAllowed('::1', ['192.168.1.20'])).toBe(true);
    expect(clientAllowed(undefined, ['192.168.1.20'])).toBe(false);
    expect(loadConfig({ MSL_ALLOWED_CLIENTS: ' 192.168.1.20 , ::FFFF:10.0.0.5,' }).allowedClients).toEqual(['192.168.1.20', '10.0.0.5']);
  });

  it('tls:create genera certificado con la IP, clave privada protegida y no sobrescribe', () => {
    const out = path.join(dir, 'certs');
    const ip = lanIp ?? '192.168.1.50';
    const txt = runCreate(['--ip', ip, '--name', 'lab-pruebas', '--days', '30', '--out', out]);
    expect(txt).toContain('MSL_TLS_CERT=');
    expect(txt).not.toMatch(/BEGIN .*PRIVATE KEY/);
    const x = new crypto.X509Certificate(fs.readFileSync(path.join(out, 'lab.crt')));
    expect(x.checkIP(ip)).toBe(ip);
    expect(x.checkIP('127.0.0.1')).toBe('127.0.0.1');
    expect(x.checkHost('lab-pruebas')).toBe('lab-pruebas');
    expect(x.ca).toBe(false);
    expect(Date.parse(x.validTo) - Date.now()).toBeLessThan(31 * 86400_000);
    if (process.platform !== 'win32') expect(fs.statSync(path.join(out, 'lab.key')).mode & 0o077).toBe(0);
    expect(() => runCreate(['--ip', ip, '--out', out])).toThrow();
    expect(() => runCreate(['--ip', '999.1.1.1', '--out', path.join(dir, 'x')])).toThrow();
    expect(() => runCreate(['--out', path.join(dir, 'y')])).toThrow();
  });

  it.skipIf(!lanIp)('rechaza con 403 (HTTP y WSS) a un equipo fuera de MSL_ALLOWED_CLIENTS y acepta al autorizado', async () => {
    const out = path.join(dir, 'certs');
    const ca = fs.readFileSync(path.join(out, 'lab.crt'));
    const base = (allowed: string) => ({ MSL_HOST: '0.0.0.0', MSL_PORT: '0', MSL_ACCESS_TOKEN: TOKEN, MSL_DATA_DIR: fs.mkdtempSync(path.join(dir, 'd-')),
      MSL_TLS_CERT: path.join(out, 'lab.crt'), MSL_TLS_KEY: path.join(out, 'lab.key'), MSL_ALLOWED_CLIENTS: allowed });

    const denied = await startLab(loadConfig(base('10.255.255.1')));
    stops.push(denied.stop);
    expect(await get(`https://${lanIp}:${denied.port}/api/health`, ca)).toBe(403);
    expect(await get(`https://127.0.0.1:${denied.port}/api/health`, ca)).toBe(200); // el propio equipo de pruebas siempre entra
    // Cookie válida obtenida desde el propio equipo: aun así, desde una IP no autorizada el WSS se rechaza.
    const cookie = await new Promise<string>((res, rej) => {
      const o = `https://127.0.0.1:${denied.port}`;
      const r = https.request(`${o}/api/login`, { method: 'POST', ca, headers: { 'content-type': 'application/json', origin: o } }, (resp) => {
        resp.resume(); res(String(resp.headers['set-cookie'] ?? '').split(';')[0]);
      });
      r.on('error', rej); r.end(JSON.stringify({ token: TOKEN }));
    });
    expect(cookie).toMatch(/=/);
    const tryWs = (host: string) => new Promise<string>((res) => {
      const o = `https://${host}:${denied.port}`;
      const ws = new WebSocket(`wss://${host}:${denied.port}/ws`, { ca, headers: { cookie, origin: o } });
      ws.once('message', (m) => { ws.close(); res(JSON.parse(String(m)).t); });
      ws.once('error', (e) => res(String(e.message)));
    });
    expect(await tryWs('127.0.0.1')).toBe('hello');
    expect(await tryWs(lanIp!)).toMatch(/401/);

    const allowed = await startLab(loadConfig(base(lanIp!)));
    stops.push(allowed.stop);
    expect(await get(`https://${lanIp}:${allowed.port}/api/health`, ca)).toBe(200);
  });
});
