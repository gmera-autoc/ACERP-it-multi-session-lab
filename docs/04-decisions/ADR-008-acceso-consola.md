# ADR-008 — Acceso a la consola por token y cookie HttpOnly

Estado: aceptada. Un token (variable `MSL_ACCESS_TOKEN` o generado y escrito en `data/access-token.txt` con permisos
600, nunca en el registro) se canjea por una cookie `HttpOnly; SameSite=Strict` de 12 h. Toda la API y el WebSocket la
exigen; el WebSocket exige además `Origin` igual al host (anti-secuestro entre sitios). 10 intentos por minuto por IP.
El servidor escucha solo en `127.0.0.1` salvo decisión explícita (`MSL_HOST`). Para exposición fuera del bucle local se
requiere autorización del Director.

Actualización 19/12/2026 (D-01, equipo de pruebas propio): el servidor sirve HTTPS/WSS con `MSL_TLS_CERT`/`MSL_TLS_KEY`, marca la
cookie `Secure` y se niega a escuchar fuera del bucle local sin TLS salvo `MSL_ALLOW_INSECURE_NETWORK=1`. Configuración en `.env`.
