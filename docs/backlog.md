# Backlog del MVP

## Trabajo pendiente (issue #21)

### B10 · Evitar que una importación pendiente cambie el guion de una toma

`p1` · `bug` · Constructor.

- En Chrome y Edge, con un guion listo, seleccionar un TXT y retrasar `File.arrayBuffer()`. Pulsar Grabar y resolver la lectura del archivo cuando el estado sea Grabando. El texto importado reemplaza el guion aunque el editor esté deshabilitado y el lector vuelve al inicio.
- Invalidar las importaciones en curso al pulsar Grabar. Su éxito o error tardío debe dejar intactos el guion, el formato, la posición y el mensaje de importación vigentes. Cubrir resoluciones mientras se solicitan permisos y durante la toma, y comprobar que el resultado invalidado tampoco se aplica después de finalizar. Una selección nueva después de la toma se importa normalmente. Añadir cobertura de regresión y ejecutar `npm test` y `npm run verify:e2e`.

### B11 · Habilitar Reanudar si un ajuste extiende un guion finalizado

`p2` · `bug` · Constructor.

- En Chrome y Edge con ventana de 1280 × 900, cargar seis líneas cortas en modo texto plano. Iniciar a tamaño predeterminado, esperar el estado Finalizado y subir el tamaño a 5 rem. El visor tiene texto por recorrer, sigue en estado Finalizado y el control de lectura sigue deshabilitado.
- Si un ajuste deja texto por recorrer después de finalizar, habilitar Reanudar en la posición visible y esperar una acción para continuar. El botón y Espacio reanudan desde esa posición y el lector vuelve a Finalizado al llegar al nuevo fondo. Si la posición sigue al fondo tras el ajuste, conservar Finalizado. Añadir cobertura de regresión y ejecutar `npm test` y `npm run verify:e2e`.

### Checklist production-ready (issue #21, 2026-12-01)

| Condición | Estado |
| --- | --- |
| Alcance del MVP | Flujo principal implementado. B10 afecta la estabilidad del guion durante una toma. B11 afecta la reanudación de la lectura tras cambiar un ajuste. |
| Pruebas | `npm test` 93/93 y `npm run build` correctos. `npm run verify:e2e` pasó V1–V4 con medios simulados y las comprobaciones MXVI en Chrome 158.0.8127.37 y Edge 158.0.4370.45. |
| README | Incluye instalación, ejecución y pruebas. |
| Bugs conocidos e issues p0 | B10 y B11 confirmados en ambos navegadores. La lista de issues abiertos suministrada está vacía fuera del #21. |

`productionReady=false` por B10 y B11. La toma de cinco minutos con cámara y micrófono físicos y la validación manual V4 siguen pendientes de evidencia. [Visión del producto](vision.md) · [Procedimiento manual](verification.md#validación-manual-pendiente-requiere-una-persona)

## Historial de implementación

B01–B09 están implementadas. El e2e versionado, la CI, la documentación HTTPS, las correcciones del e2e y la integración de MXVI también están entregados (#12–#16 y #20). B09 agregó el flujo de publicación para GitHub Pages. La configuración de Pages requiere permisos administrativos en el repositorio.

## B01 — Esqueleto estático y pruebas

`p0` · `chore` · Sin dependencias.

- Crear la entrada estática en español, la estructura base, Vite, `node:test` y el archivo de bloqueo. Incluir una prueba real de arranque o del módulo de entrada y documentar la versión de Node.
- Desde un clon limpio, `npm ci`, `npm test` y `npm run build` terminan correctamente. `npm run dev` y `npm run preview` muestran la pantalla base desde `localhost` en Chrome y Edge sin errores de consola. El README incluye los comandos y los requisitos.

## B02 — Importación, edición y visor seguro

`p1` · `feature` · Depende de B01.

- Importar `.txt` y `.md` UTF-8 y permitir pegar y editar. Conservar Unicode, líneas y párrafos. Mostrar encabezados, listas y énfasis de Markdown. Rechazar errores de extensión, lectura o codificación con mensaje en español y conservar el guion abierto.
- Verificar V1 en ambos navegadores. Agregar pruebas para el caso de lectura rechazada por `File.arrayBuffer()`, UTF-8 inválido, selección obsoleta y tokens que no deben producir recursos o contenido activo.

## B03 — Preferencias y pantalla completa

`p1` · `feature` · Depende de B02.

- Ajustar velocidad, tamaño, interlineado, ancho, fondo y espejo desde la UI. Persistirlos y recuperar valores válidos tras recargar. Pantalla completa funciona con un control y refleja la salida con Escape. La preferencia se conserva y se activa mediante un gesto después de recargar.
- Verificar V2a en ambos navegadores y cubrir con pruebas preferencias faltantes, inválidas y almacenamiento que falla.

## B04 — Controles y avance del guion

`p1` · `feature` · Depende de B02 y B03.

- Implementar los estados de lectura y los controles de reproducción, pausa, reanudación y vuelta al inicio. El teclado respeta el foco y el desplazamiento manual actualiza la posición. La velocidad cambia en plena corrida y el avance termina al fondo.
- Verificar V2b en ambos navegadores. Probar transiciones, avance por tiempo, guion corto y cambio de velocidad con reloj controlado.

## B05 — Acceso y liberación de dispositivos

`p1` · `feature` · Depende de B01.

- Construir el adaptador de dispositivos invocado por la futura acción de grabar. Validar origen, APIs y pistas activas de audio y video. Clasificar denegación, ausencia y otros fallos. Admitir un intento a la vez y exponer limpieza repetible que detenga todas las pistas, incluso si el permiso llega tarde.
- Ejecutar `npm test` con casos deterministas de éxito, permiso pendiente, `NotAllowedError`, `NotFoundError`, pista ausente, dispositivo ocupado y resolución tardía tras invalidación. La experiencia de navegador se verifica al integrar el flujo en B07.

## B06 — Grabador y descarga local

`p1` · `feature` · Depende de B05.

- Implementar el adaptador de grabación, la selección de formato y la descarga a partir del resultado. Validar secuencia de eventos, tipo efectivo, extensión y contenido. Administrar el último resultado válido y sus URL de objeto.
- Ejecutar `npm test` para candidato no admitido, fallo de candidato con otro disponible, selección predeterminada, último fragmento, archivo vacío, error, desconexión, finalización sin respuesta, segunda toma y revocación al reemplazar o salir. Verificar que todos los caminos terminales liberan las pistas. La reproducción en el navegador se verifica tras B07.

## B07 — Integración de toma y lectura

`p1` · `feature` · Depende de B04, B05 y B06.

- Conectar la acción única de grabar, el reloj, la detención, la descarga y los mensajes en español. Iniciar el avance en la posición actual tras `start`. Permitir pausar el texto o llegar a su final con la toma activa. Detener la toma pausa el lector y permite repetir con el mismo guion y los mismos ajustes. Los errores permiten reintentar y conservan lectura, guion y ajustes.
- Verificar V3 y V4 en ambos navegadores. Probar con adaptadores simulados que los eventos obsoletos no modifican el estado de otra toma, que una solicitud pendiente mantiene la lectura operativa y que un error de inicio conserva el estado del lector.

## B08 — Validación del MVP en Windows

`p1` · `chore` · Depende de B01–B07.

- Ejecutar `npm ci`, `npm test` y `npm run build` y aplicar V1–V4 con la distribución estática de `npm run preview`. Guardar resultados en `docs/verification.md` por navegador con versión de navegador y Windows, fecha, entorno, resultado por verificación y MIME, extensión y duración observada en V3. Registrar cualquier fallo con pasos de reproducción y referencia a la tarea afectada.
- Para dar por validado el MVP, todos los resultados deben pasar en ambos navegadores y el README debe permitir repetir instalación, ejecución y pruebas. Cualquier fallo queda pendiente de corrección y nueva verificación.

## B09 — Publicación en GitHub Pages para revisión

`p1` · `chore` · Depende de B01–B08 (completadas).

- Publicar la distribución compilada para que una persona pueda revisar el producto en línea antes de la validación manual con dispositivos reales. Añadir `.github/workflows/deploy.yml` que, en cada push a `main` y de forma manual (`workflow_dispatch`), instale con `npm ci`, compile con `npm run build` y publique `dist/` con las acciones oficiales de GitHub Pages (`configure-pages`, `upload-pages-artifact`, `deploy-pages`) usando los permisos `pages: write` e `id-token: write`. Configurar el `base` de Vite para la ruta del proyecto (`/web-telepromter/`) o usar rutas relativas para que los assets carguen desde el subdirectorio de Pages, y actualizar la nota de despliegue de `README.md`. Añadir una prueba que verifique el workflow y el `base`.
- Criterios de aceptación: (1) el workflow de despliegue existe, es válido y publica `dist/`; (2) tras el primer despliegue exitoso, `https://moibaldenegro.github.io/web-telepromter/` carga en Chrome y Edge sin errores de consola ni recursos 404; (3) `window.isSecureContext` es `true` y el botón Grabar solicita cámara y micrófono; (4) `npm test` y `npm run build` siguen pasando; (5) `README.md` documenta la URL publicada y cómo repetir el despliegue. Nota: activar Pages (`Settings → Pages → Source: GitHub Actions`) es un paso único que requiere una persona con permisos de administración del repositorio; sin ese ajuste el job de despliegue falla.

**Estado (issue #18): implementado.** Existen `.github/workflows/deploy.yml`, `vite.config.js` con `base` relativo al compilar y `test/deploy.test.js`; queda el paso humano de activar Pages y la validación manual V3+V4.

## Trazabilidad de los criterios de éxito

| Criterio de la visión | Tareas responsables | Verificación en Chrome y Edge de escritorio en Windows |
| --- | --- | --- |
| Importar TXT y Markdown con la estructura esperada y sin ejecutar HTML ni pedir recursos remotos. | B02, B08 | V1 |
| Conservar preferencias y controlar el avance durante la corrida. | B03, B04, B08 | V2a y V2b |
| Iniciar con una acción, grabar cinco minutos, descargar y reproducir imagen y sonido, repetir y seguir grabando al final del guion. | B05, B06, B07, B08 | V3 |
| Recuperarse de permisos denegados y dispositivos ausentes sin perder guion ni lectura. | B05, B06, B07, B08 | V4 |

## Procedimiento reproducible en Windows

Ejecutar cada caso por separado en Chrome y Edge de escritorio con un perfil de prueba por navegador, la misma URL `localhost` y cámara y micrófono disponibles para el caso normal. Usar las mismas muestras y registrar pasos, resultado observado y versión del navegador. Conservar las muestras de V1 y un guion de 60 líneas numeradas en `test/fixtures/` al implementar B02. Los casos con dispositivos simulados complementan las pruebas automatizadas y V3 usa dispositivos reales.

### V1 · Importación y contenido seguro

1. Abrir las herramientas de desarrollo. En Red activar la conservación del registro, esperar a que la página termine de cargar y limpiar el registro. Importar un TXT UTF-8 con `Línea uno`, una segunda línea, una línea vacía y `México 🎥`. Verificar el texto exacto y los saltos. Pegar y editar una línea y comprobar que aparece en el visor.
2. Importar un MD UTF-8 con encabezado, lista ordenada y otra sin ordenar, `**negrita**`, `*énfasis*` y un salto dentro de un párrafo. Incluir `<script>alert('prueba-MD')</script>`, `<img src="https://example.invalid/html.png" onerror="alert('prueba-MD')">`, `![imagen](https://example.invalid/md.png)`, `[enlace](https://example.invalid/destino)` y `[activo](javascript:alert%281%29)`. Confirmar la estructura, el HTML literal y la ausencia de diálogos, solicitudes a `example.invalid` y nodos activos o navegables derivados del guion al inspeccionar el visor.
3. Intentar importar un `.csv` y un `.txt` con bytes UTF-8 inválidos (por ejemplo `FF FE FF`). Comprobar el mensaje en cada caso y que el guion anterior sigue intacto. La lectura rechazada por la API de archivos se simula en las pruebas de B02.

### V2a · Preferencias y pantalla completa

1. Cargar el guion de 60 líneas. Cambiar velocidad, tamaño, interlineado, ancho, fondo oscuro y espejo y comprobar sus efectos en el visor. Cambiar a fondo claro y volver al oscuro. Entrar en pantalla completa con su control y salir con Escape. Comprobar que el control refleja ambos estados.
2. Volver a entrar en pantalla completa y recargar desde el navegador. Reimportar el guion y confirmar los valores y efectos previos. Comprobar la preferencia de pantalla completa guardada y que el control permite volver a activarla con un gesto.

### V2b · Control de lectura

1. Cargar el guion largo y ajustar la velocidad a un valor bajo. Iniciar desde el control visible. Subir la velocidad durante el avance y comprobar que recorre más líneas en un intervalo equivalente de dos segundos sin saltar al inicio.
2. Pausar con Espacio con el foco en el visor o la página y confirmar que la posición queda fija. Pulsar Espacio con el foco en el editor y comprobar que escribe un espacio sin iniciar la lectura. Usar el control de reproducción con Espacio y confirmar una sola transición. Con la lectura pausada, desplazar manualmente y reanudar desde la nueva posición.
3. Volver al inicio y confirmar que la primera línea permanece visible. Iniciar, acercarse al fondo con la rueda y dejar que la animación llegue al final. Confirmar el estado final y que el texto deja de avanzar.

### V3 · Toma, descarga y repetición

1. Conceder cámara y micrófono al sitio con una toma breve y detenerla. Cargar el guion, situarse manualmente en una línea intermedia y pulsar Grabar una vez. Confirmar que se inicia la captura y que el texto avanza desde ahí. Pausar y reanudar el texto y comprobar que el reloj de la toma sigue aumentando.
2. Dejar que el texto llegue al final antes de los cinco minutos. Hablar y aparecer en cámara al inicio, después del final del guion y hacia el final de la toma. A los cinco minutos según un reloj externo, detener. Comprobar la liberación de ambos dispositivos mediante los indicadores del sitio y las pistas en las pruebas automatizadas. Confirmar que el sitio vuelve a permitir grabar.
3. Descargar y abrir el archivo local en el navegador. Comprobar la reproducción de principio a fin con imagen y sonido, incluidos los segmentos hablados, y registrar MIME efectivo, extensión y duración observada. Si el reproductor tarda en mostrar la duración, verificar el tiempo de reproducción de extremo a extremo. Una toma debe cubrir cinco minutos de captura sin excluir el tiempo con lectura en pausa o finalizada. Repetir una toma corta con el mismo guion y ajustes. Detenerla mientras avanza el texto y confirmar que el avance se pausa y se puede descargar la nueva toma.

### V4 · Permisos, dispositivo ausente y recuperación

1. Con el guion cargado, bloquear la cámara o el micrófono en los permisos del sitio y pulsar Grabar. Confirmar el mensaje de permisos, el guion y los ajustes intactos y el avance operativo. Restablecer el permiso y completar una toma corta.
2. Simular ausencia desde la consola de DevTools, en el perfil de prueba y antes de pulsar Grabar. Ejecutar `Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => { throw new DOMException('Dispositivo de prueba ausente', 'NotFoundError'); } })`. Confirmar el mensaje de dispositivo ausente, que no se inicia captura y que el guion, los ajustes y la lectura siguen disponibles.
3. Ejecutar `delete navigator.mediaDevices.getUserMedia` para recuperar el método del navegador en la misma página. Grabar, detener y descargar con los dispositivos reales y los permisos restaurados. Las pruebas de B05 y B06 cubren además pistas incompletas y desconexión durante la toma.
