// Política de destinos: lista blanca de hosts para navegación y control de
// subrecursos para prevenir SSRF (incluidas redirecciones, ver ADR-005).
import net from 'node:net';

export interface HostRule { host: string; wildcard: boolean; port?: string; scheme?: 'http' | 'https' }
export type SubresourceMode = 'allowlist' | 'public';

export function parseAllowedHosts(raw: string): HostRule[] {
  return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).map((entry) => {
    let scheme: HostRule['scheme'];
    let rest = entry;
    const m = /^(https?):\/\//.exec(rest);
    if (m) { scheme = m[1] as HostRule['scheme']; rest = rest.slice(m[0].length); }
    rest = rest.replace(/\/.*$/, '');
    let host = rest; let port: string | undefined;
    const pm = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(rest);
    if (pm) { host = pm[1]; port = pm[2]; }
    const wildcard = host.startsWith('*.');
    if (wildcard) host = host.slice(2);
    return { host: host.replace(/^\[|\]$/g, ''), wildcard, port, scheme };
  });
}

function defaultPort(u: URL) { return u.port || (u.protocol === 'https:' ? '443' : '80'); }

export function hostMatches(u: URL, rules: HostRule[]): boolean {
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return rules.some((r) => {
    if (r.scheme && u.protocol !== r.scheme + ':') return false;
    if (r.port && defaultPort(u) !== r.port) return false;
    return r.wildcard ? h.endsWith('.' + r.host) : h === r.host;
  });
}

/** Direcciones privadas, de bucle local, enlace local, CGNAT o metadatos. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true;
  if (h === 'metadata.google.internal' || h === 'metadata') return true;
  const v = net.isIP(h);
  if (v === 4) {
    const [a, b] = h.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (v === 6) {
    if (h === '::1' || h === '::') return true;
    if (/^f[cd]/.test(h) || /^fe[89ab]/.test(h)) return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
    if (mapped) return isPrivateHost(mapped[1]);
  }
  // Enteros/hex que Chromium interpreta como IPv4 (p. ej. http://2130706433/).
  if (/^(0x[0-9a-f]+|\d+)$/.test(h)) return true;
  return false;
}

export interface Verdict { ok: boolean; url?: string; reason?: string }

export class UrlPolicy {
  readonly rules: HostRule[];
  constructor(allowedHostsRaw: string, readonly subresources: SubresourceMode = 'allowlist') {
    this.rules = parseAllowedHosts(allowedHostsRaw);
  }

  get allowedHosts(): string[] {
    return this.rules.map((r) => `${r.scheme ? r.scheme + '://' : ''}${r.wildcard ? '*.' : ''}${r.host}${r.port ? ':' + r.port : ''}`);
  }

  /** Valida una URL escrita por el operador antes de navegar. */
  validateNavigation(raw: string): Verdict {
    if (typeof raw !== 'string' || raw.length > 2048) return { ok: false, reason: 'URL vacía o demasiado larga' };
    let s = raw.trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
    let u: URL;
    try { u = new URL(s); } catch { return { ok: false, reason: 'URL inválida' }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, reason: `Esquema no permitido: ${u.protocol}` };
    if (u.username || u.password) return { ok: false, reason: 'No se permiten credenciales dentro de la URL' };
    if (!hostMatches(u, this.rules)) return { ok: false, reason: `Destino no autorizado: ${u.host}` };
    return { ok: true, url: u.toString() };
  }

  /** Decide si el navegador puede emitir una solicitud (incluye cada salto de redirección). */
  checkRequest(raw: string, isDocument: boolean): Verdict {
    let u: URL;
    try { u = new URL(raw); } catch { return { ok: false, reason: 'URL inválida' }; }
    if (u.protocol === 'data:' || u.protocol === 'blob:' || (u.protocol === 'about:' && u.pathname === 'blank')) return { ok: true };
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, reason: `Esquema bloqueado: ${u.protocol}` };
    if (u.username || u.password) return { ok: false, reason: 'Credenciales en URL bloqueadas' };
    if (hostMatches(u, this.rules)) return { ok: true };
    if (!isDocument && this.subresources === 'public' && !isPrivateHost(u.hostname)) return { ok: true };
    return { ok: false, reason: `Destino no autorizado: ${u.host}` };
  }
}
