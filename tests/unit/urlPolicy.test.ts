import { describe, expect, it } from 'vitest';
import { UrlPolicy, isPrivateHost, parseAllowedHosts } from '../../server/src/security/urlPolicy';

describe('política de destinos (MSL-04, seguridad)', () => {
  const p = new UrlPolicy('127.0.0.1:4600, *.acerp-test.example, https://erp.example.com');

  it('acepta hosts autorizados y normaliza esquema', () => {
    expect(p.validateNavigation('http://127.0.0.1:4600/login').ok).toBe(true);
    expect(p.validateNavigation('app.acerp-test.example/x').url).toBe('https://app.acerp-test.example/x');
    expect(p.validateNavigation('https://erp.example.com/').ok).toBe(true);
  });
  it('rechaza puertos, esquemas o hosts no autorizados', () => {
    expect(p.validateNavigation('http://127.0.0.1:22/').ok).toBe(false);
    expect(p.validateNavigation('http://erp.example.com/').ok).toBe(false); // regla exige https
    expect(p.validateNavigation('file:///etc/passwd').ok).toBe(false);
    expect(p.validateNavigation('javascript:alert(1)').ok).toBe(false);
    expect(p.validateNavigation('chrome://settings').ok).toBe(false);
    expect(p.validateNavigation('https://acerp-test.example.evil.com/').ok).toBe(false);
    expect(p.validateNavigation('http://169.254.169.254/latest/meta-data').ok).toBe(false);
  });
  it('rechaza credenciales incrustadas en la URL', () => {
    expect(p.validateNavigation('http://u:p@127.0.0.1:4600/').ok).toBe(false);
  });
  it('controla subrecursos según el modo', () => {
    expect(p.checkRequest('data:image/png;base64,AA==', false).ok).toBe(true);
    expect(p.checkRequest('https://cdn.example.org/a.js', false).ok).toBe(false);
    const pub = new UrlPolicy('127.0.0.1:4600', 'public');
    expect(pub.checkRequest('https://cdn.example.org/a.js', false).ok).toBe(true);
    expect(pub.checkRequest('http://10.0.0.5/admin', false).ok).toBe(false);
    expect(pub.checkRequest('https://cdn.example.org/', true).ok).toBe(false); // documentos siempre por lista blanca
  });
  it('detecta direcciones privadas y formas ofuscadas', () => {
    for (const h of ['localhost', '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '[::1]', 'fd00::1', '2130706433', '0x7f000001', 'metadata.google.internal'])
      expect(isPrivateHost(h), h).toBe(true);
    for (const h of ['8.8.8.8', 'example.com', '172.32.0.1']) expect(isPrivateHost(h), h).toBe(false);
  });
  it('interpreta reglas con esquema, puerto y comodín', () => {
    expect(parseAllowedHosts('https://*.a.com:8443')).toEqual([{ host: 'a.com', wildcard: true, port: '8443', scheme: 'https' }]);
  });
});
