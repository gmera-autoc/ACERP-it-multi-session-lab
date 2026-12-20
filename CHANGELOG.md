# Cambios

## 0.2.0 — 19/12/2026 (America/Santo_Domingo)
- D-01 decidida: equipo de pruebas propio. Preparación para ese equipo:
  - Configuración por archivo `.env` (plantilla `.env.example`), necesaria en Windows.
  - HTTPS/WSS opcional (`MSL_TLS_CERT`, `MSL_TLS_KEY`) con cookie `Secure`.
  - El servidor se niega a escuchar fuera de 127.0.0.1 sin TLS, salvo `MSL_ALLOW_INSECURE_NETWORK=1`.
  - `npm run doctor`: diagnóstico del equipo; `npm run setup:browser`: instala Chromium.
  - Métricas que dependen de `/proc` se informan como "no disponible" en lugar de 0 (Windows).
- Guía `docs/08-release/instalacion-equipo-pruebas.md`. 3 pruebas nuevas (55/55).

## 0.1.1 — 19/12/2026 (America/Santo_Domingo)
- Publicación en GitHub (D-03). Corregido: `server/src/evidence/evidenceStore.ts` no estaba en el commit inicial porque la regla
  `evidence/` de `.gitignore` (sin anclar) lo excluía; detectado al compilar desde un clon limpio. Regla anclada a la raíz.
- Verificación desde clon limpio: typecheck, compilación y 52/52 pruebas.

## 0.1.0 — 19/12/2026 (America/Santo_Domingo)
- MSL-T00: informe de viabilidad y PoC de dos sesiones.
- Motor: 15 sesiones aisladas, pool de Chromium (5 contextos/navegador), screencast CDP por niveles, entrada CDP
  (ratón, teclado, rueda, toque), diálogos, carga de archivos de prueba, descargas, recuperación y reinicio individuales.
- Seguridad: acceso por token y cookie HttpOnly, verificación de origen del WebSocket, lista blanca de destinos,
  guardia CDP `Fetch` contra SSRF y redirecciones, saneamiento de URL, CSV sin fórmulas, CSP.
- Consola React: modos individual, cuatro (arrastrar y soltar), general (adaptable, 5×3, 3×5), pantalla completa,
  personalizada (2/6/8); refresco individual, selectivo, general y automático; capturas; eventos; métricas medidas;
  configuración; persistencia visual; interfaz en español preparada para i18n.
- Evidencias: capturas PNG con metadatos y SHA-256; exportación JSON, CSV y reporte QA HTML.
- Pruebas: 20 unitarias, 19 de integración, 13 E2E; bench de escalado y topologías.
- Documentación completa en `docs/` (01–09).
