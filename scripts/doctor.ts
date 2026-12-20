// Diagnóstico del equipo de pruebas: `npm run doctor`.
// Verifica lo necesario para ejecutar el laboratorio. Solo lee y prueba; lo único que crea es la carpeta de datos si falta.
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { assertSafeExposure, isLoopback, loadConfig } from '../server/src/config';
import { UrlPolicy } from '../server/src/security/urlPolicy';

const root = path.resolve(import.meta.dirname, '..');
try { process.loadEnvFile(path.join(root, '.env')); } catch { /* sin .env: se usan valores por defecto */ }

type Level = 'OK' | 'AVISO' | 'FALLO';
const results: { level: Level; item: string; detail: string }[] = [];
const add = (level: Level, item: string, detail: string) => { results.push({ level, item, detail }); console.log(`[${level.padEnd(5)}] ${item}: ${detail}`); };

// Memoria medida con 15 sesiones en la topología 3×5 (docs/04-decisions/ADR-004), con destino sintético.
const MEASURED_15_MB = 2931;

console.log('TERAB-IT Multi-Session Lab — diagnóstico del equipo de pruebas\n');

const [maj, min] = process.versions.node.split('.').map(Number);
if (maj > 20 || (maj === 20 && min >= 12)) add('OK', 'Node.js', process.version);
else add('FALLO', 'Node.js', `${process.version}; se requiere 20.12 o superior (recomendado 22 LTS)`);

add('OK', 'Sistema', `${os.platform()} ${os.release()} · ${os.cpus().length} núcleos · ${Math.round(os.totalmem() / 1048576)} MB RAM`);

const cfg = loadConfig();
try { assertSafeExposure(cfg); add('OK', 'Exposición', `${cfg.tlsCert ? 'https' : 'http'}://${cfg.host}:${cfg.port}${cfg.allowInsecureNetwork && !cfg.tlsCert ? ' (sin cifrar, autorizado por MSL_ALLOW_INSECURE_NETWORK)' : ''}`); }
catch (e) { add('FALLO', 'Exposición', (e as Error).message); }
if (cfg.tlsCert) for (const f of [cfg.tlsCert, cfg.tlsKey!]) {
  try { fs.accessSync(f, fs.constants.R_OK); add('OK', 'TLS', `legible: ${f}`); } catch { add('FALLO', 'TLS', `no se puede leer ${f}`); }
}
if (cfg.tlsCert) {
  try {
    const x = new crypto.X509Certificate(fs.readFileSync(cfg.tlsCert));
    const now = Date.now(); const until = Date.parse(x.validTo);
    if (now < Date.parse(x.validFrom) || now > until) add('FALLO', 'Certificado', `fuera de vigencia (${x.validFrom} → ${x.validTo}); regenere con npm run tls:create -- --ip <IP> --force`);
    else if (until - now < 30 * 86400_000) add('AVISO', 'Certificado', `vence pronto: ${x.validTo}`);
    else add('OK', 'Certificado', `vigente hasta ${x.validTo}; válido para ${x.subjectAltName}`);
    if (!isLoopback(cfg.host) && cfg.host !== '0.0.0.0' && cfg.host !== '::') {
      const ok = net.isIP(cfg.host) ? x.checkIP(cfg.host) : x.checkHost(cfg.host);
      add(ok ? 'OK' : 'FALLO', 'Certificado', ok ? `cubre ${cfg.host}` : `no cubre ${cfg.host}; el navegador del Director lo rechazará`);
    } else if (cfg.host === '0.0.0.0' || cfg.host === '::') {
      const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
      const covered = lan.filter((ip) => x.checkIP(ip));
      add(covered.length ? 'OK' : 'AVISO', 'Certificado', covered.length ? `cubre la IP de red ${covered.join(', ')}` : `no cubre ninguna IP de este equipo (${lan.join(', ') || 'sin IPv4 de red'}); ¿cambió la IP?`);
    }
  } catch (e) { add('FALLO', 'Certificado', `no se pudo leer: ${(e as Error).message}`); }
}
if (!isLoopback(cfg.host)) {
  if (cfg.allowedClients.length) add('OK', 'Equipos autorizados', cfg.allowedClients.join(', '));
  else add('AVISO', 'Equipos autorizados', 'MSL_ALLOWED_CLIENTS vacío: cualquier equipo de la red puede llegar a la pantalla de acceso (sigue haciendo falta el token)');
}
if (cfg.tokenGenerated) add('AVISO', 'Token de acceso', 'MSL_ACCESS_TOKEN no definido: se generará uno al iniciar (data/access-token.txt)');
else if (cfg.accessToken.length < 16) add('AVISO', 'Token de acceso', 'tiene menos de 16 caracteres; use uno más largo');
else add('OK', 'Token de acceso', 'definido (no se muestra)');

const policy = new UrlPolicy(cfg.allowedHosts, cfg.subresources);
add(policy.allowedHosts.length ? 'OK' : 'FALLO', 'Destinos autorizados', policy.allowedHosts.join(', ') || 'ninguno');

try { fs.mkdirSync(cfg.dataDir, { recursive: true }); fs.accessSync(cfg.dataDir, fs.constants.W_OK); add('OK', 'Datos', `escribible: ${cfg.dataDir}`); }
catch { add('FALLO', 'Datos', `no se puede escribir en ${cfg.dataDir}`); }

if (fs.existsSync(path.join(cfg.webDist, 'index.html'))) add('OK', 'Consola compilada', cfg.webDist);
else add('FALLO', 'Consola compilada', 'falta web/dist: ejecute npm run build');

const files = fs.existsSync(cfg.fixturesDir) ? fs.readdirSync(cfg.fixturesDir).filter((f) => !f.startsWith('.')) : [];
add(files.length ? 'OK' : 'AVISO', 'Archivos de prueba', files.length ? `${files.length} en ${cfg.fixturesDir}` : 'ninguno (las cargas de archivo no tendrán opciones)');

const portFree = await new Promise<boolean>((res) => {
  const s = net.createServer().once('error', () => res(false)).once('listening', () => s.close(() => res(true)));
  s.listen(cfg.port, cfg.host);
});
add(portFree ? 'OK' : 'AVISO', 'Puerto', portFree ? `${cfg.host}:${cfg.port} libre` : `${cfg.host}:${cfg.port} ocupado (¿laboratorio ya iniciado?)`);

try {
  const t0 = Date.now();
  const b = await chromium.launch();
  const ctx = await b.newContext(); const p = await ctx.newPage(); await p.setContent('<p>ok</p>');
  await b.close();
  add('OK', 'Chromium', `inicia en ${Date.now() - t0} ms (Playwright ${(await import('playwright/package.json', { with: { type: 'json' } })).default.version})`);
} catch (e) {
  add('FALLO', 'Chromium', `no inicia: ${(e as Error).message.split('\n')[0]}. Ejecute: npm run setup:browser`);
}

// URL principal: la guardada en la configuración o la del primer destino autorizado.
let baseUrl = '';
try { baseUrl = JSON.parse(fs.readFileSync(path.join(cfg.dataDir, 'workspace.json'), 'utf8')).workspace.baseUrl; } catch { /* sin configuración guardada */ }
const targets = baseUrl ? [baseUrl] : policy.allowedHosts.filter((h) => !h.includes('*')).map((h) => (/^https?:\/\//.test(h) ? h : `http://${h}`) + '/');
for (const u of targets) {
  const v = policy.validateNavigation(u);
  if (!v.ok) { add('FALLO', 'Destino', `${u}: ${v.reason}`); continue; }
  try {
    const r = await fetch(v.url!, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(8000) });
    add(r.status < 500 ? 'OK' : 'AVISO', 'Destino alcanzable', `${new URL(v.url!).origin} → HTTP ${r.status}`);
  } catch (e) {
    add('AVISO', 'Destino alcanzable', `${new URL(v.url!).origin} no responde (${(e as Error).message}). ¿Está iniciado el destino o es accesible desde este equipo?`);
  }
}

const freeMB = Math.round(os.freemem() / 1048576);
const need = Math.round(MEASURED_15_MB * 1.5);
if (freeMB >= need) add('OK', 'Memoria para 15 sesiones', `${freeMB} MB libres (medido: ${MEASURED_15_MB} MB con destino sintético; margen ×1,5 = ${need} MB)`);
else add('AVISO', 'Memoria para 15 sesiones', `${freeMB} MB libres; se recomiendan ${need} MB. Empiece con menos sesiones y escale (2→4→8→12→15)`);
if (os.cpus().length < 4) add('AVISO', 'CPU', `${os.cpus().length} núcleos; las mediciones se hicieron con 4`);

const fails = results.filter((r) => r.level === 'FALLO').length;
const warns = results.filter((r) => r.level === 'AVISO').length;
console.log(`\nResultado: ${fails ? 'NO LISTO' : 'LISTO'} — ${fails} fallo(s), ${warns} aviso(s).`);
process.exit(fails ? 1 : 0);
