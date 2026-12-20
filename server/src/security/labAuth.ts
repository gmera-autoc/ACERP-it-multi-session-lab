// Control de acceso a la consola: token de acceso -> cookie de sesión HttpOnly.
// Ningún endpoint de control de navegadores responde sin esta cookie.
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';

const COOKIE = 'msl_auth';
const TTL_MS = 12 * 3600_000;

export class LabAuth {
  private sessions = new Map<string, number>(); // id -> expira
  private attempts = new Map<string, { n: number; since: number }>();
  private tokenHash: Buffer;

  constructor(token: string, private secure = false) {
    this.tokenHash = crypto.createHash('sha256').update(token).digest();
  }

  /** Limita intentos por IP: 10 por minuto. */
  private throttled(ip: string): boolean {
    const now = Date.now();
    const a = this.attempts.get(ip);
    if (!a || now - a.since > 60_000) { this.attempts.set(ip, { n: 1, since: now }); return false; }
    a.n++;
    return a.n > 10;
  }

  login(token: unknown, ip: string): { ok: true; cookie: string } | { ok: false; status: number } {
    if (this.throttled(ip)) return { ok: false, status: 429 };
    if (typeof token !== 'string' || token.length > 256) return { ok: false, status: 401 };
    const h = crypto.createHash('sha256').update(token).digest();
    if (!crypto.timingSafeEqual(h, this.tokenHash)) return { ok: false, status: 401 };
    const id = crypto.randomBytes(32).toString('base64url');
    this.sessions.set(id, Date.now() + TTL_MS);
    return { ok: true, cookie: `${COOKIE}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${TTL_MS / 1000}${this.secure ? '; Secure' : ''}` };
  }

  logout(req: IncomingMessage): string {
    const id = this.cookieId(req);
    if (id) this.sessions.delete(id);
    return `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
  }

  private cookieId(req: IncomingMessage): string | undefined {
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === COOKIE) return v.join('=');
    }
    return undefined;
  }

  isAuthenticated(req: IncomingMessage): boolean {
    const id = this.cookieId(req);
    if (!id) return false;
    const exp = this.sessions.get(id);
    if (!exp || exp < Date.now()) { if (id) this.sessions.delete(id); return false; }
    return true;
  }

  /** Protección contra secuestro de WebSocket entre sitios: el Origin debe coincidir con el Host. */
  static sameOrigin(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin) return false;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  }
}
