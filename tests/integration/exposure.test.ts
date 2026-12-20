// Exposición segura en un equipo de pruebas: TLS opcional, cookie Secure y rechazo de red sin cifrar.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { afterAll, describe, expect, it } from 'vitest';
import { assertSafeExposure, loadConfig } from '../../server/src/config';
import { startLab } from '../../server/src/index';
import { TOKEN } from '../helpers';

describe('exposición fuera del equipo (D-01)', () => {
  it('rechaza escuchar en la red sin TLS salvo excepción explícita', () => {
    expect(() => assertSafeExposure({ host: '0.0.0.0', allowInsecureNetwork: false })).toThrow(/sin cifrar/);
    expect(() => assertSafeExposure({ host: '192.168.1.50', allowInsecureNetwork: false })).toThrow(/MSL_TLS_CERT/);
    expect(() => assertSafeExposure({ host: '0.0.0.0', allowInsecureNetwork: true })).not.toThrow();
    expect(() => assertSafeExposure({ host: '127.0.0.1', allowInsecureNetwork: false })).not.toThrow();
    expect(() => assertSafeExposure({ host: '0.0.0.0', tlsCert: 'a.crt', allowInsecureNetwork: false })).toThrow(/juntos/);
    expect(() => assertSafeExposure({ host: '0.0.0.0', tlsCert: 'a.crt', tlsKey: 'a.key', allowInsecureNetwork: false })).not.toThrow();
  });

  it('startLab no arranca en la red sin TLS', async () => {
    await expect(startLab(loadConfig({ MSL_HOST: '0.0.0.0', MSL_PORT: '0', MSL_ACCESS_TOKEN: TOKEN, MSL_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'msl-x-')) }))).rejects.toThrow(/sin cifrar/);
  });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'msl-tls-'));
  let stop: (() => Promise<void>) | undefined;
  afterAll(async () => { await stop?.(); fs.rmSync(dir, { recursive: true, force: true }); });

  it('sirve por HTTPS/WSS con cookie Secure', async () => {
    const crt = path.join(dir, 'lab.crt'), key = path.join(dir, 'lab.key');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
    const lab = await startLab(loadConfig({ MSL_PORT: '0', MSL_ACCESS_TOKEN: TOKEN, MSL_DATA_DIR: dir, MSL_TLS_CERT: crt, MSL_TLS_KEY: key }));
    stop = lab.stop;
    const ca = fs.readFileSync(crt);
    const base = `https://127.0.0.1:${lab.port}`;
    const login = await new Promise<{ status: number; cookie: string }>((res, rej) => {
      const r = https.request(`${base}/api/login`, { method: 'POST', ca, headers: { 'content-type': 'application/json', origin: base } }, (resp) => {
        resp.resume(); res({ status: resp.statusCode!, cookie: String(resp.headers['set-cookie'] ?? '') });
      });
      r.on('error', rej); r.end(JSON.stringify({ token: TOKEN }));
    });
    expect(login.status).toBe(200);
    expect(login.cookie).toMatch(/HttpOnly; SameSite=Strict; Path=\/; Max-Age=\d+; Secure/);
    const ws = new WebSocket(`wss://127.0.0.1:${lab.port}/ws`, { ca, headers: { cookie: login.cookie.split(';')[0], origin: base } });
    const first = await new Promise<string>((res, rej) => { ws.once('message', (m) => res(JSON.parse(String(m)).t)); ws.once('error', rej); });
    expect(first).toBe('hello');
    ws.close();
  });
});
