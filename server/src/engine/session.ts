// Una sesión de navegación aislada: BrowserContext propio + página + CDP.
// El ciclo de vida del navegador es independiente de la visualización: los
// cambios de nivel de transmisión (ViewTier) nunca recargan ni cierran la página.
import fs from 'node:fs';
import path from 'node:path';
import type { BrowserContext, CDPSession, Dialog, FileChooser, Page } from 'playwright';
import { effectiveViewport } from '../../../shared/devices';
import type { DeviceConfig, InputEvent, SessionConfig, SessionState, SessionStatus, ViewTier } from '../../../shared/protocol';
import { sanitizeUrl } from '../security/sanitize';
import type { UrlPolicy } from '../security/urlPolicy';
import type { EventLog } from '../monitor/eventLog';
import type { BrowserPool } from './browserPool';

type Lifecycle = 'desconectada' | 'conectando' | 'conectada' | 'error' | 'reconectando' | 'finalizada';

// minIntervalMs limita la frecuencia sin perder el último fotograma (se envía al vencer el intervalo).
export const TIER_PARAMS: Record<Exclude<ViewTier, 'hidden'>, { quality: number; maxWidth: number; maxHeight: number; minIntervalMs: number }> = {
  high: { quality: 80, maxWidth: 1920, maxHeight: 1600, minIntervalMs: 0 },
  medium: { quality: 65, maxWidth: 1100, maxHeight: 1100, minIntervalMs: 50 },
  low: { quality: 50, maxWidth: 640, maxHeight: 640, minIntervalMs: 150 },
  thumb: { quality: 40, maxWidth: 300, maxHeight: 300, minIntervalMs: 700 },
};
const TIER_RANK: Record<ViewTier, number> = { hidden: 0, thumb: 1, low: 2, medium: 3, high: 4 };
export const maxTier = (a: ViewTier, b: ViewTier): ViewTier => (TIER_RANK[a] >= TIER_RANK[b] ? a : b);

const ACTIVE_MS = 60_000;
const IDLE_MS = 5 * 60_000;

export interface SessionDeps {
  pool: BrowserPool;
  policy: UrlPolicy;
  log: EventLog;
  baseUrl: () => string;
  downloadsDir: string;
  onState: (s: SessionState) => void;
  onFrame: (id: string, data: string, w: number, h: number) => void;
}

const MOD = { alt: 1, ctrl: 2, meta: 4, shift: 8 };

export class LabSession {
  cfg: SessionConfig;
  private life: Lifecycle = 'desconectada';
  private url = '';
  private title = '';
  private loading = false;
  private error?: string;
  private httpStatus?: number;
  private lastInputAt?: number;
  private connectedAt?: number;
  private needsRestart = false;
  private ctx?: BrowserContext;
  private page?: Page;
  private cdp?: CDPSession;
  private browserId?: string;
  private tier: ViewTier = 'hidden';
  private streaming = false;
  private gen = 0;              // invalida eventos de páginas anteriores
  private queue: Promise<unknown> = Promise.resolve();
  private autoTimer?: NodeJS.Timeout;
  private dialog?: Dialog;
  private chooser?: FileChooser;
  private lastStatus?: SessionStatus;
  lastFrame?: { data: string; w: number; h: number };
  private buttons = 0;

  constructor(cfg: SessionConfig, private deps: SessionDeps) { this.cfg = cfg; }

  get id() { return this.cfg.id; }
  get isOpen() { return !!this.page && !this.page.isClosed(); }
  get browser() { return this.browserId; }

  // ---------- estado ----------
  status(now = Date.now()): SessionStatus {
    if (this.life !== 'conectada') return this.life;
    if (this.loading) return 'cargando';
    if (this.lastInputAt && now - this.lastInputAt < ACTIVE_MS) return 'activa';
    const ref = this.lastInputAt ?? this.connectedAt ?? now;
    if (now - ref > IDLE_MS) return 'inactiva';
    return 'conectada';
  }

  snapshot(): SessionState {
    return {
      ...this.cfg, status: this.status(), url: sanitizeUrl(this.url), title: this.title.slice(0, 120), loading: this.loading,
      error: this.error, httpStatus: this.httpStatus, browserId: this.browserId, lastInputAt: this.lastInputAt,
      connectedAt: this.connectedAt, needsRestart: this.needsRestart,
      pendingDialog: this.dialog ? { type: this.dialog.type(), message: this.dialog.message().slice(0, 300) } : undefined,
      pendingFileChooser: !!this.chooser,
    };
  }

  private emit() { this.lastStatus = this.status(); this.deps.onState(this.snapshot()); }
  /** Reemite si el estado derivado (activa/inactiva) cambió con el tiempo. */
  tick() { if (this.status() !== this.lastStatus) this.emit(); }

  private setLife(l: Lifecycle, error?: string) { this.life = l; this.error = error; this.emit(); }

  private startUrl(): string { return this.cfg.urlOverride || this.deps.baseUrl(); }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => {});
    return p;
  }

  // ---------- ciclo de vida ----------
  connect(): Promise<void> {
    return this.enqueue(async () => {
      if (this.isOpen) return;
      this.setLife('conectando');
      try {
        await this.openContext();
        this.deps.log.add('conexion', `Sesión ${this.cfg.index} conectada (${this.browserId})`, this.id);
        await this.gotoInternal(this.startUrl());
      } catch (e) {
        this.fail(e, 'No se pudo conectar');
      }
    });
  }

  private async openContext() {
    const entry = await this.deps.pool.acquire();
    this.browserId = entry.id;
    const d = this.cfg.device;
    try {
      this.ctx = await entry.browser.newContext({
        viewport: effectiveViewport(d), deviceScaleFactor: d.dpr, isMobile: d.isMobile, hasTouch: d.hasTouch,
        userAgent: d.userAgent, locale: 'es-DO', timezoneId: 'America/Santo_Domingo',
        serviceWorkers: 'block', acceptDownloads: true, permissions: [],
      });
    } catch (e) { this.deps.pool.release(entry.id); this.browserId = undefined; throw e; }
    this.needsRestart = false;
    this.ctx.on('page', (p) => { if (p !== this.page) void this.adoptPopup(p); });
    await this.openPage();
    this.connectedAt = Date.now();
    this.life = 'conectada';
    this.stopAuto();
    if (this.cfg.autoRefreshSec > 0) this.startAuto();
  }

  private async openPage() {
    const gen = ++this.gen;
    const page = await this.ctx!.newPage();
    this.page = page;
    const cdp = await this.ctx!.newCDPSession(page);
    this.cdp = cdp;
    this.streaming = false;

    // Guardia de red (ADR-005): cada solicitud, incluidos los saltos de redirección.
    cdp.on('Fetch.requestPaused', (e: { requestId: string; request: { url: string }; resourceType: string }) => {
      const isDoc = e.resourceType === 'Document';
      const v = this.deps.policy.checkRequest(e.request.url, isDoc);
      if (v.ok) { cdp.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {}); return; }
      cdp.send('Fetch.failRequest', { requestId: e.requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      if (isDoc) this.deps.log.add('seguridad', `Navegación bloqueada: ${sanitizeUrl(e.request.url)} (${v.reason})`, this.id, 'warn');
    });
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });

    cdp.on('Page.screencastFrame', (f: { data: string; sessionId: number; metadata: { deviceWidth: number; deviceHeight: number } }) => {
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
      if (gen !== this.gen) return;
      const w = Math.round(f.metadata.deviceWidth), h = Math.round(f.metadata.deviceHeight);
      this.lastFrame = { data: f.data, w, h };
      this.pushFrame();
    });

    const main = () => page.mainFrame();
    page.on('framenavigated', (fr) => {
      if (gen !== this.gen || fr !== main()) return;
      this.url = fr.url();
      this.deps.log.add('navegacion', `Navegó a ${sanitizeUrl(this.url)}`, this.id);
      this.emit();
    });
    page.on('request', (r) => { if (gen === this.gen && r.isNavigationRequest() && r.frame() === main()) { this.loading = true; this.emit(); } });
    page.on('response', (r) => {
      if (gen !== this.gen || !r.request().isNavigationRequest() || r.frame() !== main()) return;
      this.httpStatus = r.status();
      if (r.status() >= 500) this.deps.log.add('error', `HTTP ${r.status()} en ${sanitizeUrl(r.url())}`, this.id, 'warn');
    });
    page.on('load', () => {
      if (gen !== this.gen) return;
      this.loading = false;
      if (this.life === 'error' && !this.page?.isClosed()) this.life = 'conectada';
      page.title().then((t) => { this.title = t; this.emit(); }).catch(() => this.emit());
    });
    page.on('requestfailed', (r) => {
      if (gen !== this.gen || !r.isNavigationRequest() || r.frame() !== main()) return;
      const err = r.failure()?.errorText ?? 'fallo de red';
      this.loading = false;
      if (err.includes('ERR_ABORTED')) { this.emit(); return; } // detenida por el usuario o sustituida
      this.error = `Error de conexión: ${err} (${sanitizeUrl(r.url())})`;
      this.life = 'error';
      this.deps.log.add('error', this.error, this.id, 'error');
      this.emit();
    });
    page.on('crash', () => {
      if (gen !== this.gen) return;
      this.streaming = false;
      this.setLife('error', 'La página dejó de responder (crash del renderizador)');
      this.deps.log.add('error', 'Crash del renderizador', this.id, 'error');
    });
    page.on('close', () => {
      if (gen !== this.gen) return;
      this.streaming = false;
      if (this.life === 'conectada' || this.life === 'conectando') this.setLife('error', 'La página se cerró inesperadamente');
    });
    page.on('dialog', (d) => {
      if (gen !== this.gen) return;
      if (d.type() === 'beforeunload') { void d.accept(); return; }
      this.dialog = d; this.emit();
      setTimeout(() => { if (this.dialog === d) { d.dismiss().catch(() => {}); this.dialog = undefined; this.emit(); } }, 120_000);
    });
    page.on('filechooser', (fc) => { if (gen === this.gen) { this.chooser = fc; this.emit(); } });
    page.on('download', async (dl) => {
      const dir = path.join(this.deps.downloadsDir, this.id);
      fs.mkdirSync(dir, { recursive: true });
      const name = path.basename(dl.suggestedFilename()).replace(/[^\w.-]/g, '_').slice(0, 80) || 'descarga';
      await dl.saveAs(path.join(dir, `${Date.now()}_${name}`)).catch(() => {});
      this.deps.log.add('descarga', `Descarga guardada: ${name}`, this.id);
    });

    if (this.tier !== 'hidden') await this.startStream();
  }

  /** Modelo de una pestaña por sesión: las ventanas emergentes se abren en la página principal. */
  private async adoptPopup(p: Page) {
    try {
      if (!(await p.opener())) return; // páginas propias de la sesión, no ventanas emergentes
      await p.waitForEvent('framenavigated', { timeout: 5000 }).catch(() => {});
      const u = p.url();
      await p.close();
      if (u && u !== 'about:blank') void this.navigate(u);
    } catch { /* ignorar */ }
  }

  private fail(e: unknown, prefix: string) {
    const msg = e instanceof Error ? e.message.split('\n')[0] : String(e);
    this.loading = false;
    this.setLife('error', `${prefix}: ${msg}`.slice(0, 300));
    this.deps.log.add('error', `${prefix}: ${sanitizeUrl(msg.match(/https?:\/\/\S+/)?.[0] ?? '') || msg.slice(0, 120)}`, this.id, 'error');
  }

  private async closeContext() {
    this.gen++;
    this.stopAuto();
    const ctx = this.ctx, bid = this.browserId;
    this.ctx = undefined; this.page = undefined; this.cdp = undefined; this.streaming = false;
    this.dialog = undefined; this.chooser = undefined; this.lastFrame = undefined;
    if (ctx) await ctx.close().catch(() => {});
    if (bid) this.deps.pool.release(bid);
    this.browserId = undefined;
  }

  disconnect(final = false): Promise<void> {
    return this.enqueue(async () => {
      const was = this.isOpen || this.ctx;
      await this.closeContext();
      this.url = ''; this.title = ''; this.loading = false; this.connectedAt = undefined; this.httpStatus = undefined;
      this.setLife(final ? 'finalizada' : 'desconectada');
      if (was) this.deps.log.add('desconexion', `Sesión ${this.cfg.index} desconectada; datos temporales eliminados`, this.id);
    });
  }

  /** Reinicio completo: contexto nuevo. La autenticación se pierde. */
  restart(): Promise<void> {
    return this.enqueue(async () => {
      await this.closeContext();
      this.setLife('conectando');
      this.deps.log.add('reinicio', `Sesión ${this.cfg.index} reiniciada con contexto nuevo (autenticación descartada)`, this.id, 'warn');
      try { await this.openContext(); await this.gotoInternal(this.startUrl()); } catch (e) { this.fail(e, 'Reinicio fallido'); }
    });
  }

  /** Reconexión de transporte: reanuda CDP/transmisión sin tocar la página. */
  reconnect(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.isOpen || !this.cdp) throw new Error('La sesión no tiene una página abierta; use Recuperar');
      this.life = 'reconectando'; this.emit();
      this.streaming = false;
      await this.cdp.send('Page.stopScreencast').catch(() => {});
      if (this.tier !== 'hidden') await this.startStream();
      this.life = 'conectada'; this.error = undefined; this.emit();
      this.deps.log.add('reconexion', `Transmisión de la sesión ${this.cfg.index} reconectada`, this.id);
    });
  }

  /**
   * Recuperación individual. Si el contexto sigue vivo se abre una página nueva
   * en el MISMO contexto (cookies y localStorage se conservan, sessionStorage no).
   * Si el navegador o el contexto murieron, se crea un contexto nuevo (autenticación perdida).
   */
  recover(): Promise<{ mode: 'page' | 'context'; authPreserved: boolean }> {
    return this.enqueue(async () => {
      const lastUrl = this.url && this.url !== 'about:blank' ? this.url : this.startUrl();
      this.life = 'reconectando'; this.emit();
      let mode: 'page' | 'context' = 'page';
      try {
        const ctxAlive = !!this.ctx && !!this.browserId && this.deps.pool.stats().browsers > 0 && (() => { try { this.ctx!.pages(); return true; } catch { return false; } })();
        if (ctxAlive && this.ctx!.browser()?.isConnected()) {
          const old = this.page;
          this.gen++;
          if (old && !old.isClosed()) await Promise.race([old.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
          await this.openPage();
          this.life = 'conectada';
        } else {
          mode = 'context';
          await this.closeContext();
          await this.openContext();
        }
        await this.gotoInternal(lastUrl);
        const authPreserved = mode === 'page';
        this.deps.log.add('recuperacion', `Sesión ${this.cfg.index} recuperada (${mode === 'page' ? 'página nueva, mismo contexto: cookies conservadas' : 'contexto nuevo: requiere autenticarse de nuevo'})`, this.id, mode === 'page' ? 'info' : 'warn');
        return { mode, authPreserved };
      } catch (e) { this.fail(e, 'Recuperación fallida'); throw e; }
    });
  }

  /** El navegador que alojaba esta sesión terminó. */
  browserDied(id: string) {
    if (id !== this.browserId) return;
    this.gen++;
    this.ctx = undefined; this.page = undefined; this.cdp = undefined; this.streaming = false; this.browserId = undefined;
    this.stopAuto();
    this.setLife('error', 'El proceso del navegador terminó; use Recuperar (requiere autenticarse de nuevo)');
    this.deps.log.add('error', 'Proceso de navegador perdido', this.id, 'error');
  }

  // ---------- navegación ----------
  private async gotoInternal(url: string) {
    const v = this.deps.policy.validateNavigation(url);
    if (!v.ok) { this.setLife('error', v.reason); this.deps.log.add('seguridad', `URL rechazada: ${v.reason}`, this.id, 'warn'); return; }
    this.error = undefined;
    this.loading = true; this.emit();
    try {
      await this.page!.goto(v.url!, { waitUntil: 'commit', timeout: 30_000 });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (!/ERR_ABORTED|interrupted by another navigation/.test(m) && this.life !== 'error') this.fail(e, 'Navegación fallida');
    }
  }

  navigate(url: string): Promise<void> {
    const v = this.deps.policy.validateNavigation(url);
    if (!v.ok) {
      this.deps.log.add('seguridad', `URL rechazada: ${v.reason}`, this.id, 'warn');
      return Promise.reject(new Error(v.reason));
    }
    return this.enqueue(async () => {
      if (!this.isOpen) throw new Error('Sesión no conectada');
      if (this.life === 'error') this.life = 'conectada';
      await this.gotoInternal(v.url!);
    });
  }

  /** Detecta formularios modificados (pérdida potencial al recargar). */
  async hasUnsavedInput(): Promise<boolean> {
    if (!this.isOpen) return false;
    try {
      return await Promise.race([
        this.page!.evaluate(() => Array.from(document.querySelectorAll('input,textarea,select')).some((el) => {
          if (el instanceof HTMLInputElement) {
            if (['hidden', 'submit', 'button', 'file', 'password'].includes(el.type)) return el.type === 'password' && el.value !== '';
            if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
            return el.value !== el.defaultValue;
          }
          if (el instanceof HTMLTextAreaElement) return el.value !== el.defaultValue;
          if (el instanceof HTMLSelectElement) {
            const opts = Array.from(el.options);
            const hasDefault = opts.some((o) => o.defaultSelected);
            return hasDefault ? opts.some((o) => o.selected !== o.defaultSelected) : !el.multiple && el.selectedIndex > 0;
          }
          return false;
        })),
        new Promise<boolean>((r) => setTimeout(() => r(false), 1500)),
      ]);
    } catch { return false; }
  }

  reload(reason = 'manual'): Promise<void> {
    return this.enqueue(async () => {
      if (!this.isOpen) throw new Error('Sesión no conectada');
      this.error = undefined; if (this.life === 'error') this.life = 'conectada';
      this.loading = true; this.emit();
      this.deps.log.add('refresco', `Recarga real de la página (${reason})`, this.id);
      try { await this.page!.reload({ waitUntil: 'commit', timeout: 30_000 }); }
      catch (e) { if (!/ERR_ABORTED/.test(String(e))) this.fail(e, 'Recarga fallida'); }
    });
  }

  history(dir: 'back' | 'forward'): Promise<void> {
    return this.enqueue(async () => {
      if (!this.isOpen) throw new Error('Sesión no conectada');
      const opts = { waitUntil: 'commit' as const, timeout: 15_000 };
      try { await (dir === 'back' ? this.page!.goBack(opts) : this.page!.goForward(opts)); } catch (e) { if (!/ERR_ABORTED/.test(String(e))) throw e; }
    });
  }

  async stop() {
    if (!this.cdp) throw new Error('Sesión no conectada');
    await this.cdp.send('Page.stopLoading');
    this.loading = false; this.emit();
  }

  // ---------- refresco automático (desactivado por defecto) ----------
  setAutoRefresh(sec: number) {
    const s = Number(sec);
    this.cfg.autoRefreshSec = Number.isFinite(s) && s >= 5 ? Math.min(3600, Math.round(s)) : 0;
    this.stopAuto();
    if (this.cfg.autoRefreshSec > 0 && this.isOpen) this.startAuto();
    this.deps.log.add('configuracion', this.cfg.autoRefreshSec ? `Refresco automático cada ${this.cfg.autoRefreshSec}s` : 'Refresco automático desactivado', this.id);
    this.emit();
  }
  private startAuto() {
    this.autoTimer = setInterval(() => { if (this.isOpen && !this.loading) void this.reload('automático').catch(() => {}); }, this.cfg.autoRefreshSec * 1000);
  }
  private stopAuto() { if (this.autoTimer) clearInterval(this.autoTimer); this.autoTimer = undefined; }

  // ---------- transmisión visual ----------
  setTier(t: ViewTier) {
    if (t === this.tier) return;
    this.tier = t;
    void this.enqueueStream();
  }
  get viewTier() { return this.tier; }

  private enqueueStream() {
    // Fuera de la cola de acciones para que un cambio de vista nunca espere a una navegación larga.
    if (!this.cdp || !this.isOpen) return Promise.resolve();
    return this.startStream().catch(() => {});
  }

  private lastEmit = 0;
  private frameTimer?: NodeJS.Timeout;
  private pushFrame() {
    if (this.frameTimer) return; // ya hay un envío diferido que tomará el último fotograma
    const min = this.tier === 'hidden' ? 0 : TIER_PARAMS[this.tier].minIntervalMs;
    const wait = this.lastEmit + min - Date.now();
    const emit = () => {
      this.frameTimer = undefined; this.lastEmit = Date.now();
      const f = this.lastFrame; if (f) this.deps.onFrame(this.id, f.data, f.w, f.h);
    };
    if (wait <= 0) emit(); else this.frameTimer = setTimeout(emit, wait);
  }

  private async startStream() {
    const cdp = this.cdp;
    if (!cdp) return;
    if (this.streaming) { await cdp.send('Page.stopScreencast').catch(() => {}); this.streaming = false; }
    if (this.tier === 'hidden') return; // suspendida: el navegador sigue vivo
    const { minIntervalMs: _ignored, ...p } = TIER_PARAMS[this.tier];
    await cdp.send('Page.startScreencast', { format: 'jpeg', everyNthFrame: 1, ...p });
    this.streaming = true;
  }

  // ---------- interacción ----------
  input(ev: InputEvent): Promise<void> {
    return this.enqueueInput(async () => {
      const cdp = this.cdp, page = this.page;
      if (!cdp || !page || page.isClosed()) return;
      this.lastInputAt = Date.now();
      if (this.lastStatus !== 'activa' && this.status() === 'activa') this.emit();
      const vp = effectiveViewport(this.cfg.device);
      const cx = (x: number) => Math.max(0, Math.min(vp.width - 1, x));
      const cy = (y: number) => Math.max(0, Math.min(vp.height - 1, y));
      switch (ev.k) {
        case 'mouse': {
          const btnBit = { left: 1, right: 2, middle: 4, none: 0 }[ev.button] ?? 0;
          if (ev.type === 'down') this.buttons |= btnBit;
          if (ev.type === 'up') this.buttons &= ~btnBit;
          await cdp.send('Input.dispatchMouseEvent', {
            type: ev.type === 'down' ? 'mousePressed' : ev.type === 'up' ? 'mouseReleased' : 'mouseMoved',
            x: cx(ev.x), y: cy(ev.y), button: ev.type === 'move' ? (this.buttons & 1 ? 'left' : 'none') : ev.button,
            buttons: this.buttons, clickCount: ev.type === 'move' ? 0 : Math.max(1, Math.min(3, ev.clickCount | 0)), modifiers: ev.mods & 15,
          });
          break;
        }
        case 'wheel':
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx(ev.x), y: cy(ev.y), deltaX: clampDelta(ev.dx), deltaY: clampDelta(ev.dy), modifiers: ev.mods & 15 });
          break;
        case 'key':
          if (typeof ev.key !== 'string' || ev.key.length > 24 || ev.key === 'Unidentified' || ev.key === 'Dead') return;
          try { await (ev.type === 'down' ? page.keyboard.down(ev.key) : page.keyboard.up(ev.key)); } catch { /* tecla no soportada */ }
          break;
        case 'text':
          if (typeof ev.text === 'string' && ev.text.length <= 5000) await page.keyboard.insertText(ev.text);
          break;
        case 'touch': {
          const type = ev.type === 'start' ? 'touchStart' : ev.type === 'move' ? 'touchMove' : 'touchEnd';
          await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ev.type === 'end' ? [] : [{ x: cx(ev.x), y: cy(ev.y) }] });
          break;
        }
      }
    });
  }

  // La entrada tiene su propia cola: no debe esperar a navegaciones.
  private inputQueue: Promise<unknown> = Promise.resolve();
  private enqueueInput(fn: () => Promise<void>) {
    const p = this.inputQueue.then(fn, fn);
    this.inputQueue = p.catch(() => {});
    return p;
  }

  async resolveDialog(accept: boolean, text?: string) {
    const d = this.dialog; this.dialog = undefined;
    if (!d) throw new Error('No hay diálogo pendiente');
    await (accept ? d.accept(typeof text === 'string' ? text.slice(0, 500) : undefined) : d.dismiss()).catch(() => {});
    this.emit();
  }

  async chooseFile(filePath: string | null) {
    const fc = this.chooser; this.chooser = undefined;
    if (!fc) throw new Error('No hay selector de archivo pendiente');
    await fc.setFiles(filePath ? [filePath] : []);
    this.emit();
  }

  // ---------- dispositivo ----------
  async setDevice(d: DeviceConfig) {
    const prev = this.cfg.device;
    this.cfg.device = d;
    const structural = prev.isMobile !== d.isMobile || prev.hasTouch !== d.hasTouch || prev.dpr !== d.dpr || prev.userAgent !== d.userAgent;
    if (this.isOpen) {
      if (structural) this.needsRestart = true;
      else await this.page!.setViewportSize(effectiveViewport(d));
    }
    this.emit();
  }

  async rotate() {
    const d = { ...this.cfg.device, orientation: this.cfg.device.orientation === 'portrait' ? 'landscape' as const : 'portrait' as const };
    await this.setDevice(d);
    this.deps.log.add('configuracion', `Orientación: ${d.orientation === 'portrait' ? 'vertical' : 'horizontal'}`, this.id);
  }

  // ---------- evidencias ----------
  async screenshot(): Promise<{ png: Buffer; url: string; width: number; height: number }> {
    if (!this.isOpen) throw new Error('Sesión no conectada');
    const png = await this.page!.screenshot({ type: 'png', timeout: 15_000 });
    const vp = effectiveViewport(this.cfg.device);
    return { png, url: this.url, width: vp.width, height: vp.height };
  }

  /** Solo pruebas (MSL_TEST_HOOKS=1): provoca un crash real del renderizador. */
  // Nota: CDP Page.crash termina TODO el proceso del navegador en este entorno; chrome://kill
  // reproduce un fallo realista de un único renderizador (como un cierre por falta de memoria).
  async crashForTest() { await this.page?.goto('chrome://kill', { timeout: 5000 }).catch(() => {}); }
  /** Solo pruebas: lectura de un selector de la página (verificación de aislamiento). */
  async evalForTest(expr: string): Promise<unknown> { return this.page?.evaluate(expr); }
}

function clampDelta(n: number) { return Math.max(-2000, Math.min(2000, Number(n) || 0)); }
export { MOD };
