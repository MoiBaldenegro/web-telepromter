# Verificación del MVP en Windows

Issue #10 · B08 de [backlog.md](backlog.md). Validación de la distribución estática compilada en Chrome y Edge de escritorio en Windows.

## Estado

- **Revisión #24 (2026-12-01):** `npm test` (96/96), `npm run build` y `npm run verify:e2e` pasaron. El e2e verificó V1–V4 con medios simulados, MXVI, B10 y B11 en Chrome 158.0.8127.37 y Edge 158.0.4370.45. Una prueba adicional de cambio de tamaño reprodujo B12 en ambos navegadores. [Reproducción y criterios de aceptación](backlog.md#trabajo-pendiente-issue-24)
- **Automatizado (medios simulados):** V1, V2a, V2b, V3 y V4 pasan en Chrome y Edge sobre la distribución de `npm run preview`; la repetición está versionada en `npm run verify:e2e`. V3 y V4 usan los medios de prueba de Chromium, no cámara ni micrófono reales.
- **Pendiente de una persona:** la toma real de cinco minutos con cámara y micrófono físicos, hablar y aparecer en cámara, y el bloqueo de permisos desde la interfaz del sitio (V3 y V4). Es el único paso que no puede hacer un agente sin una persona y dispositivos reales.
- **MVP:** todavía **no** se da por validado; falta completar la sección «Validación manual pendiente» y volver a registrar aquí el resultado.
- **Repetición del agente (2026-11-30):** sobre un `npm ci` limpio, `npm test` (85/85) y `npm run build` volvieron a pasar, y V1–V4 con medios simulados se repitieron en Chrome 158.0.8127.37 y Edge 158.0.4370.45 con resultado correcto. La persona mantenedora confirmó que hará la validación con dispositivos reales después; por eso el MVP sigue sin marcarse como validado.

## Entorno

| Elemento | Valor |
| --- | --- |
| Sistema | Windows 10 Pro 10.0.19045, x64 |
| Fecha | 2026-11-30 |
| Node.js | v26.13.0 |
| npm | 11.20.0 |
| Vite | 8.4.0 |
| Chrome | 158.0.8127.37 |
| Edge | 158.0.4370.45 |
| Origen | `http://localhost` (Vite preview de `dist/`) |

## Instalación, pruebas y compilación

Ejecutados desde un clon limpio, en este orden:

| Comando | Resultado |
| --- | --- |
| `npm ci` | Correcto. 23 paquetes, 0 vulnerabilidades. |
| `npm test` | Correcto. 85 pruebas, 85 aprobadas, 0 fallidas (≈373 ms). |
| `npm run build` | Correcto. Vite 8.4.0, 31 módulos, ≈90 ms. |
| `npm run preview` | Sirve `dist/` en `localhost` (puerto 4173 por omisión). |
| `npm run verify:e2e` | Compila, sirve `dist/` y ejecuta V1–V4 con medios simulados en Chrome y Edge; termina con código distinto de cero si algo falla. |

Artefactos de la compilación:

| Archivo | Tamaño | SHA-256 (16) |
| --- | --- | --- |
| `dist/index.html` | 4.463 B | `5fc61012e7540152` |
| `dist/assets/index-D4OR76N_.css` | 3.637 B | `53799b393729bca0` |
| `dist/assets/index-DpNtjCIl.js` | 124.717 B | `d48763d5bd002425` |

## Resultados por navegador

Los casos V1–V4 siguen el procedimiento de [backlog.md](backlog.md#procedimiento-reproducible-en-windows). V3 y V4 se ejecutaron con medios simulados de Chromium (`--use-fake-device-for-media-stream` y `--use-fake-ui-for-media-stream`) mediante Playwright sobre la salida de `vite preview`.

| Verificación | Chrome 158.0.8127.37 | Edge 158.0.4370.45 |
| --- | --- | --- |
| V1 · Importación y contenido seguro | Pasa | Pasa |
| V2a · Preferencias y pantalla completa | Pasa | Pasa |
| V2b · Control de lectura | Pasa | Pasa |
| V3 · Toma, descarga y repetición (simulada) | Pasa | Pasa |
| V4 · Permisos, dispositivo ausente y recuperación (simulada) | Pasa | Pasa |

### Detalle de V1

- TXT UTF-8 con Unicode (`México 🎥`) y saltos exactos; pegar y editar se refleja en el visor.
- MD con encabezado, listas ordenada y sin ordenar, `**negrita**`, `*énfasis*` y salto blando.
- El HTML activo (`<script>`, `<img onerror>`, `[activo](javascript:…)`) se muestra como texto inerte: sin diálogos, sin peticiones a `example.invalid` y sin nodos activos.
- `.csv` y `.txt` con UTF-8 inválido se rechazan con mensaje en español y conservan el guion y el visor.

### Detalle de V2a

- Velocidad, tamaño, interlineado, ancho, fondo claro/oscuro y espejo aplican y se reflejan en el visor.
- Pantalla completa entra y sale con el control y con Escape; el control refleja el estado.
- Tras recargar, los valores se conservan y la pantalla completa se reactiva solo con un gesto.

### Detalle de V2b

- La velocidad cambia durante el avance sin saltar al inicio.
- Espacio pausa desde el visor, escribe un espacio en el editor y produce una sola transición sobre el control.
- El desplazamiento manual reposiciona y la reanudación sigue desde ahí; volver al inicio deja la primera línea visible; al fondo el avance se detiene y el control se deshabilita.

### Detalle de V3 (medios simulados)

| Dato | Chrome | Edge |
| --- | --- | --- |
| MIME efectivo | `video/webm;codecs=vp8,opus` | `video/webm;codecs=vp8,opus` |
| Extensión | `.webm` | `.webm` |
| Archivo | `toma-2026-11-30_17-43-32.webm` | `toma-2026-11-30_17-43-50.webm` |
| Duración (reloj de pared) | 7 s | 7 s |
| Duración (temporizador) | 6 s | 6 s |
| Duración del medio | 6,56 s | 6,56 s |
| Resolución | 640×480 | 640×480 |
| Tamaño | 384.006 B | 384.344 B |

Comprobado además: la captura empieza en la posición manual y el texto avanza desde ahí; el reloj sigue con la lectura pausada; detener pausa la lectura y expone la descarga; la toma contiene imagen y audio (códec `opus`); la repetición conserva guion y ajustes. La duración registrada es la de una toma corta de control; la toma de cinco minutos con dispositivos reales queda en la sección manual.

### Detalle de V4 (medios simulados)

- Permiso denegado (`NotAllowedError`): mensaje de permisos, guion y ajustes intactos, lectura operativa.
- Dispositivo ausente (`NotFoundError`): mensaje «Conecta o habilita la cámara y el micrófono…», sin captura, guion y lectura disponibles.
- Restaurado el método, se puede grabar, detener y descargar.

## Procedimiento reproducible

```sh
npm ci
npm test
npm run build
npm run preview
```

Abrir en Chrome y Edge la URL `localhost` que imprime Vite y ejecutar V1–V4 de [backlog.md](backlog.md#procedimiento-reproducible-en-windows). Para repetir la parte automatizada ejecuta `npm run verify:e2e`. El script versionado `scripts/verify-e2e.mjs` compila, sirve `dist/` con `vite preview` y lanza Chromium con `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` en los canales Chrome y Edge. Cierra el servidor de preview y los perfiles temporales al terminar (con `try/finally` y un tiempo máximo) y sale con código distinto de cero si algo falla.

## Validación manual pendiente (requiere una persona)

Completar en Chrome y en Edge con cámara y micrófono reales, y anotar el resultado en la tabla anterior. Puede hacerse sobre `npm run preview` en `localhost` o sobre la URL HTTPS publicada (B09); ambos son orígenes seguros.

1. **V3 con dispositivos reales.** Conceder cámara y micrófono, cargar el guion de 60 líneas, situarse en una línea intermedia y pulsar Grabar. Hablar y aparecer al inicio, después del final del guion y hacia el final de la toma. A los **cinco minutos** según un reloj externo, detener. Comprobar que se liberan ambos dispositivos y que se puede volver a grabar.
2. **Descargar y reproducir.** Abrir el archivo local, reproducirlo de principio a fin con imagen y sonido y registrar: MIME efectivo, extensión, duración observada y tamaño. Confirmar que cubre los cinco minutos, incluido el tiempo con lectura en pausa o finalizada.
3. **Repetición.** Repetir una toma corta con el mismo guion y ajustes; detenerla mientras avanza el texto y confirmar que el avance se pausa y que se descarga la nueva toma.
4. **V4 desde la interfaz.** Bloquear cámara o micrófono en los permisos del sitio y pulsar Grabar; confirmar mensaje, guion y ajustes intactos y lectura operativa. Restablecer el permiso y completar una toma corta.
5. **V4 dispositivo ausente.** En DevTools ejecutar `Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => { throw new DOMException('Dispositivo de prueba ausente', 'NotFoundError'); } })`, confirmar el mensaje y que la lectura sigue disponible. Luego `delete navigator.mediaDevices.getUserMedia` y grabar, detener y descargar con los dispositivos reales.
6. Registrar navegador, versión de Windows, fecha, resultados y cualquier fallo con pasos de reproducción. Solo entonces marcar el MVP como validado.

## Fallos observados

La corrida automatizada con medios simulados pasó. La revisión #24 registró B12 al cambiar el tamaño de la ventana después de finalizar la lectura. La validación con dispositivos reales y la toma de cinco minutos siguen pendientes de una persona. [B12 en el backlog activo](backlog.md#trabajo-pendiente-issue-24)
