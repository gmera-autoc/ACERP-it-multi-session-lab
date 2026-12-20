// Perfiles de EMULACIÓN de dispositivos sobre Chromium.
// No ejecutan Android ni iOS reales: solo ajustan viewport, densidad, agente de
// usuario y eventos táctiles. Un perfil "iPhone" sigue siendo Chromium.
import type { DeviceConfig } from './protocol';

export interface DeviceProfile {
  id: string;
  label: string;
  family: 'android' | 'iphone' | 'tablet-android' | 'ipad' | 'desktop' | 'laptop' | 'custom';
  width: number;
  height: number;
  dpr: number;
  isMobile: boolean;
  hasTouch: boolean;
  userAgent?: string;
}

export const DEVICE_PROFILES: DeviceProfile[] = [
  { id: 'android', label: 'Android · Pixel 7 (emulado)', family: 'android', width: 412, height: 915, dpr: 2.625, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' },
  { id: 'iphone', label: 'iPhone 14 (emulado en Chromium)', family: 'iphone', width: 390, height: 844, dpr: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  { id: 'tablet-android', label: 'Tablet Android · Galaxy Tab S4 (emulada)', family: 'tablet-android', width: 712, height: 1138, dpr: 2.25, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-T835) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  { id: 'ipad', label: 'iPad 10.2" (emulado en Chromium)', family: 'ipad', width: 810, height: 1080, dpr: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  { id: 'desktop', label: 'Escritorio 1920×1080', family: 'desktop', width: 1920, height: 1080, dpr: 1, isMobile: false, hasTouch: false },
  { id: 'laptop', label: 'Laptop 1366×768', family: 'laptop', width: 1366, height: 768, dpr: 1, isMobile: false, hasTouch: false },
  { id: 'custom', label: 'Resolución personalizada', family: 'custom', width: 1024, height: 768, dpr: 1, isMobile: false, hasTouch: false },
];

export function profileById(id: string): DeviceProfile {
  return DEVICE_PROFILES.find((p) => p.id === id) ?? DEVICE_PROFILES[4];
}

export function deviceFromProfile(id: string): DeviceConfig {
  const p = profileById(id);
  return { profileId: p.id, width: p.width, height: p.height, dpr: p.dpr, isMobile: p.isMobile, hasTouch: p.hasTouch,
    userAgent: p.userAgent, orientation: p.width > p.height ? 'landscape' : 'portrait' };
}

/** Viewport efectivo según orientación (el perfil guarda las medidas en vertical/nativas). */
export function effectiveViewport(d: DeviceConfig): { width: number; height: number } {
  const portrait = { width: Math.min(d.width, d.height), height: Math.max(d.width, d.height) };
  const landscape = { width: portrait.height, height: portrait.width };
  return d.orientation === 'portrait' ? portrait : landscape;
}

/** Valida y acota una configuración de dispositivo recibida del cliente. */
export function sanitizeDevice(d: Partial<DeviceConfig>, fallback: DeviceConfig): DeviceConfig {
  const clamp = (n: unknown, lo: number, hi: number, def: number) => {
    const v = Number(n); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  };
  const ua = typeof d.userAgent === 'string' ? d.userAgent.replace(/[\r\n]/g, '').slice(0, 400) : fallback.userAgent;
  return {
    profileId: typeof d.profileId === 'string' ? d.profileId.slice(0, 40) : fallback.profileId,
    width: Math.round(clamp(d.width, 240, 3840, fallback.width)),
    height: Math.round(clamp(d.height, 240, 2400, fallback.height)),
    dpr: clamp(d.dpr, 1, 4, fallback.dpr),
    isMobile: typeof d.isMobile === 'boolean' ? d.isMobile : fallback.isMobile,
    hasTouch: typeof d.hasTouch === 'boolean' ? d.hasTouch : fallback.hasTouch,
    userAgent: ua || undefined,
    orientation: d.orientation === 'landscape' || d.orientation === 'portrait' ? d.orientation : fallback.orientation,
  };
}
