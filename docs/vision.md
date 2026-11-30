# Visión del producto

## Problema

Leer un guion mientras se graba una toma requiere mantener el ritmo y la mirada cerca de la cámara. Preparar el texto, ajustar su legibilidad y coordinar la grabación añade pasos cada vez que se repite una toma. El producto reúne ese flujo en una página web.

## Usuarios

Personas que se graban solas desde una computadora para crear videos, clases, presentaciones o tutoriales. Ya tienen un guion o quieren pegar un borrador y necesitan leerlo a su ritmo mientras se graban con la cámara y el micrófono de la computadora.

## Alcance del MVP

- **Preparar el guion.** Importar archivos `.md` y `.txt` en UTF-8, o pegar y editar el texto en la página. El modo lectura conserva párrafos y saltos de línea y presenta encabezados, listas y énfasis de Markdown. El contenido importado se trata como datos y no ejecuta HTML ni carga recursos remotos. Si el archivo tiene una extensión inválida o falla la lectura, se muestra el motivo y se conserva el guion abierto.
- **Personalizar la lectura.** Ajustar la velocidad, el tamaño del texto, el interlineado y el ancho de columna. Elegir entre fondo claro y oscuro, activar el espejo horizontal y entrar o salir de pantalla completa. Los ajustes de lectura se conservan al recargar en el mismo navegador.
- **Controlar la corrida.** Con un guion cargado se puede iniciar, pausar, reanudar, volver al inicio y desplazarse manualmente. El control de reproducción está visible y también responde a la barra espaciadora fuera de campos y controles interactivos. La velocidad se puede ajustar durante la lectura. Al llegar al final, el avance automático se detiene.
- **Empezar una toma.** Con un guion listo, una acción de grabación solicita acceso a cámara y micrófono cuando haga falta. Con los permisos concedidos, se inicia la captura y el guion empieza a avanzar desde la posición actual. La pantalla muestra el estado y el tiempo de grabación y permite pausar o reanudar el texto sin cortar la toma. La grabación continúa al llegar al final del guion hasta que la persona la detiene.
- **Guardar y repetir.** Al detener la grabación se detiene el avance automático, se liberan la cámara y el micrófono y se ofrece descargar el archivo de video con audio en el formato generado por el navegador. Se puede repetir la toma con el mismo guion y los mismos ajustes.
- **Recuperarse de problemas de captura.** Si se deniegan permisos, falta algún dispositivo o falla la captura, la página explica el problema, permite volver a intentar y deja disponibles los controles de lectura. El guion y los ajustes se conservan durante el intento fallido.

## Fuera de alcance

- Cuentas, sincronización entre dispositivos, almacenamiento en la nube, publicación y transmisión en vivo.
- Edición de video, subtítulos, grabación de pantalla, pistas separadas y conversión a un formato de salida fijo.
- Seguimiento por voz, control remoto, vista en una segunda pantalla y soporte comprometido para móviles u otros navegadores.
- Biblioteca de guiones y grabaciones. Para conservar una toma al cerrar o recargar la página, se descarga primero.

## Supuestos

- La audiencia inicial lee y se graba desde una computadora. La interfaz inicial se define en español y los guiones admiten texto Unicode.
- «Iniciar una grabación» se interpreta como capturar video de cámara y audio de micrófono. El archivo contiene la captura, mientras que el guion funciona como ayuda de lectura. Una persona también puede ensayar solo con el teleprompter.
- La referencia de lanzamiento son Chrome y Edge de escritorio en Windows. La grabación se validará en un origen seguro con dispositivos disponibles y permisos del navegador.
- El procesamiento se hace en el navegador. Se guardan localmente los ajustes de lectura. El guion abierto y la toma se mantienen en la sesión de la página. La descarga guarda una copia del video en el equipo.

## Stack elegido

- Aplicación estática con HTML, CSS y JavaScript en módulos ES, sin servidor de aplicación. Se sirve mediante HTTPS en el entorno publicado y `localhost` en desarrollo.
- APIs del navegador para archivos, animación del desplazamiento, pantalla completa y persistencia local de preferencias. `getUserMedia` y `MediaRecorder` para la captura, con descarga del archivo generado en el navegador.

## Criterios de éxito

- En Chrome y Edge de escritorio en Windows, importar un `.txt` y un `.md` de ejemplo reproduce el texto y la estructura esperados. Un `.md` que contiene HTML activo o referencias remotas se puede leer sin que se ejecute contenido ni se soliciten esos recursos.
- En ambos navegadores, comprobar los ajustes, recargar y confirmar que se conservan las preferencias. Durante una corrida, comprobar el cambio de velocidad, la pausa, la reanudación, el reinicio, el desplazamiento manual y la detención al final del guion.
- Con permisos ya concedidos y el guion listo, iniciar una toma con una acción. Grabar durante cinco minutos mientras se usa el teleprompter, detener, descargar y reproducir el archivo con imagen y sonido. Repetir una toma en la misma sesión. Si el guion termina antes, comprobar que el video sigue grabándose.
- Denegar permisos y simular un dispositivo ausente. En ambos casos, confirmar el mensaje, la conservación del guion y la posibilidad de seguir leyendo. Con los permisos y dispositivos recuperados, comprobar que se puede volver a grabar.
