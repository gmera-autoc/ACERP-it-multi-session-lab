# Riesgos

| ID | Riesgo | Prob. | Impacto | Mitigación / estado |
|---|---|---|---|---|
| R-01 | Claude Cloud no permite que el Director use la consola | Ocurrido | Alto | Bloqueo declarado (CA-15); decisión pendiente D-01 |
| R-02 | ACERP TEST no alcanzable desde el entorno | Alta | Alto | Destino sintético; decisión D-02 |
| R-03 | ACERP real consume más que el destino sintético | Media | Medio | Repetir bench con ACERP TEST; topología configurable |
| R-04 | Pérdida de datos al cerrar la sesión de Claude | Alta | Medio | Exportar; Git para código y documentación |
| R-05 | Confundir emulación con dispositivos reales | Media | Medio | Rótulos "emulado"; documentación §15 |
| R-06 | Recarga masiva satura la aplicación de destino | Baja | Medio | Confirmación + concurrencia configurable |
| R-07 | Credenciales visibles en capturas | Baja | Alto | Capturas fuera de Git; operador decide; no capturar pantallas con claves visibles |
