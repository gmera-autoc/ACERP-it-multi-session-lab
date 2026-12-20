import { describe, expect, it } from 'vitest';
import { DEVICE_PROFILES, deviceFromProfile, effectiveViewport, sanitizeDevice } from '../../shared/devices';

describe('perfiles de emulación (MSL-03)', () => {
  it('incluye las familias requeridas', () => {
    const fam = new Set(DEVICE_PROFILES.map((p) => p.family));
    for (const f of ['android', 'iphone', 'tablet-android', 'ipad', 'desktop', 'laptop', 'custom']) expect(fam.has(f as never)).toBe(true);
  });
  it('rotula los perfiles iOS como emulados, no como Safari real', () => {
    for (const p of DEVICE_PROFILES.filter((x) => x.family === 'iphone' || x.family === 'ipad')) expect(p.label).toMatch(/emulad/i);
  });
  it('calcula la orientación', () => {
    const d = deviceFromProfile('android');
    expect(effectiveViewport(d)).toEqual({ width: 412, height: 915 });
    expect(effectiveViewport({ ...d, orientation: 'landscape' })).toEqual({ width: 915, height: 412 });
    expect(effectiveViewport(deviceFromProfile('desktop'))).toEqual({ width: 1920, height: 1080 });
  });
  it('acota valores recibidos del cliente', () => {
    const d = sanitizeDevice({ width: 99999, height: -1, dpr: 10, userAgent: 'x\r\ny' }, deviceFromProfile('laptop'));
    expect(d).toMatchObject({ width: 3840, height: 240, dpr: 4, userAgent: 'xy' });
  });
});
