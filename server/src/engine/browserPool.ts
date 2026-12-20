// Pool de procesos Chromium. Cada sesión obtiene un BrowserContext propio
// (aislamiento de cookies/almacenamiento); el pool decide cuántos contextos
// comparten un proceso de navegador (MSL_CONTEXTS_PER_BROWSER, ver ADR-004).
import { chromium, type Browser, type LaunchOptions } from 'playwright';

export interface PoolEntry { id: string; browser: Browser; contexts: number; dead: boolean }

export class BrowserPool {
  private entries = new Map<string, PoolEntry>();
  private seq = 0;
  private launching: Promise<PoolEntry> | null = null;
  private onDeath = new Set<(id: string) => void>();

  constructor(private perBrowser: number, private launchOpts: LaunchOptions = {}) {}

  async acquire(): Promise<PoolEntry> {
    for (;;) {
      const free = [...this.entries.values()].find((e) => !e.dead && e.contexts < this.perBrowser);
      if (free) { free.contexts++; return free; }
      if (this.launching) { await this.launching.catch(() => {}); continue; }
      this.launching = this.launch();
      try { await this.launching; } finally { this.launching = null; }
    }
  }

  private async launch(): Promise<PoolEntry> {
    const browser = await chromium.launch({ ...this.launchOpts });
    const entry: PoolEntry = { id: `b${++this.seq}`, browser, contexts: 0, dead: false };
    browser.on('disconnected', () => {
      if (!entry.dead) { entry.dead = true; this.entries.delete(entry.id); for (const f of this.onDeath) f(entry.id); }
    });
    this.entries.set(entry.id, entry);
    return entry;
  }

  release(id: string) {
    const e = this.entries.get(id);
    if (!e) return;
    e.contexts = Math.max(0, e.contexts - 1);
    if (e.contexts === 0) {
      e.dead = true; this.entries.delete(id);
      e.browser.close().catch(() => {});
    }
  }

  onBrowserDeath(fn: (id: string) => void) { this.onDeath.add(fn); }

  /** Solo para pruebas de recuperación: termina el proceso de un navegador. */
  async killForTest(id: string) { const e = this.entries.get(id); if (e) await e.browser.close(); }

  stats() {
    const live = [...this.entries.values()].filter((e) => !e.dead);
    return { browsers: live.length, contexts: live.reduce((a, e) => a + e.contexts, 0) };
  }

  async closeAll() {
    const all = [...this.entries.values()];
    this.entries.clear();
    await Promise.all(all.map((e) => { e.dead = true; return e.browser.close().catch(() => {}); }));
  }
}
