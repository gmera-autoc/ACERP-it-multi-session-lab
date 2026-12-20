# Manual técnico e instrucciones de ejecución

## Requisitos
Node.js ≥ 20 y Chromium compatible con Playwright 1.63. En Claude Code Cloud ambos están disponibles
(`/opt/pw-browsers`); no ejecute `playwright install`.

## Instalación y compilación
```bash
npm ci
```
```bash
npm run build
```

## Ejecución en Claude Code Cloud (o cualquier equipo autorizado)
1. Destino de pruebas. Para la demostración local:
```bash
npm run target
```
2. Laboratorio (en otra terminal):
```bash
MSL_ACCESS_TOKEN='<token elegido>' MSL_ALLOWED_HOSTS='127.0.0.1:4600' npm start
```
3. Abra `http://127.0.0.1:4700` en un navegador que alcance ese puerto.

En Claude Code Cloud el paso 3 solo es posible desde el propio contenedor (prueba E2E): no hay forma autorizada de que el
navegador del Director alcance el puerto. Uso interactivo: equipo de pruebas propio (D-01), ver
[instalación en el equipo de pruebas](instalacion-equipo-pruebas.md). En Windows use `.env` en lugar de variables en la línea de comandos.

## Variables de entorno
| Variable | Por defecto | Uso |
|---|---|---|
| `MSL_HOST` | `127.0.0.1` | Interfaz de escucha. Fuera de 127.0.0.1 exige TLS (ver escenario B en la guía de instalación) |
| `MSL_PORT` | `4700` | Puerto |
| `MSL_ACCESS_TOKEN` | generado | Si se genera, se escribe en `data/access-token.txt` (600) |
| `MSL_ALLOWED_HOSTS` | `127.0.0.1:4600,localhost:4600` | Lista blanca: `host`, `host:puerto`, `*.dominio`, `https://host` |
| `MSL_SUBRESOURCES` | `allowlist` | `public` permite subrecursos (CDN, fuentes) de hosts públicos no privados |
| `MSL_CONTEXTS_PER_BROWSER` | `5` | Topología (ADR-004) |
| `MSL_CONNECT_CONCURRENCY` | `3` | Conexiones simultáneas al conectar todas |
| `MSL_DATA_DIR` | `./data` | Configuración, evidencias, eventos, descargas |
| `MSL_FIXTURES_DIR` | `./fixtures/uploads` | Archivos de prueba autorizados |
| `MSL_TEST_HOOKS` | desactivado | `1` solo para pruebas automatizadas |
| `MSL_TLS_CERT` / `MSL_TLS_KEY` | — | Certificado y clave PEM (rutas relativas al proyecto): sirve HTTPS/WSS y marca la cookie como `Secure`. Generar con `npm run tls:create -- --ip <IP>` |
| `MSL_ALLOWED_CLIENTS` | vacío | IP de los equipos que pueden abrir la consola (además del propio equipo); los demás reciben 403 |
| `MSL_ALLOW_INSECURE_NETWORK` | desactivado | `1` permite escuchar fuera de 127.0.0.1 sin TLS (solo red de pruebas aislada) |

Todas pueden ir en un archivo `.env` en la raíz (plantilla: `.env.example`).

## Probar contra ACERP TEST
1. Obtener la URL de TEST (nunca producción). 2. Comprobar que su host es público y agregarlo a la red permitida del
entorno de Claude (configuración del entorno → Network access). 3. `MSL_ALLOWED_HOSTS='https://<host-test>'` y, si
carga recursos de CDN, `MSL_SUBRESOURCES=public`. 4. Repetir CA-01…CA-13 (VAL-ACERP).

## Estructura
`server/src` (servidor), `shared` (contratos), `web/src` (consola), `target-app` (destino sintético),
`tests` (unit, integration, e2e), `scripts` (PoC y bench), `fixtures/uploads`, `docs`.

## Limitaciones conocidas
- CA-15: sin acceso del Director en Claude Code Cloud; en el equipo de pruebas, pendiente de instalación.
- En Windows, RAM y CPU del laboratorio se muestran como "no disponible" (se leen de `/proc`).
- No validado aún contra ACERP TEST ni aplicaciones externas (red del entorno con lista blanca).
- Emulación en Chromium: no es Android/iOS/Safari real; sin cámara, sensores ni comportamiento nativo. Cámara y
  geolocalización simuladas: no implementadas (fotos solo por archivos de prueba).
- Modelo de una pestaña por sesión: las ventanas emergentes se abren en la misma pestaña.
- Persistencia temporal: el contenedor y `data/` se pierden al terminar la sesión.
- Fotogramas en base64 JSON (≈ +33 % de tráfico); los diálogos `prompt` usan el diálogo del navegador del operador.
- Una pérdida de proceso de navegador afecta hasta 5 sesiones; sus autenticaciones deben repetirse.
- TLS con certificado autofirmado (o el de TI interna); sin multiusuario con roles en la consola.
