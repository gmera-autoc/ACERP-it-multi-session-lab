// Pantalla de una sesión: muestra la transmisión y reenvía la interacción
// EXCLUSIVAMENTE a esta sesión (los eventos de teclado requieren el foco del mosaico).
import { memo, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  ArrowLeft, ArrowRight, Camera, Hand, Maximize2, Minimize2, MoreVertical, MousePointer2, Plug, RefreshCw, RotateCw, Square, X,
} from 'lucide-react';
import type { InputEvent, SessionState } from '../../../shared/protocol';
import { capture, navigate, reloadSessions, sessionAction } from '../actions';
import { t } from '../i18n';
import { call, exitFullscreen, expand, getState, onFrame, sendRaw, setUi, toggleSelected, toast, useLab } from '../store';

export type TileVariant = 'full' | 'compact' | 'thumb';

const num = (i: number) => String(i).padStart(2, '0');
const mods = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
const BTN = ['left', 'middle', 'right'] as const;
const DISCONNECTED = ['desconectada', 'finalizada'];

function StatusDot({ s }: { s: SessionState }) {
  return <span className={`dot st-${s.status}`} title={t.status[s.status]} />;
}

interface Props { id: string; variant: TileVariant; slot?: number; onSlotDrop?: (slot: number, id: string) => void; onPick?: (id: string) => void }

export const SessionTile = memo(function SessionTile({ id, variant, slot, onSlotDrop, onPick }: Props) {
  const s = useLab((st) => st.sessions[id]);
  const focused = useLab((st) => st.ui.focusedId === id);
  const selected = useLab((st) => st.ui.selected.includes(id));
  const touch = useLab((st) => st.ui.touchMode[id] ?? !!st.sessions[id]?.device.hasTouch);
  const isFull = useLab((st) => st.ui.mode === 'fullscreen');
  const fixtures = useLab((st) => st.fixtures);
  const imgRef = useRef<HTMLImageElement>(null);
  const surfRef = useRef<HTMLDivElement>(null);
  const frame = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const [hasFrame, setHasFrame] = useState(false);
  const [urlDraft, setUrlDraft] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const moveRaf = useRef<number | null>(null);
  const pendingMove = useRef<InputEvent | null>(null);
  const pointerDown = useRef(false);

  useEffect(() => onFrame(id, (f) => {
    frame.current = { w: f.w, h: f.h };
    if (imgRef.current) imgRef.current.src = `data:image/jpeg;base64,${f.data}`;
    setHasFrame(true);
  }), [id]);
  useEffect(() => { if (s && DISCONNECTED.includes(s.status)) setHasFrame(false); }, [s?.status]);

  // Rueda: listener no pasivo para impedir el desplazamiento de la consola.
  useEffect(() => {
    const el = surfRef.current;
    if (!el || variant === 'thumb') return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toPage(e.clientX, e.clientY);
      if (p) send({ k: 'wheel', x: p.x, y: p.y, dx: e.deltaX, dy: e.deltaY, mods: mods(e) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  if (!s) return null;
  const connected = !DISCONNECTED.includes(s.status) && !(s.status === 'error' && !s.browserId);

  function send(ev: InputEvent) { sendRaw({ t: 'input', id, ev }); }

  /** Convierte coordenadas de pantalla a píxeles CSS del viewport emulado (object-fit: contain). */
  function toPage(cx: number, cy: number) {
    const img = imgRef.current; const { w, h } = frame.current;
    if (!img || !w || !h) return null;
    const r = img.getBoundingClientRect();
    const scale = Math.min(r.width / w, r.height / h);
    const ox = r.left + (r.width - w * scale) / 2, oy = r.top + (r.height - h * scale) / 2;
    const x = (cx - ox) / scale, y = (cy - oy) / scale;
    if (x < 0 || y < 0 || x > w || y > h) return null;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  }

  const focusMe = () => { if (getState().ui.focusedId !== id) setUi({ focusedId: id }); };

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (variant === 'thumb' || !connected) return;
    focusMe();
    surfRef.current?.focus({ preventScroll: true });
    const p = toPage(e.clientX, e.clientY); if (!p) return;
    e.preventDefault();
    surfRef.current?.setPointerCapture(e.pointerId);
    pointerDown.current = true;
    if (touch) send({ k: 'touch', type: 'start', x: p.x, y: p.y });
    else send({ k: 'mouse', type: 'down', x: p.x, y: p.y, button: BTN[e.button] ?? 'left', clickCount: e.detail || 1, mods: mods(e) });
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (variant === 'thumb' || !connected) return;
    if (touch && !pointerDown.current) return;
    const p = toPage(e.clientX, e.clientY); if (!p) return;
    pendingMove.current = touch ? { k: 'touch', type: 'move', x: p.x, y: p.y } : { k: 'mouse', type: 'move', x: p.x, y: p.y, button: 'none', clickCount: 0, mods: mods(e) };
    if (moveRaf.current == null) moveRaf.current = requestAnimationFrame(() => { moveRaf.current = null; if (pendingMove.current) send(pendingMove.current); pendingMove.current = null; });
  }
  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (variant === 'thumb' || !connected || !pointerDown.current) return;
    pointerDown.current = false;
    if (pendingMove.current) { send(pendingMove.current); pendingMove.current = null; }
    const p = toPage(e.clientX, e.clientY) ?? { x: 0, y: 0 };
    if (touch) send({ k: 'touch', type: 'end', x: p.x, y: p.y });
    else send({ k: 'mouse', type: 'up', x: p.x, y: p.y, button: BTN[e.button] ?? 'left', clickCount: e.detail || 1, mods: mods(e) });
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>, type: 'down' | 'up') {
    if (variant === 'thumb' || !connected) return;
    if (e.key === 'Escape' && isFull) { if (type === 'down') exitFullscreen(); e.preventDefault(); return; }
    // Ctrl/Cmd+V se resuelve con el evento paste (texto local -> página remota).
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') return;
    if (e.key === 'Process' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    send({ k: 'key', type, key: e.key, code: e.code });
  }

  const header = (
    <div className="tile-head">
      {variant !== 'thumb' && <input type="checkbox" className="sel" checked={selected} onChange={() => toggleSelected(id)} aria-label={`Seleccionar sesión ${num(s.index)}`} />}
      <span className="badge" aria-hidden>{num(s.index)}</span>
      <span className="tile-name" title={`${s.name} — ${s.profile}`}><b>{s.name}</b> <span className="muted">{s.profile}</span></span>
      <span className="tile-status"><StatusDot s={s} /> <span className="st-label">{t.status[s.status]}</span></span>
      {variant === 'compact' && connected && <>
        <button className="ic" title="Refrescar esta sesión" onClick={() => reloadSessions([id], 'una')}><RefreshCw size={14} /></button>
        <button className="ic" title="Ampliar" onClick={() => expand(id)}><Maximize2 size={14} /></button>
      </>}
    </div>
  );

  const controls = variant === 'full' && (
    <div className="tile-bar">
      <button className="ic" title="Atrás" disabled={!connected} onClick={() => sessionAction(id, 'back')}><ArrowLeft size={15} /></button>
      <button className="ic" title="Adelante" disabled={!connected} onClick={() => sessionAction(id, 'forward')}><ArrowRight size={15} /></button>
      {s.loading
        ? <button className="ic" title="Detener carga" onClick={() => sessionAction(id, 'stop')}><Square size={13} /></button>
        : <button className="ic" title="Refrescar esta sesión" disabled={!connected} onClick={() => reloadSessions([id], 'una')}><RefreshCw size={15} /></button>}
      <form className="url" onSubmit={(e) => { e.preventDefault(); if (urlDraft) void navigate(id, urlDraft); setUrlDraft(null); (document.activeElement as HTMLElement)?.blur(); }}>
        <input aria-label="URL de la sesión" value={urlDraft ?? s.url} disabled={!connected} spellCheck={false}
          onFocus={() => setUrlDraft('')} onBlur={() => setUrlDraft(null)} onChange={(e) => setUrlDraft(e.target.value)} placeholder="Escriba una URL autorizada y pulse Intro" />
      </form>
      <button className="ic" title="Capturar evidencia" disabled={!connected} onClick={() => capture([id])}><Camera size={15} /></button>
      <button className="ic" title={s.device.orientation === 'portrait' ? 'Girar a horizontal' : 'Girar a vertical'} disabled={!connected} onClick={() => sessionAction(id, 'rotate')}><RotateCw size={15} /></button>
      <button className={touch ? 'ic on' : 'ic'} title={touch ? 'Entrada táctil simulada (clic = toque)' : 'Entrada de ratón'} onClick={() => setUi({ touchMode: { ...getState().ui.touchMode, [id]: !touch } })}>{touch ? <Hand size={15} /> : <MousePointer2 size={15} />}</button>
      {isFull
        ? <button className="ic" title="Salir de pantalla completa (Esc)" onClick={exitFullscreen}><Minimize2 size={15} /></button>
        : <button className="ic" title="Pantalla completa" onClick={() => expand(id)}><Maximize2 size={15} /></button>}
      <div className="menu-wrap">
        <button className="ic" title="Más acciones" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreVertical size={15} /></button>
        {menu && <div className="menu" onMouseLeave={() => setMenu(false)} onClick={() => setMenu(false)}>
          {!connected && <button onClick={() => sessionAction(id, 'connect')}>Conectar</button>}
          <button disabled={!connected} onClick={() => sessionAction(id, 'reconnect')}>Reconectar transmisión</button>
          <button onClick={() => sessionAction(id, 'recover')}>Recuperar sesión</button>
          <button onClick={() => sessionAction(id, 'restart')}>Reiniciar (contexto nuevo)</button>
          <button disabled={!connected} onClick={() => sessionAction(id, 'disconnect')}>Desconectar</button>
          <div className="menu-sep" />
          <label className="menu-row" onClick={(e) => e.stopPropagation()}>Refresco automático
            <select value={s.autoRefreshSec} onChange={(e) => call({ t: 'autoRefresh', id, sec: Number(e.target.value) }).catch((er) => toast(er.message, 'error'))}>
              {[0, 5, 15, 30, 60, 120, 300].map((v) => <option key={v} value={v}>{v === 0 ? 'Desactivado' : `${v} s`}</option>)}
              {![0, 5, 15, 30, 60, 120, 300].includes(s.autoRefreshSec) && <option value={s.autoRefreshSec}>{s.autoRefreshSec} s</option>}
            </select>
          </label>
          <label className="menu-row" onClick={(e) => e.stopPropagation()}>Zoom visual
            <select value={getState().ui.zoom[id] ?? 1} onChange={(e) => setUi({ zoom: { ...getState().ui.zoom, [id]: Number(e.target.value) } })}>
              {[1, 1.25, 1.5, 2].map((z) => <option key={z} value={z}>{z === 1 ? 'Ajustar' : `${z * 100}%`}</option>)}
            </select>
          </label>
        </div>}
      </div>
    </div>
  );

  const zoom = getState().ui.zoom[id] ?? 1;
  const cls = ['tile', `v-${variant}`, focused && variant !== 'thumb' ? 'focused' : '', dragOver ? 'drag-over' : '', `st-${s.status}`].join(' ');

  return (
    <section className={cls} aria-label={`Sesión ${num(s.index)} ${s.name}`} data-session={id}
      draggable={variant !== 'full' || slot !== undefined ? true : undefined}
      onDragStart={(e) => { if ((e.target as HTMLElement).closest('.surface') && variant !== 'thumb') { e.preventDefault(); return; } e.dataTransfer.setData('text/msl-session', id); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={(e) => { if (slot !== undefined && e.dataTransfer.types.includes('text/msl-session')) { e.preventDefault(); setDragOver(true); } }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { setDragOver(false); const src = e.dataTransfer.getData('text/msl-session'); if (slot !== undefined && src && onSlotDrop) { e.preventDefault(); onSlotDrop(slot, src); } }}
      onClick={variant === 'thumb' ? () => onPick?.(id) : undefined}>
      {header}
      {controls}
      <div ref={surfRef} className={`surface${zoom > 1 ? ' zoomed' : ''}`} tabIndex={variant === 'thumb' ? -1 : 0}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onKeyDown={(e) => onKey(e, 'down')} onKeyUp={(e) => onKey(e, 'up')} onFocus={focusMe}
        onPaste={(e) => { const txt = e.clipboardData.getData('text/plain'); if (txt && connected) { e.preventDefault(); send({ k: 'text', text: txt }); } }}
        onContextMenu={(e) => { if (variant !== 'thumb') e.preventDefault(); }}>
        <img ref={imgRef} alt={`Pantalla de la sesión ${num(s.index)}`} draggable={false} style={{ visibility: hasFrame && connected ? 'visible' : 'hidden', ...(zoom > 1 ? { width: `${zoom * 100}%`, height: 'auto', maxHeight: 'none' } : {}) }} />
        {!connected && (
          <div className="placeholder">
            <Plug size={variant === 'thumb' ? 16 : 26} />
            {variant !== 'thumb' && <>
              <p>{s.status === 'finalizada' ? 'Sesión finalizada' : s.error ?? 'Sesión desconectada'}</p>
              <button className="btn primary" onClick={() => sessionAction(id, s.status === 'error' ? 'recover' : 'connect')}>{s.status === 'error' ? 'Recuperar' : 'Conectar'}</button>
            </>}
          </div>
        )}
        {connected && !hasFrame && variant !== 'thumb' && <div className="placeholder subtle"><p>Esperando imagen…</p></div>}
        {variant !== 'thumb' && s.status === 'error' && connected && (
          <div className="banner error" role="alert">
            <span>{s.error}</span>
            <button className="btn" onClick={() => sessionAction(id, 'recover')}>Recuperar</button>
            <button className="btn" onClick={() => reloadSessions([id], 'una')}>Reintentar</button>
          </div>
        )}
        {variant !== 'thumb' && s.needsRestart && (
          <div className="banner">El dispositivo cambió; reinicie la sesión para aplicarlo. <button className="btn" onClick={() => sessionAction(id, 'restart')}>Reiniciar</button></div>
        )}
        {variant !== 'thumb' && s.pendingDialog && (
          <div className="overlay-box" role="dialog" aria-label="Diálogo de la página">
            <p><b>La página muestra un diálogo ({s.pendingDialog.type})</b></p>
            <p className="pre">{s.pendingDialog.message}</p>
            <div className="modal-actions">
              <button className="btn" onClick={() => call({ t: 'dialog', id, accept: false })}>Cancelar</button>
              <button className="btn primary" onClick={() => call({ t: 'dialog', id, accept: true, text: s.pendingDialog?.type === 'prompt' ? (window.prompt('Respuesta para la página') ?? '') : undefined })}>Aceptar</button>
            </div>
          </div>
        )}
        {variant !== 'thumb' && s.pendingFileChooser && (
          <div className="overlay-box" role="dialog" aria-label="Seleccionar archivo de prueba">
            <p><b>Seleccione un archivo de prueba autorizado</b></p>
            <ul className="file-list">
              {fixtures.map((f) => <li key={f}><button className="btn" onClick={() => call({ t: 'fileChoose', id, file: f }).catch((er) => toast(er.message, 'error'))}>{f}</button></li>)}
              {!fixtures.length && <li className="muted">No hay archivos en fixtures/uploads</li>}
            </ul>
            <button className="btn" onClick={() => call({ t: 'fileChoose', id, file: null })}><X size={13} /> Cancelar</button>
          </div>
        )}
      </div>
    </section>
  );
});
