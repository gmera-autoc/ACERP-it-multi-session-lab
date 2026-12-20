import { Camera, ListTree, LogOut, Plug, PlugZap, RefreshCw, Settings as Gear } from 'lucide-react';
import { useState } from 'react';
import type { LayoutMode } from '../../../shared/protocol';
import { capture, connectedIds, reloadSessions } from '../actions';
import { t } from '../i18n';
import { activeIds, call, getState, logout, setMode, toast, useLab } from '../store';
import { confirmAction } from './Confirm';

const MODES: LayoutMode[] = ['single', 'quad', 'grid', 'fullscreen', 'slots'];

export function TopBar({ onSettings, onEvents }: { onSettings: () => void; onEvents: () => void }) {
  const ws = useLab((s) => s.workspace);
  const mode = useLab((s) => s.ui.mode);
  const slotCount = useLab((s) => s.ui.slotCount);
  const selected = useLab((s) => s.ui.selected);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  if (!ws) return <header className="topbar" />;

  const run = async (name: string, fn: () => Promise<unknown>) => { setBusy(name); try { await fn(); } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(''); } };
  const act = () => activeIds();

  return (
    <header className="topbar">
      <div className="brand" title={`${ws.projectName} — ${ws.workspaceName}`}>
        <strong>{ws.projectName}</strong><span className="muted">{ws.workspaceName}</span>
      </div>
      <span className={`env env-${ws.environment}`} title="Ambiente de pruebas">{t.env[ws.environment]}</span>
      <form className="base-url" onSubmit={(e) => { e.preventDefault(); if (url) run('url', () => call({ t: 'updateWorkspace', patch: { baseUrl: url } }).then(() => toast('URL general actualizada; se usará al conectar o reiniciar'))); setUrl(null); }}>
        <label htmlFor="base-url" className="muted">URL general</label>
        <input id="base-url" value={url ?? ws.baseUrl} onChange={(e) => setUrl(e.target.value)} onBlur={() => setUrl(null)} spellCheck={false} />
      </form>
      <div className="group">
        <button className="btn primary" disabled={!!busy} onClick={() => run('c', () => call({ t: 'connectAll' }))}><PlugZap size={14} /> {busy === 'c' ? 'Conectando…' : 'Conectar'}</button>
        <button className="btn" disabled={!!busy} onClick={() => run('d', async () => { if (await confirmAction('Desconectar todas', 'Se cerrarán todas las sesiones y se eliminarán sus cookies y almacenamiento temporal.', 'Desconectar todas', true)) await call({ t: 'disconnectAll' }); })}><Plug size={14} /> Desconectar</button>
        <button className="btn" onClick={() => reloadSessions(connectedIds(act()), 'todas')} title="Recarga real de todas las páginas, con confirmación"><RefreshCw size={14} /> Refrescar todas</button>
        <button className="btn" disabled={!selected.length} onClick={() => reloadSessions(connectedIds(selected), 'seleccion')} title="Recarga solo las sesiones marcadas">Refrescar selección ({selected.length})</button>
        <button className="btn" onClick={() => capture(connectedIds(selected.length ? selected : act()))} title="Captura las seleccionadas o, si no hay selección, todas"><Camera size={14} /> Capturar {selected.length ? `(${selected.length})` : 'todas'}</button>
      </div>
      <div className="seg" role="tablist" aria-label="Modalidad de visualización">
        {MODES.map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {m === 'slots' ? `${t.mode[m]} (${slotCount})` : t.mode[m]}
          </button>
        ))}
      </div>
      <div className="group end">
        <button className="ic" title="Eventos y exportación" onClick={onEvents}><ListTree size={16} /></button>
        <button className="ic" title="Configuración" onClick={onSettings}><Gear size={16} /></button>
        <button className="ic" title="Cerrar acceso a la consola" onClick={() => logout()}><LogOut size={16} /></button>
      </div>
    </header>
  );
}

const fmtTime = (s: number) => `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;

export function StatusBar({ onEvents }: { onEvents: () => void }) {
  const m = useLab((s) => s.metrics);
  const rtt = useLab((s) => s.rttMs);
  const ws = useLab((s) => s.ws);
  const last = useLab((s) => s.events[s.events.length - 1]);
  const overall = !m ? 'Sin datos' : m.sessions.error ? `${m.sessions.error} con error` : ws !== 'abierto' ? 'Consola sin conexión' : 'Operativo';
  return (
    <footer className="statusbar" aria-live="polite">
      <span className={`pill ${ws === 'abierto' ? 'ok' : 'bad'}`}>{ws === 'abierto' ? 'Laboratorio en línea' : ws === 'conectando' ? 'Conectando…' : 'Sin conexión'}</span>
      {m && <>
        <span title="Sesiones configuradas / conectadas / activas">Sesiones {m.sessions.connected}/{m.sessions.configured} · activas {m.sessions.active}</span>
        {m.sessions.error > 0 && <span className="bad-text">{m.sessions.error} con error</span>}
        <span title="Procesos Chromium / contextos aislados">Navegadores {m.browsers} · contextos {m.contexts}</span>
        <span title="Memoria residente medida del laboratorio (servidor + Chromium)">RAM lab {m.labRssMB != null ? `${m.labRssMB} MB` : 'no disponible'}</span>
        <span title="Memoria disponible del entorno">Disponible {m.memAvailableMB.toLocaleString('es-DO')} / {m.memTotalMB.toLocaleString('es-DO')} MB</span>
        <span title={`CPU del árbol de procesos del laboratorio (% de un núcleo; ${m.cpuCount} núcleos)${m.loadAvg1 != null ? ` · carga 1 min ${m.loadAvg1}` : ''}`}>CPU {m.labCpuPct != null ? `${m.labCpuPct}%` : 'no disponible'}</span>
      </>}
      <span title="Ida y vuelta consola ↔ laboratorio">Latencia {rtt != null ? `${rtt} ms` : '—'}</span>
      {m && <span title="Tiempo de ejecución del servidor">Activo {fmtTime(m.uptimeSec)}</span>}
      <span className="grow" />
      <button className="link ev" onClick={onEvents} title="Ver eventos">{last ? `${new Date(last.ts).toLocaleTimeString('es-DO')} ${last.message}` : 'Sin eventos'}</button>
      <span className="pill">{overall}</span>
    </footer>
  );
}

export function useLatestState() { return getState(); }
