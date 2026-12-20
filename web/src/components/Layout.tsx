// Modalidades de visualización. Desacopladas del ciclo de vida de los navegadores:
// cambiar de modalidad solo cambia qué mosaicos se dibujan y su nivel de transmisión.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect } from 'react';
import { exitFullscreen, getState, placeInSlot, setUi, sidebarIds, stageIds, toggleSelected, useLab, activeIds } from '../store';
import { SessionTile } from './SessionTile';
import { t } from '../i18n';

function gridShape(n: number, shape: 'auto' | '5x3' | '3x5', w: number, h: number): { cols: number; rows: number } {
  if (shape === '5x3' && n > 9) return { cols: 5, rows: 3 };
  if (shape === '3x5' && n > 9) return { cols: 3, rows: 5 };
  // Adaptable: busca la cuadrícula que deja mosaicos más grandes para la proporción disponible.
  let best = { cols: 1, rows: n, score: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = w / cols, ch = h / rows;
    const score = Math.min(cw / 16, ch / 10) * (n / (cols * rows)) ** 0.1;
    if (score > best.score) best = { cols, rows, score };
  }
  return best;
}

export function Stage() {
  const mode = useLab((s) => s.ui.mode);
  const ids = useLab((s) => stageIds(s).join(','));
  const shape = useLab((s) => s.ui.gridShape);
  const slotCount = useLab((s) => s.ui.slotCount);
  const count = useLab((s) => s.workspace?.sessionCount ?? 0);
  const list = ids ? ids.split(',') : [];

  useEffect(() => {
    if (mode !== 'fullscreen') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement)?.closest?.('.surface')) exitFullscreen(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  if (!count) return <main className="stage empty"><p>Configure el número de sesiones en Configuración.</p></main>;
  if (!list.length) return <main className="stage empty"><p>No hay sesiones para mostrar.</p></main>;

  let cols = 1, rows = 1;
  if (mode === 'quad') { cols = 2; rows = 2; }
  if (mode === 'slots') { cols = slotCount === 2 ? 2 : slotCount === 6 ? 3 : 4; rows = slotCount === 2 ? 1 : 2; }
  if (mode === 'grid') {
    const w = window.innerWidth - 16, h = window.innerHeight - 120;
    ({ cols, rows } = gridShape(list.length, shape, w, h));
  }
  const variant = mode === 'grid' && list.length > 4 ? 'compact' : 'full';
  const slotted = mode === 'quad' || mode === 'slots';
  return (
    <main className={`stage m-${mode}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
      {list.map((id, i) => (
        <SessionTile key={id} id={id} variant={variant} slot={slotted ? i : undefined} onSlotDrop={slotted ? placeInSlot : undefined} />
      ))}
    </main>
  );
}

export function Sidebar() {
  const open = useLab((s) => s.ui.sidebarOpen);
  const mode = useLab((s) => s.ui.mode);
  const ids = useLab((s) => sidebarIds(s).join(','));
  const all = useLab((s) => activeIds(s).join(','));
  const selected = useLab((s) => s.ui.selected);
  const sessions = useLab((s) => s.sessions);
  if (mode === 'fullscreen' || mode === 'grid') return null;
  const list = ids ? ids.split(',') : [];
  const allIds = all ? all.split(',') : [];

  const pick = (id: string) => {
    const ui = getState().ui;
    if (ui.mode === 'single') setUi({ primaryId: id, focusedId: id });
    else {
      // Reemplaza la pantalla enfocada (o la primera) del modo cuatro/personalizado.
      const stage = stageIds();
      const slot = Math.max(0, stage.indexOf(ui.focusedId));
      placeInSlot(slot, id);
      setUi({ focusedId: id });
    }
  };

  return (
    <aside className={open ? 'sidebar' : 'sidebar closed'} aria-label="Sesiones disponibles">
      <div className="side-head">
        <button className="ic" onClick={() => setUi({ sidebarOpen: !open })} title={open ? 'Plegar panel' : 'Mostrar panel'} aria-expanded={open}>
          {open ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
        {open && <span>Sesiones <span className="muted">({list.length} en espera)</span></span>}
      </div>
      {open && <>
        <div className="side-select">
          <span>{selected.length} seleccionadas</span>
          <button className="link" onClick={() => setUi({ selected: allIds })}>Todas</button>
          <button className="link" onClick={() => setUi({ selected: [] })}>Ninguna</button>
        </div>
        <div className="side-list">
          {list.map((id) => (
            <div key={id} className="thumb-row">
              <input type="checkbox" checked={selected.includes(id)} onChange={() => toggleSelected(id)} aria-label={`Seleccionar ${sessions[id]?.name ?? id}`} />
              <SessionTile id={id} variant="thumb" onPick={pick} />
            </div>
          ))}
          {!list.length && <p className="muted pad">Todas las sesiones activas están en pantalla.</p>}
        </div>
        <p className="hint">Clic para {mode === 'single' ? 'mostrarla como principal' : 'sustituir la pantalla enfocada'}. {mode !== 'single' && 'También puede arrastrarla sobre una pantalla.'}</p>
      </>}
      {!open && <div className="side-mini">{list.map((id) => { const s = sessions[id]; return s ? <button key={id} className={`mini st-${s.status}`} title={`${s.name}: ${t.status[s.status]}`} onClick={() => pick(id)}>{String(s.index).padStart(2, '0')}</button> : null; })}</div>}
    </aside>
  );
}
