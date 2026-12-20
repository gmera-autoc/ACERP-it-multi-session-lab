# Decisiones pendientes del Director

**D-01 — Dónde ejecutar la consola para uso interactivo (CA-15).** En Claude Code Cloud no hay mecanismo autorizado de
exposición. Opciones, todas requieren su autorización explícita (infraestructura o posible costo):
1. Un equipo o servidor de pruebas autorizado (no la PC del cliente ni el servidor de ACERP) con Node 20+ y Chromium.
2. Una máquina virtual en la nube contratada para este fin (introduce costo).
3. Mantenerlo como herramienta de QA automatizada en Claude Cloud (scripts y pruebas), sin uso interactivo.

**D-02 — ACERP TEST.** Entregar la URL de TEST y autorizar agregar su host a la red del entorno de Claude para VAL-ACERP.

**D-03 — Repositorio independiente. Resuelta (19/12/2026).** El Director creó [gmera-autoc/ACERP-it-multi-session-lab](https://github.com/gmera-autoc/ACERP-it-multi-session-lab) (público); rama `main`.
Al ser **público**, cualquier persona puede leerlo: no subir nunca tokens, credenciales, URL internas, datos de ACERP ni
capturas de aplicaciones reales. Hoy solo contiene código, documentación y evidencias del destino sintético.

**D-04 — Cámara y geolocalización simuladas.** Evaluadas, no implementadas; confirmar si se incluyen en la siguiente fase.
