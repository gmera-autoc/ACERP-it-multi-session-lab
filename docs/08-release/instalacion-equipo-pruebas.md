# Instalación en el equipo de pruebas propio (decisión D-01)

Decisión del Director (19/12/2026): ejecutar la consola en un **equipo de pruebas propio**. Debe ser un equipo dedicado a
pruebas: no la PC de trabajo del cliente ni el servidor de ACERP. Esta guía no requiere servicios pagos ni Cloudflare.

## 1. Requisitos del equipo

| Recurso | Mínimo | Recomendado para 15 sesiones |
|---|---|---|
| Sistema | Windows 10/11, Ubuntu 22.04+ o macOS | Windows 11 o Ubuntu 24.04 |
| CPU | 4 núcleos | 4+ núcleos |
| Memoria libre | 4 GB (hasta ~5 sesiones) | 8 GB (medido: 2,9 GB con 15 sesiones y destino sintético; ACERP real consumirá más) |
| Disco | 2 GB | 5 GB (navegador + evidencias) |
| Software | Node.js 22 LTS, Git | — |
| Red | Acceso a ACERP TEST desde ese equipo | — |

## 2. Instalación (una sola vez)

Windows (PowerShell) o Linux/macOS (terminal), en una carpeta del equipo de pruebas:

```bash
git clone https://github.com/gmera-autoc/ACERP-it-multi-session-lab.git
```
```bash
cd ACERP-it-multi-session-lab
```
```bash
npm ci
```
```bash
npm run setup:browser
```
```bash
npm run build
```

`setup:browser` descarga el Chromium compatible con Playwright 1.63 desde los servidores de Playwright. En Linux, si
faltan bibliotecas del sistema: `npx playwright install-deps chromium` (requiere permisos de administrador).

## 3. Configuración

Copie `.env.example` como `.env` (este archivo no se sube a Git) y complete:
- `MSL_ACCESS_TOKEN`: una frase larga y única (mínimo 16 caracteres). No la comparta por canales abiertos.
- `MSL_ALLOWED_HOSTS`: el host de **ACERP TEST**, por ejemplo `https://acerp-test.su-dominio.com`. Nunca producción.
- `MSL_SUBRESOURCES=public` solo si ACERP TEST carga fuentes o librerías de CDN públicos.

### Escenario A (recomendado): el Director usa la consola en el mismo equipo
Deje `MSL_HOST=127.0.0.1`. No necesita certificados: el tráfico no sale del equipo.

### Escenario B: el Director entra desde otro equipo de la red
1. `MSL_HOST=<IP del equipo de pruebas>`.
2. Certificado TLS: `MSL_TLS_CERT` y `MSL_TLS_KEY` (archivos PEM). Lo ideal es uno emitido por el área de TI interna.
   Alternativa autofirmada con OpenSSL (incluido en Git para Windows):
   `openssl req -x509 -newkey rsa:2048 -nodes -keyout lab.key -out lab.crt -days 365 -subj "/CN=<IP>" -addext "subjectAltName=IP:<IP>"`
   El navegador mostrará una advertencia hasta que se confíe en ese certificado.
3. Firewall: permitir el puerto 4700 solo desde la IP del equipo del Director.
4. El laboratorio **se niega a escuchar en la red sin TLS**. `MSL_ALLOW_INSECURE_NETWORK=1` lo permite solo en una red de
   pruebas aislada; el token y la cookie viajarían sin cifrar.

## 4. Diagnóstico

```bash
npm run doctor
```
Comprueba Node, Chromium, compilación, configuración y exposición, puerto, que ACERP TEST responda desde el equipo y la
memoria disponible. Debe terminar en `LISTO`. No muestra el token.

## 5. Uso

```bash
npm start
```
Abra la dirección que muestra la consola (`http://127.0.0.1:4700` en el escenario A) e ingrese el token.
Para ensayar sin ACERP, en otra terminal: `npm run target` y autorice `127.0.0.1:4600`.

Escale de forma progresiva (2 → 4 → 8 → 12 → 15) observando RAM y CPU en la barra inferior. En Windows la RAM y CPU del
laboratorio aparecen como "no disponible" (se miden leyendo `/proc`, que solo existe en Linux); la memoria del equipo sí se muestra.

## 6. Validación con ACERP TEST (VAL-ACERP)

Con el laboratorio en marcha contra ACERP TEST, repetir CA-01 a CA-13 con usuarios de prueba reales de TEST y registrar
evidencias con un identificador (`VAL-ACERP-001`). Opcional: `npm run bench -- bench-acerp.json` solo contra el destino sintético;
el bench hace login automático en `target-app` y no está preparado para ACERP.

## 7. Actualizar y cerrar

Actualizar: `git pull`, `npm ci`, `npm run build`. Cerrar: Ctrl+C (desconecta todas las sesiones y borra sus cookies).
`data/` conserva configuración, evidencias y eventos en el equipo: exporte y depure según la política de datos de pruebas.
No suba `data/` ni `.env` al repositorio (es público).
