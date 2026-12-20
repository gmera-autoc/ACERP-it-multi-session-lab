import crypto from 'node:crypto';
import path from 'node:path';
import type { SubresourceMode } from './security/urlPolicy';

export interface LabConfig {
  host: string;
  port: number;
  accessToken: string;
  tokenGenerated: boolean;
  allowedHosts: string;
  subresources: SubresourceMode;
  contextsPerBrowser: number;
  dataDir: string;
  fixturesDir: string;
  webDist: string;
  testHooks: boolean;
  connectConcurrency: number;
  tlsCert?: string;
  tlsKey?: string;
  allowInsecureNetwork: boolean;
  allowedClients: string[]; // IP de los equipos que pueden abrir la consola; vacío = sin restricción por IP
}

/** Normaliza IPv4 mapeada en IPv6 (::ffff:192.168.1.5 → 192.168.1.5). */
export const normalizeIp = (ip: string) => ip.replace(/^::ffff:/i, '').toLowerCase();

/** El equipo local siempre puede entrar; los demás solo si están en la lista (cuando la lista existe). */
export function clientAllowed(remote: string | undefined, allowed: string[]): boolean {
  if (!allowed.length) return true;
  const ip = normalizeIp(remote || '');
  return ip === '127.0.0.1' || ip === '::1' || allowed.includes(ip);
}

export const isLoopback = (h: string) => h === '127.0.0.1' || h === 'localhost' || h === '::1';

/** Escuchar en la red sin TLS expondría token y cookie en claro: se exige TLS o una excepción explícita. */
export function assertSafeExposure(cfg: Pick<LabConfig, 'host' | 'tlsCert' | 'tlsKey' | 'allowInsecureNetwork'>) {
  if ((cfg.tlsCert && !cfg.tlsKey) || (!cfg.tlsCert && cfg.tlsKey)) throw new Error('MSL_TLS_CERT y MSL_TLS_KEY deben definirse juntos');
  if (!isLoopback(cfg.host) && !cfg.tlsCert && !cfg.allowInsecureNetwork)
    throw new Error(`MSL_HOST=${cfg.host} expone la consola en la red sin cifrar. Configure MSL_TLS_CERT y MSL_TLS_KEY, o defina MSL_ALLOW_INSECURE_NETWORK=1 solo en una red de pruebas aislada.`);
}

export function loadConfig(env = process.env): LabConfig {
  const root = path.resolve(import.meta.dirname, '../..');
  const token = env.MSL_ACCESS_TOKEN || crypto.randomBytes(18).toString('base64url');
  return {
    // Solo bucle local por defecto: exponer requiere decisión explícita (MSL_HOST).
    host: env.MSL_HOST || '127.0.0.1',
    port: Number(env.MSL_PORT || 4700),
    accessToken: token,
    tokenGenerated: !env.MSL_ACCESS_TOKEN,
    allowedHosts: env.MSL_ALLOWED_HOSTS || '127.0.0.1:4600,localhost:4600',
    subresources: env.MSL_SUBRESOURCES === 'public' ? 'public' : 'allowlist',
    // Decisión basada en medición (docs/04-decisions/ADR-004): 5 contextos por navegador (3 navegadores para 15 sesiones).
    contextsPerBrowser: Math.min(15, Math.max(1, Number(env.MSL_CONTEXTS_PER_BROWSER || 5))),
    dataDir: path.resolve(env.MSL_DATA_DIR || path.join(root, 'data')),
    fixturesDir: path.resolve(env.MSL_FIXTURES_DIR || path.join(root, 'fixtures/uploads')),
    webDist: path.join(root, 'web/dist'),
    testHooks: env.MSL_TEST_HOOKS === '1',
    connectConcurrency: Math.min(8, Math.max(1, Number(env.MSL_CONNECT_CONCURRENCY || 3))),
    tlsCert: env.MSL_TLS_CERT ? path.resolve(root, env.MSL_TLS_CERT) : undefined,
    tlsKey: env.MSL_TLS_KEY ? path.resolve(root, env.MSL_TLS_KEY) : undefined,
    allowInsecureNetwork: env.MSL_ALLOW_INSECURE_NETWORK === '1',
    allowedClients: (env.MSL_ALLOWED_CLIENTS || '').split(',').map((s) => normalizeIp(s.trim())).filter(Boolean),
  };
}
