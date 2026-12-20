// Orquestación de las 15 sesiones: configuración persistente del espacio de
// trabajo, operaciones masivas con concurrencia limitada y evidencias.
import fs from 'node:fs';
import path from 'node:path';
import { deviceFromProfile, sanitizeDevice } from '../../../shared/devices';
import { MAX_SESSIONS, type Environment, type SessionConfig, type SessionState, type ViewTier, type WorkspaceConfig, type EvidenceRecord } from '../../../shared/protocol';
import { safeId, safeLabel, sanitizeUrl } from '../security/sanitize';
import type { UrlPolicy } from '../security/urlPolicy';
import type { EventLog } from '../monitor/eventLog';
import type { EvidenceStore } from '../evidence/evidenceStore';
import type { BrowserPool } from './browserPool';
import { LabSession } from './session';

const DEFAULT_PROFILES = ['Recepción', 'Supervisor', 'Técnico 01', 'Técnico 02', 'Almacén', 'Cotización', 'Control de calidad',
  'Administración', 'Entrega', 'Configurable 10', 'Configurable 11', 'Configurable 12', 'Configurable 13', 'Configurable 14', 'Configurable 15'];
const ENVS: Environment[] = ['desarrollo', 'pruebas', 'qa', 'preproduccion'];

export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = { status: 'fulfilled', value: await fn(items[idx]) }; } catch (e) { out[idx] = { status: 'rejected', reason: e }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

interface Persisted { workspace: WorkspaceConfig; sessions: SessionConfig[] }

export class SessionManager {
  workspace: WorkspaceConfig;
  readonly sessions: LabSession[] = [];
  private file: string;
  private clientTiers = new Map<string, Record<string, ViewTier>>();
  private ticker: NodeJS.Timeout;

  constructor(private o: {
    dataDir: string; pool: BrowserPool; policy: UrlPolicy; log: EventLog; evidence: EvidenceStore; connectConcurrency: number;
    onState: (s: SessionState) => void; onFrame: (id: string, data: string, w: number, h: number) => void; onWorkspace: (w: WorkspaceConfig) => void;
  }) {
    this.file = path.join(o.dataDir, 'workspace.json');
    const saved = this.load();
    const firstAllowed = o.policy.allowedHosts[0] ?? '127.0.0.1:4600';
    this.workspace = saved?.workspace ?? {
      projectName: 'ACERP', workspaceName: 'Laboratorio multiusuario', baseUrl: `http://${firstAllowed.replace(/^https?:\/\//, '').replace(/^\*\./, '')}/login`,
      environment: 'pruebas', sessionCount: 2, defaultDeviceId: 'android', layout: 'single', refreshConcurrency: 3, testId: 'PRUEBA-001',
    };
    for (let i = 1; i <= MAX_SESSIONS; i++) {
      const id = `s${String(i).padStart(2, '0')}`;
      const cfg: SessionConfig = saved?.sessions.find((s) => s.id === id) ?? {
        id, index: i, name: `Sesión ${String(i).padStart(2, '0')}`, profile: DEFAULT_PROFILES[i - 1], device: deviceFromProfile(this.workspace.defaultDeviceId), autoRefreshSec: 0,
      };
      cfg.autoRefreshSec = 0; // el refresco automático nunca se reactiva solo al reiniciar el servidor
      this.sessions.push(new LabSession(cfg, {
        pool: o.pool, policy: o.policy, log: o.log, baseUrl: () => this.workspace.baseUrl,
        downloadsDir: path.join(o.dataDir, 'downloads'), onState: o.onState, onFrame: o.onFrame,
      }));
    }
    o.pool.onBrowserDeath((bid) => this.sessions.forEach((s) => s.browserDied(bid)));
    this.ticker = setInterval(() => this.sessions.forEach((s) => s.tick()), 5000);
  }

  private load(): Persisted | undefined {
    try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return undefined; }
  }
  private save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const data: Persisted = { workspace: this.workspace, sessions: this.sessions.map((s) => s.cfg) };
    fs.writeFileSync(this.file, JSON.stringify(data, null, 2));
  }

  get(id: string): LabSession {
    const s = this.sessions.find((x) => x.id === id);
    if (!s) throw new Error('Sesión inexistente');
    return s;
  }
  active(): LabSession[] { return this.sessions.slice(0, this.workspace.sessionCount); }
  states(): SessionState[] { return this.sessions.map((s) => s.snapshot()); }

  async connectAll() {
    this.o.log.add('inicio', `Conectando ${this.workspace.sessionCount} sesiones (concurrencia ${this.o.connectConcurrency})`);
    await mapLimit(this.active(), this.o.connectConcurrency, (s) => s.connect());
  }
  async disconnectAll() { await Promise.all(this.sessions.map((s) => s.disconnect())); }

  async reloadMany(ids: string[], force: boolean): Promise<{ reloaded: string[]; dirty: string[] }> {
    const targets = ids.map((id) => this.get(id)).filter((s) => s.isOpen);
    if (!force) {
      const dirty = (await Promise.all(targets.map(async (s) => ((await s.hasUnsavedInput()) ? s.id : null)))).filter(Boolean) as string[];
      if (dirty.length) return { reloaded: [], dirty };
    }
    await mapLimit(targets, Math.max(1, this.workspace.refreshConcurrency), (s) => s.reload(ids.length > 1 ? 'masiva' : 'manual'));
    return { reloaded: targets.map((s) => s.id), dirty: [] };
  }

  async capture(ids: string[], testIdRaw?: string): Promise<EvidenceRecord[]> {
    const testId = safeId(testIdRaw || this.workspace.testId, 'PRUEBA');
    const recs: EvidenceRecord[] = [];
    for (const s of ids.map((id) => this.get(id)).filter((x) => x.isOpen)) {
      const shot = await s.screenshot();
      const rec = this.o.evidence.add({
        testId, ts: new Date().toISOString(), sessionId: s.id, sessionIndex: s.cfg.index, sessionName: s.cfg.name, profile: s.cfg.profile,
        environment: this.workspace.environment, project: this.workspace.projectName, url: sanitizeUrl(shot.url), width: shot.width, height: shot.height,
      }, shot.png);
      this.o.log.add('captura', `Evidencia ${testId} capturada (${rec.file})`, s.id);
      recs.push(rec);
    }
    return recs;
  }

  /** Fusiona los niveles de vista de todos los clientes conectados (gana el mayor). */
  setClientView(clientId: string, tiers: Record<string, ViewTier> | null) {
    if (tiers) this.clientTiers.set(clientId, tiers); else this.clientTiers.delete(clientId);
    const rank = { hidden: 0, thumb: 1, low: 2, medium: 3, high: 4 } as const;
    for (const s of this.sessions) {
      let best: ViewTier = 'hidden';
      for (const t of this.clientTiers.values()) { const v = t[s.id]; if (v && rank[v] > rank[best]) best = v; }
      s.setTier(best);
    }
  }

  updateSession(id: string, patch: Partial<Pick<SessionConfig, 'name' | 'profile' | 'urlOverride' | 'device'>>) {
    const s = this.get(id);
    if (patch.name !== undefined) s.cfg.name = safeLabel(patch.name, 40) || s.cfg.name;
    if (patch.profile !== undefined) s.cfg.profile = safeLabel(patch.profile, 40);
    if (patch.urlOverride !== undefined) {
      if (patch.urlOverride === '' || patch.urlOverride === null) s.cfg.urlOverride = undefined;
      else {
        const v = this.o.policy.validateNavigation(patch.urlOverride);
        if (!v.ok) throw new Error(v.reason);
        s.cfg.urlOverride = v.url;
      }
    }
    if (patch.device) void s.setDevice(sanitizeDevice(patch.device, s.cfg.device));
    this.save();
    this.o.onState(s.snapshot());
  }

  updateWorkspace(patch: Partial<WorkspaceConfig>) {
    const w = { ...this.workspace };
    if (patch.projectName !== undefined) w.projectName = safeLabel(patch.projectName, 60) || w.projectName;
    if (patch.workspaceName !== undefined) w.workspaceName = safeLabel(patch.workspaceName, 60) || w.workspaceName;
    if (patch.baseUrl !== undefined) {
      const v = this.o.policy.validateNavigation(patch.baseUrl);
      if (!v.ok) throw new Error(v.reason);
      w.baseUrl = v.url!;
    }
    if (patch.environment !== undefined) {
      if (!ENVS.includes(patch.environment)) throw new Error('Ambiente no permitido (no se admiten ambientes productivos)');
      w.environment = patch.environment;
    }
    if (patch.sessionCount !== undefined) w.sessionCount = Math.max(1, Math.min(MAX_SESSIONS, Math.round(Number(patch.sessionCount)) || 1));
    if (patch.defaultDeviceId !== undefined) w.defaultDeviceId = safeLabel(patch.defaultDeviceId, 30);
    if (patch.layout !== undefined && ['single', 'quad', 'grid', 'fullscreen', 'slots'].includes(patch.layout)) w.layout = patch.layout;
    if (patch.refreshConcurrency !== undefined) w.refreshConcurrency = Math.max(1, Math.min(8, Math.round(Number(patch.refreshConcurrency)) || 3));
    if (patch.testId !== undefined) w.testId = safeId(patch.testId, w.testId);
    const shrink = w.sessionCount < this.workspace.sessionCount;
    this.workspace = w;
    this.save();
    if (shrink) void Promise.all(this.sessions.slice(w.sessionCount).map((s) => s.disconnect()));
    this.o.log.add('configuracion', 'Configuración del espacio de trabajo actualizada');
    this.o.onWorkspace(w);
  }

  /** Aplica el dispositivo predeterminado a todas las sesiones (reinicio necesario si están abiertas). */
  applyDefaultDevice() {
    for (const s of this.sessions) void s.setDevice(deviceFromProfile(this.workspace.defaultDeviceId));
    this.save();
  }

  async shutdown() {
    clearInterval(this.ticker);
    this.save();
    await Promise.all(this.sessions.map((s) => s.disconnect(true)));
  }
}
