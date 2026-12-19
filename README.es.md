# dsh-cron-panel

[中文](README.md) · [English](README.en.md)

Un panel de tareas programadas para la GUI web de DSH: se sitúa entre el selector de workspace y los ajustes en la barra lateral, gestionando tareas de DSH y tareas del sistema (crontab) en secciones separadas, con creación por lenguaje natural, edición a pantalla completa y registros de ejecución.

## Características

- **Panel lateral**: debajo del selector de workspace y encima de los ajustes; ➕ en la cabecera para crear, ▾ para contraer (se pliega a una barra de título fina; el estado se guarda)
- **Barra lateral más limpia (v0.1.21)**: sin tareas solo se muestra «No hay tareas cron personalizadas»; las secciones aparecen únicamente si tienen elementos, sin avisos ni estados vacíos duplicados
- **Secciones separadas e indicadores de estado**: las tareas de DSH y del sistema se muestran por separado, con puntos indicadores de estado (🟢 éxito / 🔴 error / ⚪ no ejecutado aún)
- **Registros de ejecución y limpieza en un clic**: las tareas registran automáticamente con actualización en vivo y botón para limpiar registros y evitar acumulación
- **Control desde la IA (v0.1.16+)**: herramientas visibles para el modelo `cron_panel_list / cron_panel_create / cron_panel_update / cron_panel_delete / cron_panel_logs`. Dile a la IA «ejecuta xx todos los días a las 9» o pregunta «¿qué tareas programadas tengo?» — lee y escribe el crontab del host y mantiene sincronizado el panel lateral. Pregunta «¿por qué falló mi tarea de las 9?» y la IA lee el registro reciente con `cron_panel_logs` (lastStatus + últimas líneas); cada tarea incluye además `nextRuns` (próximas 3 ejecuciones). El `schedule_*` integrado solo sirve para recordatorios dentro de la sesión, no para tareas cron del sistema.
- **Creación por lenguaje natural**: escribe «ejecutar copia cada día a las 9am», «limpiar temporales cada 30 minutos», «cada lunes a las 20h» y se parsea automáticamente a una expresión cron; también se admiten expresiones manuales
  - **Análisis local instantáneo**: las frases habituales en chino/inglés se resuelven sin latencia y el «qué hacer» extraído se rellena automáticamente en el Agent Prompt
  - **Refinado con LLM** (nuevo en v0.1.12): los idiomas y frases que los patrones locales no cubren (japonés, coreano, oraciones complejas) se analizan con tu modelo por defecto; si no hay modelo configurado o la llamada falla, se vuelve silenciosamente al resultado local
- **Detalles a pantalla completa**: haz clic en una tarea para abrir una superposición sobre la conversación, cierra con la ✕ arriba a la derecha; editar / guardar / eliminar / activar
  - Detalle (v0.1.23): el diálogo usa `border-box` dentro de la ventana (márgenes de 32px arriba/abajo); en ventanas bajas el contenido se desplaza y la barra fija Guardar / Cancelar permanece visible
- **Vista previa de la próxima ejecución**: al editar, se muestran automáticamente las próximas 5 ejecuciones a partir de la expresión cron (evita errores)
  - Corregido en v0.1.12: expresiones como `30 13 * * 3` (cada miércoles a las 13:30) se previsualizaban como «cada día» por un error en la comparación día-del-mes / día-de-semana; ya se ajusta a la especificación cron y el recorrido avanza día a día, por lo que las expresiones poco frecuentes (p. ej. `0 0 29 2 *`) ya no bloquean
- **Automatización con Prompt del Agente**: Además de los comandos Shell estándar, active el modo "🤖 Automatización con Prompt del Agente" para ejecutar prompts de IA programados en segundo plano (p. ej. inspección de código o informe diario) y enviar el resultado a WeCom o Telegram
- **Notificar al finalizar (v0.1.21: prioriza los conectores nativos de DSH)**: al abrir una tarea se consulta el estado de DSH Plugins → Conectores. Los conectores **Feishu / WeCom / DingTalk** conectados aparecen en el grupo «Conectores DSH» y son el canal predeterminado para tareas nuevas; el resultado se envía con sus CLI oficiales `lark-cli / wecom-cli / dws` (el plugin solo lee la instantánea oficial de la cuenta, nunca lee ni guarda credenciales). Los conectores deshabilitados, desconectados o en comprobación muestran su estado y no se pueden elegir. Telegram / Discord / bot de IA de WeCom / Email siguen en «Plataformas de mensajería (dsh-message-gateway)»; las herramientas de IA `cron_panel_create / cron_panel_update` también aceptan `notify: { platform, target }` **Mejora v0.1.22**: si ni los conectores nativos ni message-gateway tienen un canal conectado, el diálogo de una tarea nueva oculta toda la sección de notificación; el desplegable de la pasarela solo muestra las plataformas conectadas y preselecciona una.
  - El runner de crontab entrega las notificaciones al plugin anfitrión mediante un puente local con token que solo escucha en `127.0.0.1`; este usa el conector nativo o el servicio anfitrión `messageGateway` (corrige el script antiguo con `:3080/gateway/push` fijo que recibía 401 con la autenticación de DSH). Los errores de envío se registran en `~/.local/share/dsh-cron-notify.log`; el código de salida de la tarea no cambia por un fallo de notificación.
  - Nota (v0.1.12): **las tareas con Prompt del Agente omiten este push automático**. La sesión del agente ya emite mensajes, por lo que reenviarlos duplicaría el ruido; pide al agente que llame a una herramienta de push dentro del prompt si quieres un recordatorio
  - Nota (v0.1.12): **las tareas con Prompt del Agente omiten este push automático**. La sesión del agente ya emite mensajes, por lo que reenviarlos duplicaría el ruido; pide al agente que llame a una herramienta de push dentro del prompt si quieres un recordatorio
- **La notificación de finalización incluye la salida reciente (nuevo en v0.1.23)**: al terminar una tarea Shell, el mensaje enviado añade hasta las últimas 3 líneas no vacías del registro (máx. 600 caracteres, 200 por línea, sin códigos ANSI) después de la descripción y el código de salida. Ve de un vistazo qué produjo una tarea correcta o lee el error final desde la notificación del móvil sin abrir el panel. Solo lee los últimos 4KB del registro y omite el extracto sin afectar el código de salida si no está disponible. Vuelve a guardar una tarea antigua una vez para activarlo y comprueba que tu canal de notificación sea adecuado para salidas sensibles.
- **Ejecutar ahora**: en los detalles de la tarea, pulse "Ejecutar ahora" para ejecutar el comando una vez inmediatamente (sin programación cron) y ver el código de salida y la salida — verifique una tarea justo tras crearla en lugar de esperar su horario
  - Nota (v0.1.12): actualmente solo comandos Shell. Las tareas con Prompt del Agente devuelven un aviso en lugar de lanzar la sesión (evita una espera larga sin feedback); la ejecución en streaming está prevista para una versión posterior
- **Reintento automático**: configure el número de reintentos y la espera entre intentos (el comando corre en un subshell; un código de salida fallido dispara el reintento)
- **Copia de seguridad antes de escribir**: cada reescritura de crontab se antecede de una copia del contenido actual en `~/.local/share/dsh-cron-backups/` (conserva las 20 más recientes), de modo que los errores siempre se pueden revertir

- **Multilingüe**: sigue el idioma de la interfaz web de DSH (chino / inglés); los navegadores en español reciben automáticamente el texto en español; por defecto chino simplificado
- **Compatibilidad multiplataforma y mejoras de temas**:
  - Compatibilidad total con Windows: evita el error `spawn /usr/bin/crontab ENOENT` con persistencia local alternativa.
  - Mayor contraste y adaptación de variables de color en temas claros y oscuros, evitando texto invisible.
- Tema claro / oscuro siguiendo la GUI web de DSH


## Estado colapsado del panel lateral (nuevo en v0.1.13)

Cuando el usuario colapsa la barra lateral de workbench, el panel completo se sustituye por un **botón de entrada 36×36 adaptable al tema** (en la parte inferior de la barra, justo encima de Settings). Al hacer clic se abre un **overlay a pantalla completa con la lista de tareas**:

- Cabecera con número total, botón '+ Nueva' y botón cerrar
- Tareas agrupadas en  y , cada fila con punto de estado (🟢 ok / 🔴 err / ⚪ none)
- Clic en cualquier fila abre el  para editar;  para cerrar
- Misma fuente de datos (parseo de  del backend) que en estado expandido
- Botón adaptable al tema (claro: fondo gris muy tenue; oscuro: blanco semitransparente)

## Capturas de pantalla

**Panel lateral** (secciones DSH / sistema + añadir + contraer):

![Panel de tareas programadas](docs/cron-panel.png?v=0.1.13)

**Detalles a pantalla completa** (formulario de edición + registro de ejecución, cerrar arriba a la derecha):

![Detalles de la tarea](docs/cron-detail.png?v=0.1.13)

## Instalación

```sh
dsh plugin --profile web add dsh-cron-panel
```

Reinicia `dsh web` y el panel «Tareas programadas» aparece debajo del selector de workspace en la barra lateral.

> Para desarrollo local, instala mediante un enlace: `dsh plugin --profile web add link:/path/to/dsh-cron-panel`. Tras editar el código, ejecuta `npm run build` y actualiza la página para ver los cambios.

## Desarrollo y pruebas

```sh
npm ci
npm run typecheck
npm test
```

Suite 100% offline y hermética: `npm test` empaqueta con esbuild, construye los bundles y ejecuta 362 aserciones en un HOME temporal (aislado vía `CRON_TEST_HOME`): unitarias (expresiones cron y próximos horarios, lenguaje natural zh/en, parseo de crontab y applyOperation, flujo nl-llm, rutas de error de cron-service), integración (rutas create/list/update/delete/parse-nl/logs/clear-log/run-now y los 4 tools de IA `cron_panel_*`, parámetros inválidos) y smoke (carga de bundles host/client, `apply` registra rutas / tools / guidance). Un runner falso sustituye al crontab real: no toca tus tareas. CI: `.github/workflows/test.yml`.


## Comentarios

¿Encontró un error o tiene una sugerencia? Abra un issue en [GitHub Issues](https://github.com/a792883583/dsh-cron-panel/issues) — sus comentarios nos ayudan a mejorar el plugin.

## Licencia

MIT
