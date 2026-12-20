// Evidencias de QA: capturas PNG + metadatos, exportables en JSON/CSV/HTML.
// Se guardan en data/evidence (excluido de Git). Solo accesibles con sesión de consola.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { EvidenceRecord, LabEvent } from '../../../shared/protocol';

const CSV_COLS: (keyof EvidenceRecord)[] = ['id', 'testId', 'ts', 'sessionIndex', 'sessionName', 'profile', 'environment', 'project', 'url', 'file', 'sha256', 'width', 'height'];

export function toCsv<T extends object>(rows: T[], cols: (keyof T)[]): string {
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita inyección de fórmulas en hojas de cálculo
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export class EvidenceStore {
  readonly dir: string;
  private index: EvidenceRecord[] = [];
  private indexFile: string;

  constructor(dataDir: string) {
    this.dir = path.join(dataDir, 'evidence');
    fs.mkdirSync(this.dir, { recursive: true });
    this.indexFile = path.join(this.dir, 'index.json');
    try { this.index = JSON.parse(fs.readFileSync(this.indexFile, 'utf8')); } catch { this.index = []; }
  }

  add(meta: Omit<EvidenceRecord, 'id' | 'file' | 'sha256'>, png: Buffer): EvidenceRecord {
    const stamp = meta.ts.replace(/[:.]/g, '-');
    const rel = path.posix.join(meta.testId, `${stamp}_S${String(meta.sessionIndex).padStart(2, '0')}.png`);
    const abs = path.join(this.dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, png);
    const rec: EvidenceRecord = { ...meta, id: crypto.randomUUID(), file: rel, sha256: crypto.createHash('sha256').update(png).digest('hex') };
    this.index.push(rec);
    fs.writeFileSync(this.indexFile, JSON.stringify(this.index, null, 2));
    return rec;
  }

  list(): EvidenceRecord[] { return [...this.index]; }

  /** Ruta absoluta segura (sin salir del directorio de evidencias). */
  resolveFile(rel: string): string | null {
    if (!this.index.some((r) => r.file === rel)) return null;
    const abs = path.resolve(this.dir, rel);
    return abs.startsWith(this.dir + path.sep) && fs.existsSync(abs) ? abs : null;
  }

  csv(): string { return toCsv(this.index, CSV_COLS); }

  report(ctx: { project: string; workspace: string; environment: string; events: LabEvent[]; generatedAt: string }): string {
    const byTest = new Map<string, EvidenceRecord[]>();
    for (const r of this.index) { const l = byTest.get(r.testId) ?? []; l.push(r); byTest.set(r.testId, l); }
    const errors = ctx.events.filter((e) => e.level !== 'info');
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Reporte QA · ${esc(ctx.project)}</title>
<style>body{font:14px system-ui,sans-serif;margin:24px;color:#1b2430}table{border-collapse:collapse;width:100%;margin:8px 0 20px}
th,td{border:1px solid #cfd6de;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eef2f6}img{max-width:220px;border:1px solid #cfd6de}</style></head><body>
<h1>Reporte resumido de QA</h1>
<p><b>Proyecto:</b> ${esc(ctx.project)} · <b>Espacio:</b> ${esc(ctx.workspace)} · <b>Ambiente:</b> ${esc(ctx.environment)} · <b>Generado:</b> ${esc(ctx.generatedAt)}</p>
<p>Capturas: ${this.index.length} · Pruebas: ${byTest.size} · Advertencias/errores registrados: ${errors.length}</p>
<p><i>Las URL se muestran sin valores de parámetros. Las sesiones son emulaciones de dispositivo en Chromium, no dispositivos físicos.</i></p>
${[...byTest.entries()].map(([t, rows]) => `<h2>Prueba ${esc(t)}</h2><table><tr><th>Fecha/hora</th><th>Sesión</th><th>Perfil</th><th>URL</th><th>SHA-256</th><th>Captura</th></tr>
${rows.map((r) => `<tr><td>${esc(r.ts)}</td><td>${r.sessionIndex} · ${esc(r.sessionName)}</td><td>${esc(r.profile)}</td><td>${esc(r.url)}</td><td><code>${r.sha256.slice(0, 16)}…</code></td><td><img src="/api/evidence/file/${encodeURI(r.file)}" alt="captura"></td></tr>`).join('')}</table>`).join('')}
<h2>Eventos con advertencia o error</h2><table><tr><th>Fecha/hora</th><th>Sesión</th><th>Tipo</th><th>Mensaje</th></tr>
${errors.slice(-200).map((e) => `<tr><td>${esc(e.ts)}</td><td>${esc(e.sessionId ?? '')}</td><td>${esc(e.type)}</td><td>${esc(e.message)}</td></tr>`).join('')}</table>
</body></html>`;
  }
}
