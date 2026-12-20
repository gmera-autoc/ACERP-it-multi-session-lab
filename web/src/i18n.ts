// Textos de la interfaz. Preparado para internacionalización: agregar otro
// diccionario con las mismas claves y seleccionar por `lang`.
import type { LayoutMode, SessionStatus } from '../../shared/protocol';

const es = {
  status: {
    desconectada: 'Desconectada', conectando: 'Conectando', conectada: 'Conectada', cargando: 'Cargando', activa: 'Activa',
    inactiva: 'Inactiva', error: 'Error', reconectando: 'Reconectando', finalizada: 'Finalizada',
  } satisfies Record<SessionStatus, string>,
  mode: { single: 'Individual', quad: 'Cuatro', grid: 'General', fullscreen: 'Pantalla completa', slots: 'Personalizada' } satisfies Record<LayoutMode, string>,
  env: { desarrollo: 'Desarrollo', pruebas: 'Pruebas', qa: 'QA', preproduccion: 'Preproducción' } as Record<string, string>,
};

export type Dict = typeof es;
const dicts: Record<string, Dict> = { es };
export const lang = 'es';
export const t: Dict = dicts[lang];
