import { useEffect, useRef, useState } from 'react';

interface Ask { title: string; body: string; ok: string; danger?: boolean; resolve: (v: boolean) => void }
let push: ((a: Ask) => void) | null = null;

/** Confirmación modal accesible; devuelve true si el operador acepta. */
export function confirmAction(title: string, body: string, ok = 'Continuar', danger = false): Promise<boolean> {
  return new Promise((resolve) => { if (push) push({ title, body, ok, danger, resolve }); else resolve(window.confirm(body)); });
}

export function ConfirmHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { push = setAsk; return () => { push = null; }; }, []);
  useEffect(() => { okRef.current?.focus(); }, [ask]);
  if (!ask) return null;
  const done = (v: boolean) => { ask.resolve(v); setAsk(null); };
  return (
    <div className="modal-backdrop" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } }}>
      <div className="modal small" role="alertdialog" aria-labelledby="cf-t" aria-describedby="cf-b">
        <h2 id="cf-t">{ask.title}</h2>
        <p id="cf-b">{ask.body}</p>
        <div className="modal-actions">
          <button className="btn" onClick={() => done(false)}>Cancelar</button>
          <button ref={okRef} className={ask.danger ? 'btn danger' : 'btn primary'} onClick={() => done(true)}>{ask.ok}</button>
        </div>
      </div>
    </div>
  );
}
