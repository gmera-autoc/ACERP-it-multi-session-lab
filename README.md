# TERAB-IT Multi-Session Lab

Consola web de pruebas multiusuario: hasta 15 sesiones de navegador aisladas (Chromium + Playwright), cada una con su
propia autenticación y emulación de dispositivo, operadas desde una sola pantalla con modos individual, cuatro, general
y pantalla completa. Independiente de ACERP; sirve para cualquier aplicación web autorizada.

## Estado — 19/12/2026 (America/Santo_Domingo)

| Fase | Estado |
|---|---|
| MSL-T00 Viabilidad | Completada: viable en el contenedor; **acceso del Director bloqueado** ([informe](docs/05-testing/viabilidad-MSL-T00.md)) |
| MSL-T01 Documentación | Completada (`docs/`) |
| MSL-T02–T04 Motor, consola, integración | Completadas y probadas |
| MSL-T05 Escalabilidad 2→15 | Completada con mediciones ([ADR-004](docs/04-decisions/ADR-004-topologia-chromium.md)) |
| MSL-T06 QA | 58/58 pruebas aprobadas ([informe](docs/05-testing/informe-pruebas.md)) |
| MSL-T07 Entrega | Publicado en [gmera-autoc/ACERP-it-multi-session-lab](https://github.com/gmera-autoc/ACERP-it-multi-session-lab) (público). D-01 decidida: equipo de pruebas propio, acceso desde otro equipo (v0.3.0); falta instalarlo ([guía](docs/08-release/instalacion-equipo-pruebas.md)) |

Criterios de aceptación: **17 aprobados, 1 no ejecutado (CA-15: falta instalar en el equipo de pruebas)** — [detalle](docs/02-requirements/criterios-aceptacion.md).
Validado contra un destino sintético local; la validación con ACERP TEST está pendiente (D-02).

Qué distingue cada estado: *Demostrado* = prueba automatizada aprobada; *Implementado* = código sin prueba específica;
*Bloqueado* = depende de infraestructura no disponible. Nada en este repositorio simula sesiones: cada mosaico es un
Chromium real.

## Inicio rápido
```bash
npm ci && npm run build
```
```bash
npm run target
```
```bash
MSL_ACCESS_TOKEN='<token>' npm start
```
Luego abra `http://127.0.0.1:4700`. Pruebas: `npm test`. Detalles: [manual técnico](docs/08-release/manual-tecnico.md).
Para el equipo de pruebas (Windows o Linux, configuración en `.env`, diagnóstico con `npm run doctor`): [guía de instalación](docs/08-release/instalacion-equipo-pruebas.md).

## Documentación
[Visión](docs/01-vision/vision-y-alcance.md) · [Requerimientos](REQUIREMENTS.md) · [Arquitectura](ARCHITECTURE.md) ·
[Decisiones](docs/04-decisions/) · [Plan de pruebas](TEST-PLAN.md) · [Seguridad](SECURITY.md) ·
[Manual de usuario](docs/07-user-guide/manual-usuario.md) · [Hoja de ruta](ROADMAP.md) · [Cambios](CHANGELOG.md) ·
[Traspaso](HANDOFF.md) · [Decisiones pendientes](docs/09-governance/decisiones-pendientes.md) · [Riesgos](docs/09-governance/riesgos.md)

## Restricciones respetadas
No usa la PC del cliente, WSL, Docker local, servidores ni base de datos de ACERP, Cloudflare ni servicios pagos.
Los perfiles móviles son emulación de Chromium, no Android/iOS reales.
