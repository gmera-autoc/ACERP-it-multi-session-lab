import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DEVICE_PROFILES, deviceFromProfile } from '../../../shared/devices';
import type { DeviceConfig, Environment, SessionState, WorkspaceConfig } from '../../../shared/protocol';
import { t } from '../i18n';
import { call, login, setUi, toast, useLab } from '../store';

export function Login() {
  const [token, setToken] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => { e.preventDefault(); setErr(await login(token)); setToken(''); };
  return (
    <div className="login">
      <form onSubmit={submit} className="login-box">
        <h1>TERAB-IT Multi-Session Lab</h1>
        <p className="muted">Consola de pruebas multiusuario. Ingrese el token de acceso del laboratorio.</p>
        <label htmlFor="tok">Token de acceso</label>
        <input id="tok" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} autoFocus />
        {err && <p className="bad-text" role="alert">{err}</p>}
        <button className="btn primary" type="submit" disabled={!token}>Entrar</button>
      </form>
    </div>
  );
}

function SessionRow({ s }: { s: SessionState }) {
  const [name, setName] = useState(s.name);
  const [profile, setProfile] = useState(s.profile);
  const [url, setUrl] = useState(s.urlOverride ?? '');
  const [dev, setDev] = useState<DeviceConfig>(s.device);
  const save = (patch: Parameters<typeof call>[0] extends never ? never : Record<string, unknown>) =>
    call({ t: 'updateSession', id: s.id, patch }).catch((e) => toast(e.message, 'error'));
  const custom = dev.profileId === 'custom';
  return (
    <>
      <tr>
        <td className="num">{String(s.index).padStart(2, '0')}</td>
        <td><input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== s.name && save({ name })} aria-label="Nombre" /></td>
        <td><input value={profile} onChange={(e) => setProfile(e.target.value)} onBlur={() => profile !== s.profile && save({ profile })} aria-label="Perfil" /></td>
        <td>
          <select value={dev.profileId} aria-label="Dispositivo" onChange={(e) => { const d = { ...deviceFromProfile(e.target.value) }; setDev(d); save({ device: d }); }}>
            {DEVICE_PROFILES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </td>
        <td><input value={url} placeholder="(usa la URL general)" onChange={(e) => setUrl(e.target.value)} onBlur={() => url !== (s.urlOverride ?? '') && save({ urlOverride: url })} aria-label="URL propia" /></td>
      </tr>
      {custom && (
        <tr className="sub"><td /><td colSpan={4}>
          <div className="inline-fields">
            {(['width', 'height', 'dpr'] as const).map((k) => (
              <label key={k}>{k === 'width' ? 'Ancho' : k === 'height' ? 'Alto' : 'Densidad'}
                <input type="number" step={k === 'dpr' ? 0.25 : 1} value={dev[k]} onChange={(e) => setDev({ ...dev, [k]: Number(e.target.value) })} /></label>
            ))}
            <label><input type="checkbox" checked={dev.isMobile} onChange={(e) => setDev({ ...dev, isMobile: e.target.checked })} /> Móvil</label>
            <label><input type="checkbox" checked={dev.hasTouch} onChange={(e) => setDev({ ...dev, hasTouch: e.target.checked })} /> Táctil</label>
            <label className="wide">Agente de usuario<input value={dev.userAgent ?? ''} onChange={(e) => setDev({ ...dev, userAgent: e.target.value })} /></label>
            <button className="btn" onClick={() => save({ device: dev })}>Aplicar</button>
          </div>
        </td></tr>
      )}
    </>
  );
}

export function Settings({ onClose }: { onClose: () => void }) {
  const ws = useLab((s) => s.workspace)!;
  const sessions = useLab((s) => s.sessions);
  const hosts = useLab((s) => s.allowedHosts);
  const ui = useLab((s) => s.ui);
  const [draft, setDraft] = useState<WorkspaceConfig>(ws);
  const set = <K extends keyof WorkspaceConfig>(k: K, v: WorkspaceConfig[K]) => setDraft({ ...draft, [k]: v });
  const apply = async () => {
    try { await call({ t: 'updateWorkspace', patch: draft }); toast('Configuración guardada'); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  const list = Object.values(sessions).sort((a, b) => a.index - b.index).slice(0, ws.sessionCount);
  return (
    <div className="modal-backdrop" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal wide" role="dialog" aria-labelledby="cfg-t">
        <div className="modal-head"><h2 id="cfg-t">Configuración del espacio de trabajo</h2><button className="ic" onClick={onClose} title="Cerrar"><X size={16} /></button></div>
        <div className="form-grid">
          <label>Proyecto<input value={draft.projectName} onChange={(e) => set('projectName', e.target.value)} /></label>
          <label>Espacio de trabajo<input value={draft.workspaceName} onChange={(e) => set('workspaceName', e.target.value)} /></label>
          <label className="span2">URL principal<input value={draft.baseUrl} onChange={(e) => set('baseUrl', e.target.value)} spellCheck={false} /></label>
          <label>Ambiente
            <select value={draft.environment} onChange={(e) => set('environment', e.target.value as Environment)}>
              {Object.entries(t.env).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Cantidad de sesiones
            <select value={draft.sessionCount} onChange={(e) => set('sessionCount', Number(e.target.value))}>
              {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
          <label>Dispositivo predeterminado
            <select value={draft.defaultDeviceId} onChange={(e) => set('defaultDeviceId', e.target.value)}>
              {DEVICE_PROFILES.filter((p) => p.id !== 'custom').map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label>Refrescos simultáneos
            <select value={draft.refreshConcurrency} onChange={(e) => set('refreshConcurrency', Number(e.target.value))}>
              {[1, 2, 3, 4, 6, 8].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
          <label>Identificador de prueba<input value={draft.testId} onChange={(e) => set('testId', e.target.value)} /></label>
          <label>Distribución general
            <select value={ui.gridShape} onChange={(e) => setUi({ gridShape: e.target.value as 'auto' })}>
              <option value="auto">Adaptable</option><option value="5x3">5 columnas × 3 filas</option><option value="3x5">3 columnas × 5 filas</option>
            </select>
          </label>
          <label>Distribución personalizada
            <select value={ui.slotCount} onChange={(e) => setUi({ slotCount: Number(e.target.value) as 2 })}>
              <option value={2}>Dos pantallas</option><option value={6}>Seis pantallas</option><option value={8}>Ocho pantallas</option>
            </select>
          </label>
        </div>
        <p className="muted small">Cambiar el dispositivo predeterminado lo aplica a todas las sesiones; las abiertas pedirán reinicio. Los ambientes productivos no están permitidos.</p>
        <div className="modal-actions"><button className="btn primary" onClick={apply}>Guardar configuración</button></div>
        <h3>Sesiones</h3>
        <div className="table-wrap">
          <table className="cfg">
            <thead><tr><th>N.º</th><th>Nombre</th><th>Perfil funcional</th><th>Dispositivo (emulación Chromium)</th><th>URL propia</th></tr></thead>
            <tbody>{list.map((s) => <SessionRow key={s.id} s={s} />)}</tbody>
          </table>
        </div>
        <p className="muted small">El perfil funcional es una etiqueta (no guarda credenciales). Cada sesión inicia sesión manualmente en la aplicación. Destinos autorizados por el administrador del laboratorio: <b>{hosts.join(', ')}</b>.</p>
      </div>
    </div>
  );
}

export function EventsPanel({ onClose }: { onClose: () => void }) {
  const events = useLab((s) => s.events);
  const [filter, setFilter] = useState('');
  const list = events.filter((e) => !filter || e.sessionId === filter).slice().reverse();
  return (
    <aside className="drawer" aria-label="Eventos" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal-head"><h2>Eventos y exportación</h2><button className="ic" onClick={onClose} title="Cerrar"><X size={16} /></button></div>
      <div className="exports">
        <a className="btn" href="/api/export/report.html" target="_blank" rel="noopener">Reporte QA</a>
        <a className="btn" href="/api/export/evidence.json">Evidencias JSON</a>
        <a className="btn" href="/api/export/evidence.csv">Evidencias CSV</a>
        <a className="btn" href="/api/export/events.json">Eventos JSON</a>
        <a className="btn" href="/api/export/events.csv">Eventos CSV</a>
      </div>
      <label className="filter">Sesión
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Todas</option>
          {Array.from({ length: 15 }, (_, i) => `s${String(i + 1).padStart(2, '0')}`).map((id) => <option key={id} value={id}>{id.toUpperCase()}</option>)}
        </select>
      </label>
      <ol className="events">
        {list.map((e, i) => (
          <li key={i} className={`lv-${e.level}`}>
            <time>{new Date(e.ts).toLocaleTimeString('es-DO')}</time>
            <span className="etype">{e.sessionId?.toUpperCase() ?? 'LAB'} {e.type}</span>
            <span>{e.message}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
