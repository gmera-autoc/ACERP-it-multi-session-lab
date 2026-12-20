// Acciones de la consola con las confirmaciones exigidas por los requisitos.
import type { EvidenceRecord, SessionAction } from '../../shared/protocol';
import { confirmAction } from './components/Confirm';
import { call, getState, toast } from './store';

const label = (id: string) => { const s = getState().sessions[id]; return s ? `S${String(s.index).padStart(2, '0')} ${s.name}` : id; };

async function guard<T>(p: Promise<T>, ok?: string): Promise<T | undefined> {
  try { const r = await p; if (ok) toast(ok); return r; } catch (e) { toast(e instanceof Error ? e.message : 'Operación fallida', 'error'); return undefined; }
}

/** Refresco real de páginas; advierte si hay formularios modificados (MSL-14). */
export async function reloadSessions(ids: string[], scope: 'una' | 'seleccion' | 'todas') {
  if (!ids.length) { toast('No hay sesiones conectadas para refrescar', 'error'); return; }
  if (scope === 'todas' && !(await confirmAction('Refrescar todas las sesiones', `Se recargarán ${ids.length} páginas, con un máximo de ${getState().workspace?.refreshConcurrency ?? 3} a la vez. Los datos no guardados en esas páginas pueden perderse.`, 'Refrescar todas'))) return;
  const r = await guard(call<{ reloaded: string[]; dirty: string[] }>({ t: 'reloadMany', ids }));
  if (!r) return;
  if (r.dirty.length) {
    const ok = await confirmAction('Hay información sin guardar', `Formularios modificados en: ${r.dirty.map(label).join(', ')}. Si recarga, esos datos se perderán.`, 'Recargar de todos modos', true);
    if (!ok) return;
    await guard(call({ t: 'reloadMany', ids, force: true }));
  }
}

export async function sessionAction(id: string, action: SessionAction) {
  if (action === 'restart' && !(await confirmAction('Reiniciar sesión', `${label(id)} se abrirá en un contexto nuevo. Se cerrará la autenticación y se perderán los datos no guardados.`, 'Reiniciar', true))) return;
  if (action === 'disconnect' && !(await confirmAction('Desconectar sesión', `${label(id)} se cerrará y se eliminarán sus cookies y almacenamiento temporal.`, 'Desconectar', true))) return;
  if (action === 'reload') { await reloadSessions([id], 'una'); return; }
  const r = await guard(call<{ mode: string; authPreserved: boolean }>({ t: 'action', id, action }));
  if (action === 'recover' && r) toast(r.authPreserved ? `${label(id)} recuperada en el mismo contexto: la autenticación se conserva si usa cookies` : `${label(id)} recuperada con contexto nuevo: inicie sesión otra vez`);
}

export async function navigate(id: string, url: string) { await guard(call({ t: 'navigate', id, url })); }

export async function capture(ids: string[]) {
  if (!ids.length) { toast('No hay sesiones conectadas para capturar', 'error'); return; }
  const recs = await guard(call<EvidenceRecord[]>({ t: 'capture', ids, testId: getState().workspace?.testId }));
  if (recs) toast(`${recs.length} evidencia(s) guardada(s) en la prueba ${getState().workspace?.testId}`);
}

export const connectedIds = (ids: string[]) => ids.filter((id) => {
  const s = getState().sessions[id]; return s && !['desconectada', 'finalizada', 'conectando'].includes(s.status) && !(s.status === 'error' && !s.url);
});
