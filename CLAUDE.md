# Instrucciones para asistentes (TERAB-IT Multi-Session Lab)

- Leer `README.md` y `HANDOFF.md` al iniciar. Son la memoria vigente.
- Proyecto independiente de ACERP: no modificar ACERP, su base de datos ni sus servidores. Nunca probar en producción.
- No publicar externamente, contratar servicios, usar Cloudflare ni infraestructura del cliente sin autorización del Director.
- Antes de marcar un requerimiento "Demostrado", debe existir una prueba automatizada aprobada (`npm test`).
- Cambios de protocolo: `shared/protocol.ts` + `docs/03-architecture/arquitectura.md`.
- Decisiones técnicas: nuevo ADR en `docs/04-decisions/` (no reutilizar números).
- En Claude Code Cloud: Chromium está en `/opt/pw-browsers`; no ejecutar `playwright install`. Las pruebas con
  navegadores corren en serie (4 vCPU).
- No versionar `data/`, tokens, credenciales ni capturas de aplicaciones reales. Las capturas de `docs/` son del destino sintético.
- Fechas en America/Santo_Domingo. Actualizar README, CHANGELOG y HANDOFF al cerrar cada tarea.
- Distinguir siempre: implementado, demostrado, simulado, pendiente, bloqueado.
