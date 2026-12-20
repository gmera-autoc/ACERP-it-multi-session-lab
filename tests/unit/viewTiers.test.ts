import { beforeEach, describe, expect, it } from 'vitest';
import { computeTiers, getState, setUi, sidebarIds, stageIds } from '../../web/src/store';
import type { LabState } from '../../web/src/store';

const ws = (n: number) => ({ projectName: 'P', workspaceName: 'W', baseUrl: 'http://x', environment: 'pruebas' as const, sessionCount: n, defaultDeviceId: 'android', layout: 'single' as const, refreshConcurrency: 3, testId: 'T' });
const st = (n: number, ui: Partial<LabState['ui']>): LabState => ({ ...getState(), workspace: ws(n), ui: { ...getState().ui, ...ui } });

describe('modalidades y niveles de transmisión (MSL-08..11, MSL-19)', () => {
  beforeEach(() => setUi({ order: Array.from({ length: 15 }, (_, i) => `s${String(i + 1).padStart(2, '0')}`) }));
  it('individual: una principal en alta calidad y el resto en miniatura', () => {
    const s = st(15, { mode: 'single', primaryId: 's07', sidebarOpen: true });
    expect(stageIds(s)).toEqual(['s07']);
    expect(sidebarIds(s)).toHaveLength(14);
    const t = computeTiers(s);
    expect(t.s07).toBe('high'); expect(t.s01).toBe('thumb');
  });
  it('panel plegado suspende la transmisión de las miniaturas', () => {
    const t = computeTiers(st(15, { mode: 'single', primaryId: 's01', sidebarOpen: false }));
    expect(t.s02).toBe('hidden');
  });
  it('cuatro: respeta la selección y completa huecos', () => {
    const s = st(15, { mode: 'quad', quadIds: ['s03', 's09', 's99', 's03'] });
    expect(stageIds(s)).toEqual(['s03', 's09', 's01', 's02']);
    expect(computeTiers(s).s09).toBe('medium');
  });
  it('general: muestra las 15 en baja calidad', () => {
    const s = st(15, { mode: 'grid' });
    expect(stageIds(s)).toHaveLength(15);
    expect(new Set(Object.values(computeTiers(s)))).toEqual(new Set(['low']));
  });
  it('pantalla completa: solo una, las demás suspendidas', () => {
    const t = computeTiers(st(15, { mode: 'fullscreen', fullscreenId: 's12' }));
    expect(t.s12).toBe('high');
    expect(Object.values(t).filter((v) => v !== 'hidden')).toHaveLength(1);
  });
  it('sesiones fuera de la cantidad configurada nunca se transmiten', () => {
    const t = computeTiers(st(4, { mode: 'grid' }));
    expect(t.s05).toBe('hidden'); expect(t.s04).toBe('medium');
  });
});
