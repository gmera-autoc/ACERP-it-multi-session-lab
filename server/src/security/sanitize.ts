// Saneamiento de URLs y textos antes de registrarlos o mostrarlos como evidencia.

/** Quita credenciales, fragmento y los VALORES de todos los parámetros de consulta. */
export function sanitizeUrl(raw: string): string {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return u.protocol === 'about:' ? raw : `${u.protocol}…`;
    u.username = ''; u.password = ''; u.hash = '';
    const keys = [...new Set([...u.searchParams.keys()])];
    u.search = '';
    const q = keys.map((k) => `${encodeURIComponent(k)}=***`).join('&');
    return u.toString() + (q ? `?${q}` : '');
  } catch {
    return '(url inválida)';
  }
}

/** Texto apto para un nombre de archivo o identificador de prueba. */
export function safeId(raw: unknown, fallback: string, max = 40): string {
  const s = String(raw ?? '').trim().replace(/[^A-Za-z0-9._-]/g, '-').replace(/-+/g, '-').slice(0, max);
  return /^[A-Za-z0-9]/.test(s) ? s : fallback;
}

export function safeLabel(raw: unknown, max = 60): string {
  return String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}
