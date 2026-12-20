# Decisiones pendientes del Director

**D-01 — Dónde ejecutar la consola para uso interactivo (CA-15). Decidida (19/12/2026): equipo de pruebas propio.**
Se descartaron la máquina virtual pagada y el uso solo automatizado. Preparación entregada: `.env`, TLS opcional, rechazo de
exposición sin cifrar, `npm run doctor` y guía `docs/08-release/instalacion-equipo-pruebas.md`. Escenario B decidido (19/12/2026): el Director entra **desde otro equipo** de la red;
v0.3.0 añade `npm run tls:create`, `MSL_ALLOWED_CLIENTS` y comprobaciones del certificado en `doctor`. Pendiente: instalarlo en el
equipo (el agente no tiene acceso a él), abrir el firewall solo al equipo del Director y comprobar CA-15. El equipo debe ser dedicado a pruebas, no la PC del cliente ni el servidor de ACERP.

**D-02 — ACERP TEST.** Entregar la URL de TEST y autorizar agregar su host a la red del entorno de Claude para VAL-ACERP.

**D-03 — Repositorio independiente. Resuelta (19/12/2026).** El Director creó [gmera-autoc/ACERP-it-multi-session-lab](https://github.com/gmera-autoc/ACERP-it-multi-session-lab) (público); rama `main`.
Al ser **público**, cualquier persona puede leerlo: no subir nunca tokens, credenciales, URL internas, datos de ACERP ni
capturas de aplicaciones reales. Hoy solo contiene código, documentación y evidencias del destino sintético.

**D-04 — Cámara y geolocalización simuladas.** Evaluadas, no implementadas; confirmar si se incluyen en la siguiente fase.
