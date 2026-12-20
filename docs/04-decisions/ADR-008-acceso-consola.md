# ADR-008 — Acceso a la consola por token y cookie HttpOnly

Estado: aceptada. Un token (variable `MSL_ACCESS_TOKEN` o generado y escrito en `data/access-token.txt` con permisos
600, nunca en el registro) se canjea por una cookie `HttpOnly; SameSite=Strict` de 12 h. Toda la API y el WebSocket la
exigen; el WebSocket exige además `Origin` igual al host (anti-secuestro entre sitios). 10 intentos por minuto por IP.
El servidor escucha solo en `127.0.0.1` salvo decisión explícita (`MSL_HOST`). Para exposición fuera del bucle local se
requiere TLS delante (no incluido) y autorización del Director.
