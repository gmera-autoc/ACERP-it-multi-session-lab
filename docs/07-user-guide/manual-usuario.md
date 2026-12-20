# Manual de usuario

## Entrar
Abra la consola (por defecto `http://127.0.0.1:4700`) e ingrese el token de acceso del laboratorio.

## Barra superior
- **Proyecto, espacio y ambiente**: identificación de la prueba. Los ambientes productivos no se admiten.
- **URL general**: dirección autorizada que abrirán las sesiones al conectar o reiniciar. Pulse Intro para guardarla.
- **Conectar / Desconectar**: abre o cierra todas las sesiones configuradas. Desconectar elimina cookies y almacenamiento.
- **Refrescar todas**: recarga real de todas las páginas, con confirmación y un máximo de recargas simultáneas.
- **Refrescar selección**: recarga solo las sesiones marcadas con su casilla.
- **Capturar**: captura las seleccionadas o, si no hay selección, todas, con el identificador de prueba configurado.
- **Modalidad**: Individual, Cuatro, General, Pantalla completa, Personalizada (2, 6 u 8 pantallas).
- Iconos a la derecha: eventos y exportación, configuración, cerrar acceso.

## Modalidades
- **Individual**: una sesión principal; las demás como miniaturas a la derecha. Clic en una miniatura para hacerla principal. El panel se pliega con la flecha.
- **Cuatro**: cuatro pantallas 2×2. Arrastre una miniatura sobre una pantalla para reemplazarla, o arrastre una pantalla sobre otra para intercambiarlas. Clic en una miniatura reemplaza la pantalla enfocada.
- **General**: hasta 15 sesiones. En Configuración elija adaptable, 5×3 o 3×5. Cada mosaico tiene refresco y ampliación.
- **Pantalla completa**: solo una sesión, sin paneles. Escape o el botón de reducir vuelven a la modalidad anterior.
- Cambiar de modalidad nunca recarga ni cierra sesiones; los formularios en curso se conservan.

## Trabajar en una sesión
Haga clic dentro de la pantalla: el borde azul indica qué sesión recibe el teclado. Solo esa sesión recibe los eventos.
Funciona clic, doble clic, arrastre, rueda (vertical y horizontal), escritura y pegado (Ctrl+V pega el texto de su equipo).
Con el icono de mano, los clics se envían como toques (dispositivos táctiles emulados); con el puntero, como ratón.
Si la página pide un archivo, elija uno de los archivos de prueba autorizados. Los diálogos de la página aparecen sobre la sesión.

Barra de la sesión: atrás, adelante, refrescar (o detener mientras carga), URL, capturar, girar, toque/ratón,
pantalla completa y menú (reconectar transmisión, recuperar, reiniciar, desconectar, refresco automático, zoom).

## Estados
Desconectada · Conectando · Conectada · Cargando · Activa (interacción en el último minuto) · Inactiva (más de 5 min sin
interacción) · Error (con el motivo real) · Reconectando · Finalizada.

## Recuperación
- **Reconectar transmisión**: si la imagen se congela; no toca la página.
- **Recuperar**: abre una página nueva en el mismo contexto si sigue vivo (la sesión iniciada por cookies se conserva);
  si el navegador se perdió, crea un contexto nuevo y deberá iniciar sesión otra vez. El aviso lo indica.
- **Reiniciar**: contexto nuevo, siempre cierra la autenticación (pide confirmación).

## Refresco automático
Menú ⋮ → Refresco automático: desactivado (por defecto), 5, 15, 30, 60, 120 o 300 s. Es una recarga real de la página.
La transmisión de imagen es continua y no recarga nada.

## Evidencias y exportación
Panel de eventos: Reporte QA (HTML), evidencias en JSON/CSV, eventos en JSON/CSV. Las URL se guardan sin valores de
parámetros. Exporte antes de cerrar la sesión de Claude: el entorno no conserva archivos.

## Configuración
Proyecto, espacio, URL, ambiente, cantidad de sesiones (1–15), dispositivo predeterminado, refrescos simultáneos,
identificador de prueba, distribuciones; por sesión: nombre, perfil funcional, dispositivo (o resolución
personalizada con ancho, alto, densidad, móvil, táctil y agente de usuario) y URL propia.
