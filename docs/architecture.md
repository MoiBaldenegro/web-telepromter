# Arquitectura del teleprompter web

El alcance del MVP se define en [Visión del producto](vision.md). La aplicación se ejecutará en una página estática en español, con Chrome y Edge de escritorio en Windows como navegadores de referencia. El guion y la última toma estarán en memoria durante la sesión. Solo las preferencias de lectura se guardarán en el navegador. La descarga escribe una copia local de la toma y el video contiene únicamente la cámara y el micrófono.

## Stack y estructura propuesta

HTML semántico, CSS y JavaScript en módulos ES. Vite servirá el sitio en desarrollo y generará `dist/` para alojamiento estático por HTTPS. Node.js y npm se usarán para desarrollo y pruebas, con la versión mínima de Node documentada al crear el esqueleto y las dependencias fijadas en `package-lock.json`. `node:test` cubrirá lógica pura y adaptadores con APIs simuladas. `markdown-it`, incluido en el bundle, se usará como analizador de Markdown. [Opciones del analizador](https://markdown-it.github.io/markdown-it/interfaces/MarkdownItOptions.html)

| Ruta propuesta | Responsabilidad |
| --- | --- |
| `index.html`, `src/main.js`, `src/styles.css` | Pantalla única con editor, lector y controles. Coordina eventos, disponibilidad de acciones y mensajes de estado en español. |
| `src/script.js` | Importa y decodifica archivos, conserva el guion editable y convierte su texto en nodos de lectura seguros. |
| `src/preferences.js` | Valida, aplica y guarda ajustes. Gestiona la pantalla completa observando el estado real del documento. |
| `src/reader.js` | Mantiene posición, reloj de animación y estado de lectura. Gestiona teclado y desplazamiento. |
| `src/capture.js` | Gestiona adquisición de pistas, `MediaRecorder`, duración, finalización, errores y liberación. Produce el resultado de la toma. |
| `src/download.js` | Genera el enlace de descarga y administra su URL de objeto y nombre de archivo. |
| `test/`, `test/fixtures/` | Pruebas automáticas y archivos de ejemplo reproducibles. |
| `README.md`, `docs/` | Comandos del proyecto, decisiones y matriz de aceptación en Windows. |

Tras completar [B01](backlog.md#b01--esqueleto-estático-y-pruebas), ejecutar `npm ci`, `npm test` y `npm run build`. Para pruebas de navegador, usar `npm run dev` y abrir la URL `localhost` que imprima. Para validar la distribución, usar `npm run preview` después de compilar. Cerrar el servidor al terminar. La versión publicada servirá `dist/` por HTTPS desde una página de nivel superior.

## Flujo de datos

1. La UI recibe texto pegado o editado, o un `File` de un selector. La importación comprueba `.md` o `.txt` sin distinguir mayúsculas y decodifica los bytes con `TextDecoder('utf-8', { fatal: true })`. Un error de extensión, lectura o codificación conserva el texto, formato y posición previos. Si se eligen archivos sucesivos, solo la selección vigente puede actualizar el guion o el mensaje de error.
2. Una importación correcta sustituye el texto y establece el modo según la extensión. La edición opera sobre el mismo texto. El modo inicial para pegar admite Markdown y el editor permite elegir texto plano. Los cambios de contenido reinician la lectura al inicio. El editor y la importación quedan temporalmente deshabilitados durante la solicitud de permisos y la toma para conservar el guion en uso.
3. El visor recibe un fragmento DOM. TXT conserva espacios, líneas y párrafos mediante texto y CSS. Markdown conserva encabezados, párrafos, listas, énfasis y saltos de línea mediante el analizador y un constructor de nodos. Los ajustes se aplican al visor y se guardan en una única clave de `localStorage`, con valores por defecto y validación por campo. Si guardar o leer falla, la sesión sigue funcionando y la UI informa que los cambios se aplican a esta sesión. Se conserva la preferencia de pantalla completa, pero la entrada efectiva requiere una acción del usuario tras recargar. `fullscreenchange` sincroniza el control con el estado real, incluida la salida con Escape.
4. La lectura usa el contenedor del visor como fuente de posición. La grabación parte de una acción expresa con guion disponible. Cuando `MediaRecorder` confirma el inicio, la UI inicia o mantiene el avance desde la posición actual y muestra la duración de la toma.
5. Al detener, se pausa la lectura y se espera `dataavailable` final seguido de `stop`. Se retienen los fragmentos con datos hasta construir un `Blob`, se liberan las pistas y se expone la descarga. Una toma exitosa sustituye la anterior. Un fallo conserva la última descarga válida. La UI conserva el texto y los ajustes para repetir desde la posición elegida.

### Markdown en el visor

- Configurar el analizador con `html: false`, `linkify: false` y `typographer: false`. Consumir tokens con `parse`. Construir exclusivamente los elementos necesarios para el subconjunto de lectura (`p`, `h1`–`h6`, `ul`, `ol`, `li`, `em`, `strong`, `br`) y nodos de texto. Los saltos blandos y duros producen `br`. En listas numeradas puede copiarse el inicio validado como entero.
- Insertar el contenido por nodos de texto o `textContent`. Los enlaces y las imágenes se reducen a etiqueta y texto alternativo, respectivamente, sin copiar destinos ni atributos del guion. El HTML escrito en el guion queda como texto literal. Los tokens fuera del subconjunto se muestran como texto inerte cuando tienen contenido textual. El visor nunca inserta HTML de entrada ni usa el renderer HTML del analizador. Probar también referencias, atributos de eventos y URL con esquema `javascript:`. [Reglas y tokens de markdown-it](https://markdown-it.github.io/markdown-it/documents/Architecture.html)

## Estados de lectura

| Estado | Entrada y transiciones |
| --- | --- |
| Vacío | Sin texto útil. Iniciar lectura y grabación quedan deshabilitados. Importar o editar con texto lleva a Preparado. |
| Preparado | Guion disponible al inicio. Iniciar lleva a Avanzando. Desplazarse manualmente cambia la posición y deja la lectura pausada si se aparta del inicio. |
| Avanzando | Un solo `requestAnimationFrame` integra velocidad en píxeles por segundo y tiempo transcurrido, conserva fracciones y limita saltos tras ocultar la pestaña. Lee el cambio de velocidad en el siguiente cuadro. El desplazamiento manual reposiciona el avance. Pausar cancela el cuadro y conserva posición. Al alcanzar el fondo pasa a Finalizado. |
| Pausado | Reanudar continúa desde la posición visible. Volver al inicio lleva a Preparado y cancela cualquier avance. |
| Finalizado | Se cancela la animación. Volver al inicio lleva a Preparado. Desplazarse hacia arriba vuelve a Pausado. Para un guion que cabe completo, iniciar lleva a Finalizado. |

El control visible y la barra espaciadora usan la misma acción de reproducción. La tecla solo se intercepta cuando la acción procede, fuera de campos editables y controles interactivos, y se ignoran repeticiones de tecla. El espejo afecta al contenido del visor. El desplazamiento sigue disponible en pantalla completa.

## Estados de captura

| Estado | Entrada y transiciones |
| --- | --- |
| Inactiva | Guion disponible y acción de grabar habilitada. Solo esa acción solicita cámara y micrófono. |
| Solicitando | Comprende la espera de permiso y la inicialización hasta `start`. Evita solicitudes simultáneas y conserva los controles de lectura. Si se ignora el aviso de permisos, muestra que la solicitud sigue pendiente. |
| Grabando | En `start` se activa el lector desde su posición y comienza el reloj de grabación basado en tiempo monotónico. Pausar, reiniciar o terminar el texto deja la grabación activa. Detener lleva a Finalizando. |
| Finalizando | La detención explícita pausa el lector y bloquea otra toma mientras se recoge el último fragmento. En `stop` se valida el resultado y se liberan los dispositivos. Los eventos tardíos solo pueden afectar a la toma que los originó. |
| Lista | El archivo tiene datos y está disponible para descargar. Permite grabar de nuevo con el guion y ajustes vigentes. |
| Error | Mensaje recuperable con reintento. Un fallo antes de `start` deja la lectura como estaba. Un fallo durante la toma permite seguir leyendo y descarta la toma fallida. |

Solicitar `getUserMedia({ video: true, audio: true })` y comprobar que existen pistas de ambos tipos en estado `live`. Comprobar origen seguro y disponibilidad de `mediaDevices` y `MediaRecorder` antes de adquirir dispositivos. Los mensajes guían según la causa observable. `NotAllowedError` indica revisar permisos del sitio y de Windows. `NotFoundError` o pista ausente indica conectar o habilitar ambos dispositivos. `NotReadableError` o `AbortError` indica comprobar si hay otra aplicación usando el dispositivo y reintentar. Un formato rechazado, una toma vacía, un error del grabador o una pista que termina durante la toma muestran que falló la captura. La lectura y las preferencias siguen operativas. [Especificación de acceso a dispositivos](https://www.w3.org/TR/mediacapture-streams/#dom-mediadevices-getusermedia)

Centralizar una limpieza idempotente por intento. Incluir parada de todas las pistas mediante `track.stop()`, retiro de listeners, cancelación del reloj y descarte de fragmentos temporales. En una parada normal, conservar el ciclo de eventos hasta el `stop` final, con un timeout de finalización que libere pistas y produzca un error recuperable si el grabador no responde. En fallo de inicio, error de grabación o desconexión, liberar las pistas sin esperar a crear un archivo. En `pagehide`, invalidar el intento, pausar el lector y liberar pistas y URL de objeto. Si se vuelve desde la caché de navegación, restaurar la UI en Inactiva o Lista según el último `Blob` válido y recrear su URL si corresponde. Si una petición pendiente resuelve después de invalidarse, detener inmediatamente todas las pistas que entregue. [Especificación de grabación y secuencia de eventos](https://www.w3.org/TR/mediastream-recording/)

### Formato y descarga

Consultar `MediaRecorder.isTypeSupported()` cuando esté disponible. Probar en orden WebM con VP8 y Opus (`video/webm;codecs=vp8,opus`), el contenedor WebM genérico (`video/webm`) y MP4 (`video/mp4`), seguido de la configuración predeterminada sin `mimeType`. Si el constructor o `start()` rechazan un candidato por incompatibilidad, probar el siguiente. Una respuesta positiva indica capacidad declarada y la toma aún puede fallar por recursos o condiciones de ejecución. [Detección de formatos de MediaRecorder](https://www.w3.org/TR/mediastream-recording/#dom-mediarecorder-istypesupported)

Usar el MIME efectivo de los fragmentos con datos, con `recorder.mimeType` como respaldo. Asociar el tipo base `video/webm` a `.webm` y `video/mp4` a `.mp4`. Si la configuración predeterminada entrega otro tipo, conservarlo y usar su extensión cuando se reconozca el contenedor. Para tipo vacío o contenedor desconocido ofrecer la descarga sin inferir una extensión. Un archivo vacío es error. Crear una URL con `URL.createObjectURL(blob)` para un enlace de descarga con nombre fechado y revocarla al reemplazar la toma o salir de la página. Conservar la URL entre descargas de la misma toma. La prueba de cinco minutos mide el tiempo de captura y comprueba la reproducción completa con imagen y sonido. La memoria de grabación dura lo que dure la página.

## Estado de implementación (cerrado en el issue #19)

La estructura descrita arriba está implementada y coincide con los módulos reales en `src/`. Las dependencias fijadas son Vite 8.4.0 (dev), `playwright-core` 1.65.1 (dev, para el e2e) y markdown-it 15.0.3, con `node:test` para las pruebas y Node.js ≥ 22.12.0. Comandos vigentes desde la raíz del proyecto:

```sh
npm ci             # instalar versiones fijadas
npm test           # 93 pruebas con node:test
npm run build      # genera dist/ con Vite
npm run preview    # sirve dist/ en localhost
npm run dev        # servidor de desarrollo
npm run verify:e2e # V1–V4 con medios simulados en Chrome y Edge sobre dist/
```

`npm test` (93/93), `npm run build` y `npm run verify:e2e` se verificaron correctamente el 2026-12-01, de nuevo en la revisión del issue #19. La CI (`.github/workflows/ci.yml`) ejecuta esos comandos en `windows-latest` con Node 22.x en cada push y pull request. El producto cumple el checklist production-ready del issue #19: alcance del MVP completo (B01–B09), pruebas en verde, `README.md` con instalación/ejecución/pruebas y sin bugs conocidos ni issues `p0`; por eso se marca `productionReady=true` y no hay issues nuevos. Como comprobación final opcional queda la validación manual con cámara y micrófono reales (V3 de cinco minutos y V4), documentada en [verification.md](verification.md); no es un pendiente de construcción.


### Publicación en GitHub Pages (B09, implementado)

El issue #18 implementó la publicación para que una persona pueda revisar el producto en línea antes de la validación manual. `.github/workflows/deploy.yml` se ejecuta en cada push a `main` y con `workflow_dispatch`: instala con `npm ci`, corre `npm test` y `npm run build`, y publica `dist/` con `actions/configure-pages`, `actions/upload-pages-artifact` y `actions/deploy-pages` usando los permisos `pages: write` e `id-token: write`. La aplicación se sirve como página de proyecto en `https://moibaldenegro.github.io/web-telepromter/`; `vite.config.js` fija `base: './'` al compilar para que `assets/` cargue desde el subdirectorio, mientras que el servidor de desarrollo y `npm run preview` siguen en la raíz (`/`). La prueba `test/deploy.test.js` valida el workflow, el `base` y la documentación del README. Activar Pages (`Settings → Pages → Source: GitHub Actions`) sigue siendo un paso único de una persona con permisos de administración. La grabación exige origen seguro: la URL de Pages es HTTPS y `localhost` también es seguro; ambas permiten `getUserMedia` y `MediaRecorder`.

### Sistema de diseño MXVI (issue #20)

La interfaz web usa las tarjetas planas, los botones, los campos y selectores, los chips y los mensajes de estado del catálogo. `src/styles.css` importa estos componentes y sus tokens de superficie, texto, bordes, acento, espaciado y tipografía. También organiza el editor y el visor en una columna en ventanas estrechas y en dos a partir de 900 px. El visor conserva su opción de fondo claro. [Catálogo de MXVI](https://moibaldenegro.github.io/mxvi-design-system/catalog/)

Vite empaqueta el CSS y las fuentes locales de `src/vendor/mxvi/` y publica sus licencias desde `public/mxvi-licenses/`. Para recuperar los archivos de la revisión fijada, ejecuta `node scripts/sync-mxvi.mjs` con Git y acceso a la red. Los archivos versionados bastan para compilar y usar la interfaz.
