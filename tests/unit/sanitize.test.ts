import { describe, expect, it } from 'vitest';
import { safeId, safeLabel, sanitizeUrl } from '../../server/src/security/sanitize';
import { toCsv } from '../../server/src/evidence/evidenceStore';
import { mapLimit } from '../../server/src/engine/sessionManager';

describe('saneamiento de evidencias y registros (MSL-24/25)', () => {
  it('elimina valores de parámetros, fragmento y credenciales', () => {
    expect(sanitizeUrl('https://u:p@h.com/a?token=abc&x=1&x=2#frag')).toBe('https://h.com/a?token=***&x=***');
    expect(sanitizeUrl('http://h/')).toBe('http://h/');
    expect(sanitizeUrl('not a url')).toBe('(url inválida)');
  });
  it('genera identificadores seguros', () => {
    expect(safeId('../../etc/passwd', 'X')).toBe('X'); // nunca empieza con punto ni contiene separadores
    expect(safeId('PRUEBA 001', 'X')).toBe('PRUEBA-001');
    expect(safeId('', 'X')).toBe('X');
    expect(safeLabel('a\u0000b\nc')).toBe('abc');
  });
  it('neutraliza fórmulas en CSV', () => {
    const csv = toCsv([{ a: '=HYPERLINK("x")', b: 'ok, sí' }], ['a', 'b']);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"ok, sí"');
  });
  it('limita la concurrencia de operaciones masivas (MSL-15)', async () => {
    let live = 0, peak = 0;
    const r = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => { live++; peak = Math.max(peak, live); await new Promise((x) => setTimeout(x, 10)); live--; if (n === 4) throw new Error('x'); return n; });
    expect(peak).toBe(3);
    expect(r.filter((x) => x.status === 'rejected')).toHaveLength(1);
  });
});
