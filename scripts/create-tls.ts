/**
 * Genera un certificado autofirmado para abrir la consola desde OTRO equipo de la red (escenario B).
 * Uso: npm run tls:create -- --ip 192.168.1.50 [--name equipo-pruebas] [--days 365] [--out certs] [--force]
 * Requiere OpenSSL: en Windows se usa el que trae Git for Windows. No contrata servicios ni usa terceros.
 * La clave privada se queda en el equipo de pruebas (certs/ está excluido de Git).
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const arg = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const fail = (m: string): never => { console.error(`ERROR: ${m}`); process.exit(1); };

const ip = arg('ip') || fail('indique la IP del equipo de pruebas en la red: --ip 192.168.1.50');
if (!net.isIP(ip)) fail(`"${ip}" no es una dirección IP válida`);
const name = arg('name');
if (name && !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(name)) fail(`"${name}" no es un nombre de equipo válido`);
const days = Number(arg('days') || 365);
if (!Number.isInteger(days) || days < 1 || days > 825) fail('--days debe estar entre 1 y 825');
const out = path.resolve(root, arg('out') || 'certs');
const crt = path.join(out, 'lab.crt');
const key = path.join(out, 'lab.key');
if (!argv.includes('--force') && (fs.existsSync(crt) || fs.existsSync(key))) fail(`ya existe un certificado en ${out}; use --force para reemplazarlo`);

function findOpenssl(): string {
  const candidates = process.platform === 'win32'
    ? ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe', 'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe']
    : ['openssl'];
  for (const c of candidates) {
    try { execFileSync(c, ['version'], { stdio: 'pipe' }); return c; } catch { /* siguiente */ }
  }
  return fail('no se encontró OpenSSL. En Windows instale Git for Windows (incluye OpenSSL) o añada openssl al PATH.');
}

const openssl = findOpenssl();
fs.mkdirSync(out, { recursive: true });
const san = [`IP:${ip}`, 'IP:127.0.0.1', 'DNS:localhost', ...(name ? [`DNS:${name}`] : [])].join(',');
execFileSync(openssl, [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256',
  '-keyout', key, '-out', crt, '-days', String(days),
  '-subj', `/CN=${name || ip}/O=TERAB-IT Multi-Session Lab (uso interno)`,
  '-addext', `subjectAltName=${san}`,
  '-addext', 'basicConstraints=critical,CA:FALSE',
  '-addext', 'keyUsage=critical,digitalSignature,keyEncipherment',
  '-addext', 'extendedKeyUsage=serverAuth',
], { stdio: 'pipe' });
try { fs.chmodSync(key, 0o600); } catch { /* Windows: permisos por ACL */ }

const x = new crypto.X509Certificate(fs.readFileSync(crt));
const rel = (p: string) => { const r = path.relative(root, p); return r.startsWith('..') || path.isAbsolute(r) ? p : r.split(path.sep).join('/'); };
console.log(`Certificado creado con ${openssl}
  Certificado: ${rel(crt)}  (este se copia al equipo del Director)
  Clave:       ${rel(key)}  (NO sale de este equipo; no la envíe por correo ni la suba a Git)
  Válido para: ${x.subjectAltName}
  Vence:       ${x.validTo}
  Huella SHA-256: ${x.fingerprint256}

Añada a .env:
  MSL_HOST=0.0.0.0
  MSL_TLS_CERT=${rel(crt)}
  MSL_TLS_KEY=${rel(key)}
  MSL_ALLOWED_CLIENTS=<IP del equipo del Director>

En el equipo del Director (Windows), confíe en el certificado una sola vez:
  certutil -user -addstore Root lab.crt
  (o doble clic en lab.crt → Instalar certificado → Usuario actual → Entidades de certificación raíz de confianza)
Compruebe que la huella mostrada por Windows coincide con la de arriba.
Luego abra: https://${ip}:<MSL_PORT>/`);
