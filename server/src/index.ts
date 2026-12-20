// Punto de entrada del servidor del laboratorio: API REST + WebSocket + estáticos.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ClientMsg, Metrics, ServerMsg, SessionState } from '../../shared/protocol';
import { assertSafeExposure, clientAllowed, loadConfig, type LabConfig } from './config';
import { BrowserPool } from './engine/browserPool';
import { SessionManager } from './engine/sessionManager';
import { EvidenceStore, toCsv } from './evidence/evidenceStore';
import { EventLog } from './monitor/eventLog';
import { ProcessSampler } from './monitor/metrics';
import { LabAuth } from './security/labAuth';
import { UrlPolicy } from './security/urlPolicy';

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const SEC_HEADERS = {
  'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cache-control': 'no-store',
};
const MAX_BUFFERED = 3 * 1024 * 1024;

interface Client { id: string; ws: WebSocket; pending: Map<string, ServerMsg> }

export async function startLab(cfg: LabConfig = loadConfig()) {
  assertSafeExposure(cfg);
  const tls = cfg.tlsCert && cfg.tlsKey ? { cert: fs.readFileSync(cfg.tlsCert), key: fs.readFileSync(cfg.tlsKey) } : null;
  const started = Date.now();
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  const log = new EventLog(cfg.dataDir);
  const policy = new UrlPolicy(cfg.allowedHosts, cfg.subresources);
  const auth = new LabAuth(cfg.accessToken, !!tls);
  const pool = new BrowserPool(cfg.contextsPerBrowser);
  const evidence = new EvidenceStore(cfg.dataDir);
  const sampler = new ProcessSampler();
  const clients = new Map<string, Client>();

  const send = (c: Client, m: ServerMsg) => { if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(m)); };
  const broadcast = (m: ServerMsg) => clients.forEach((c) => send(c, m));

  const mgr = new SessionManager({
    dataDir: cfg.dataDir, pool, policy, log, evidence, connectConcurrency: cfg.connectConcurrency,
    onState: (s: SessionState) => broadcast({ t: 'state', s }),
    // Fotogramas: se conserva solo el último por sesión y cliente (coalescencia con contrapresión).
    onFrame: (id, data, w, h) => clients.forEach((c) => c.pending.set(id, { t: 'frame', id, data, w, h, ts: Date.now() })),
    onWorkspace: (workspace) => broadcast({ t: 'workspace', workspace }),
  });
  log.onEvent((e) => broadcast({ t: 'event', e }));

  const flush = setInterval(() => {
    for (const c of clients.values()) {
      if (!c.pending.size || c.ws.readyState !== c.ws.OPEN) continue;
      for (const [id, m] of c.pending) {
        if (c.ws.bufferedAmount > MAX_BUFFERED) break;
        c.ws.send(JSON.stringify(m)); c.pending.delete(id);
      }
    }
  }, 25);

  const metrics = (): Metrics => {
    const st = mgr.states().slice(0, mgr.workspace.sessionCount);
    const p = sampler.sample(); const ps = pool.stats();
    return {
      ts: Date.now(), uptimeSec: Math.round((Date.now() - started) / 1000), ...p, ...ps,
      sessions: {
        configured: st.length,
        connected: st.filter((s) => !['desconectada', 'error', 'finalizada', 'conectando'].includes(s.status)).length,
        disconnected: st.filter((s) => s.status === 'desconectada' || s.status === 'finalizada').length,
        error: st.filter((s) => s.status === 'error').length,
        active: st.filter((s) => s.status === 'activa').length,
      },
    };
  };
  sampler.sample();
  const metricsTimer = setInterval(() => { if (clients.size) broadcast({ t: 'metrics', m: metrics() }); }, 2000);

  const fixtures = () => { try { return fs.readdirSync(cfg.fixturesDir).filter((f) => !f.startsWith('.')).sort(); } catch { return []; } };

  // ---------------- HTTP ----------------
  const json = (res: http.ServerResponse, code: number, body: unknown, extra: Record<string, string> = {}) => {
    res.writeHead(code, { ...SEC_HEADERS, 'content-type': 'application/json; charset=utf-8', ...extra }); res.end(JSON.stringify(body));
  };
  const readBody = (req: http.IncomingMessage, max = 16_384) => new Promise<string>((resolve, reject) => {
    let n = 0; const ch: Buffer[] = [];
    req.on('data', (d: Buffer) => { n += d.length; if (n > max) { reject(new Error('cuerpo demasiado grande')); req.destroy(); } else ch.push(d); });
    req.on('end', () => resolve(Buffer.concat(ch).toString('utf8')));
  });
  const download = (res: http.ServerResponse, name: string, type: string, body: string | Buffer) => {
    res.writeHead(200, { ...SEC_HEADERS, 'content-type': type, 'content-disposition': `attachment; filename="${name}"` }); res.end(body);
  };

  const handler: http.RequestListener = async (req, res) => {
    if (!clientAllowed(req.socket.remoteAddress, cfg.allowedClients)) {
      log.add('seguridad', `Conexión rechazada desde ${req.socket.remoteAddress} (no está en MSL_ALLOWED_CLIENTS)`, undefined, 'warn');
      res.writeHead(403, SEC_HEADERS); res.end('Equipo no autorizado'); return;
    }
    const url = new URL(req.url || '/', 'http://lab');
    const p = url.pathname;
    try {
      if (p === '/api/health') return json(res, 200, { ok: true });
      if (p === '/api/login' && req.method === 'POST') {
        if (!LabAuth.sameOrigin(req)) return json(res, 403, { error: 'origen no permitido' });
        let token: unknown; try { token = JSON.parse(await readBody(req)).token; } catch { token = undefined; }
        const r = auth.login(token, req.socket.remoteAddress || '?');
        if (!r.ok) { log.add('seguridad', 'Intento de acceso a la consola rechazado', undefined, 'warn'); return json(res, r.status, { error: r.status === 429 ? 'demasiados intentos' : 'token inválido' }); }
        return json(res, 200, { ok: true }, { 'set-cookie': r.cookie });
      }
      if (p === '/api/logout' && req.method === 'POST') return json(res, 200, { ok: true }, { 'set-cookie': auth.logout(req) });
      if (p.startsWith('/api/')) {
        if (!auth.isAuthenticated(req)) return json(res, 401, { error: 'no autenticado' });
        if (p === '/api/me') return json(res, 200, { ok: true });
        if (p === '/api/evidence') return json(res, 200, evidence.list());
        if (p.startsWith('/api/evidence/file/')) {
          const abs = evidence.resolveFile(decodeURIComponent(p.slice('/api/evidence/file/'.length)));
          if (!abs) return json(res, 404, { error: 'no encontrado' });
          res.writeHead(200, { ...SEC_HEADERS, 'content-type': 'image/png' }); return fs.createReadStream(abs).pipe(res);
        }
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        if (p === '/api/export/evidence.json') return download(res, `evidencias-${stamp}.json`, 'application/json', JSON.stringify(evidence.list(), null, 2));
        if (p === '/api/export/evidence.csv') return download(res, `evidencias-${stamp}.csv`, 'text/csv; charset=utf-8', '\ufeff' + evidence.csv());
        if (p === '/api/export/events.json') return download(res, `eventos-${stamp}.json`, 'application/json', JSON.stringify(log.all(), null, 2));
        if (p === '/api/export/events.csv') return download(res, `eventos-${stamp}.csv`, 'text/csv; charset=utf-8', '\ufeff' + toCsv(log.all(), ['ts', 'sessionId', 'type', 'level', 'message']));
        if (p === '/api/export/report.html') {
          res.writeHead(200, { ...SEC_HEADERS, 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'content-type': 'text/html; charset=utf-8' });
          return res.end(evidence.report({ project: mgr.workspace.projectName, workspace: mgr.workspace.workspaceName, environment: mgr.workspace.environment, events: log.all(), generatedAt: new Date().toISOString() }));
        }
        if (p === '/api/metrics') return json(res, 200, metrics());
        if (cfg.testHooks && req.method === 'POST') {
          const m = /^\/api\/test\/(crash|kill-browser|eval)\/(s\d\d)$/.exec(p);
          if (m) {
            const s = mgr.get(m[2]);
            if (m[1] === 'crash') { await s.crashForTest(); return json(res, 200, { ok: true }); }
            if (m[1] === 'kill-browser') { if (s.browser) await pool.killForTest(s.browser); return json(res, 200, { ok: true }); }
            if (m[1] === 'eval') return json(res, 200, { value: await s.evalForTest(JSON.parse(await readBody(req)).expr) });
          }
        }
        return json(res, 404, { error: 'no encontrado' });
      }
      // Estáticos de la consola (el shell no contiene datos; todo dato exige sesión).
      let file = path.resolve(cfg.webDist, '.' + (p === '/' ? '/index.html' : decodeURIComponent(p)));
      if (!file.startsWith(cfg.webDist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(cfg.webDist, 'index.html');
      if (!fs.existsSync(file)) { res.writeHead(503, SEC_HEADERS); return res.end('Consola no compilada: ejecute npm run build'); }
      res.writeHead(200, { ...SEC_HEADERS, 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', ...(p.startsWith('/assets/') ? { 'cache-control': 'public, max-age=31536000, immutable' } : {}) });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      json(res, 500, { error: e instanceof Error ? e.message : 'error' });
    }
  };

  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);

  // ---------------- WebSocket ----------------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    if (!clientAllowed(req.socket.remoteAddress, cfg.allowedClients) || new URL(req.url || '/', 'http://lab').pathname !== '/ws' || !auth.isAuthenticated(req) || !LabAuth.sameOrigin(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); socket.destroy(); return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    const c: Client = { id: crypto.randomUUID(), ws, pending: new Map() };
    clients.set(c.id, c);
    send(c, { t: 'hello', workspace: mgr.workspace, sessions: mgr.states(), allowedHosts: policy.allowedHosts, fixtures: fixtures(), events: log.recent(150), serverTime: Date.now() });
    for (const s of mgr.sessions) if (s.lastFrame) c.pending.set(s.id, { t: 'frame', id: s.id, ...s.lastFrame, ts: Date.now() });
    send(c, { t: 'metrics', m: metrics() });

    ws.on('message', async (raw) => {
      let m: ClientMsg;
      try { m = JSON.parse(String(raw)); } catch { return; }
      const rid = 'rid' in m ? m.rid : undefined;
      const reply = (ok: boolean, data?: unknown, error?: string) => { if (rid) send(c, { t: 'result', rid, ok, data, error }); };
      try {
        switch (m.t) {
          case 'ping': return send(c, { t: 'pong', ts: m.ts });
          case 'input': return void mgr.get(m.id).input(m.ev).catch(() => {});
          case 'view': return mgr.setClientView(c.id, m.tiers);
          case 'connectAll': await mgr.connectAll(); return reply(true);
          case 'disconnectAll': await mgr.disconnectAll(); return reply(true);
          case 'navigate': await mgr.get(m.id).navigate(m.url); return reply(true);
          case 'reloadMany': return reply(true, await mgr.reloadMany(m.ids, !!m.force));
          case 'capture': return reply(true, await mgr.capture(m.ids, m.testId));
          case 'autoRefresh': mgr.get(m.id).setAutoRefresh(m.sec); return reply(true);
          case 'fileChoose': {
            const s = mgr.get(m.id);
            let fp: string | null = null;
            if (m.file) {
              if (!fixtures().includes(m.file)) throw new Error('Archivo de prueba no autorizado');
              fp = path.join(cfg.fixturesDir, m.file);
            }
            await s.chooseFile(fp); return reply(true);
          }
          case 'dialog': await mgr.get(m.id).resolveDialog(m.accept, m.text); return reply(true);
          case 'updateSession': mgr.updateSession(m.id, m.patch); return reply(true);
          case 'updateWorkspace': {
            const prevDevice = mgr.workspace.defaultDeviceId;
            mgr.updateWorkspace(m.patch);
            if (m.patch.defaultDeviceId && m.patch.defaultDeviceId !== prevDevice) mgr.applyDefaultDevice();
            return reply(true);
          }
          case 'action': {
            const s = mgr.get(m.id);
            switch (m.action) {
              case 'connect': await s.connect(); break;
              case 'disconnect': await s.disconnect(); break;
              case 'reload': return reply(true, await mgr.reloadMany([s.id], !!m.force));
              case 'back': await s.history('back'); break;
              case 'forward': await s.history('forward'); break;
              case 'stop': await s.stop(); break;
              case 'reconnect': await s.reconnect(); break;
              case 'recover': return reply(true, await s.recover());
              case 'restart': await s.restart(); break;
              case 'rotate': await s.rotate(); break;
            }
            return reply(true);
          }
        }
      } catch (e) {
        reply(false, undefined, e instanceof Error ? e.message.split('\n')[0] : 'error');
      }
    });
    ws.on('close', () => { clients.delete(c.id); mgr.setClientView(c.id, null); });
  });

  await new Promise<void>((r) => server.listen(cfg.port, cfg.host, r));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : cfg.port;
  log.add('sistema', `Laboratorio iniciado en ${tls ? 'https' : 'http'}://${cfg.host}:${port} (contextos por navegador: ${cfg.contextsPerBrowser})`);

  const stop = async () => {
    clearInterval(flush); clearInterval(metricsTimer);
    wss.clients.forEach((w) => w.terminate());
    await mgr.shutdown();
    await pool.closeAll();
    await new Promise((r) => server.close(r));
  };
  return { port, stop, mgr, pool, log, cfg };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  // Configuración local opcional en .env (necesaria en Windows, donde `VAR=valor npm start` no existe).
  try { process.loadEnvFile(path.resolve(import.meta.dirname, '../../.env')); } catch { /* sin .env */ }
  const cfg = loadConfig();
  const lab = await startLab(cfg);
  const scheme = cfg.tlsCert ? 'https' : 'http';
  console.log(`\nTERAB-IT Multi-Session Lab escuchando en ${scheme}://${cfg.host}:${lab.port}`);
  if (cfg.host === '0.0.0.0' || cfg.host === '::') {
    const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
    for (const ip of lan) console.log(`  Desde otro equipo: ${scheme}://${ip}:${lab.port}/`);
  }
  console.log(`Equipos autorizados: ${cfg.allowedClients.length ? `este equipo y ${cfg.allowedClients.join(', ')}` : 'sin restricción por IP'}`);
  console.log(`Destinos autorizados: ${cfg.allowedHosts}`);
  if (cfg.tokenGenerated) {
    // El token generado se escribe en un archivo local con permisos 600, no en el registro.
    const tf = path.join(cfg.dataDir, 'access-token.txt');
    fs.writeFileSync(tf, cfg.accessToken + '\n', { mode: 0o600 });
    console.log(`Token de acceso generado en ${tf} (defina MSL_ACCESS_TOKEN para fijarlo)`);
  }
  const shutdown = async () => { console.log('Cerrando sesiones…'); await lab.stop(); process.exit(0); };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
}
