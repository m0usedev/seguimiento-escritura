# Fase 0: prueba técnica

Un widget pegado al escritorio que cuenta las palabras tecleadas en Obsidian. Sirve para
comprobar los dos mayores riesgos: leer el teclado en Windows y tener una ventana siempre
visible que gaste poco. No guarda nada: al cerrar, la cuenta se pierde.

## De la tecla a la pantalla

Ejemplo: con la sesión iniciada, escribes «casa » en Obsidian.

1. **Windows avisa.** Al pasar Obsidian delante, `foco.rs` recibe el cambio de ventana y
   `escucha.rs` conecta el teclado. Antes de eso, Windows no nos envía ninguna tecla.
2. **La tecla se reduce a su clase.** `teclado.rs` recibe la «c», ve que es una letra y
   devuelve `ClaseTecla::Letra`. Qué letra era se olvida al salir de la función.
3. **Viaja por un canal.** `escucha.rs` envía `Aviso::Tecla(Letra)` al hilo del recuento,
   que está en `estado.rs`.
4. **Se cuenta.** `sesion.rs` comprueba que se está contando y `conteo.rs` apunta una letra
   más en la palabra actual. Con el espacio llega un `Separador` y la palabra suma 1.
5. **Se avisa a la interfaz.** `estado.rs` envía el aviso `sesion` con el número nuevo, una
   vez por segundo como mucho.
6. **Se pinta.** `nucleo.service.ts` guarda el número en una señal y Angular actualiza
   `widget.html`.

El botón hace el camino contrario: `widget.ts` → `nucleo.service.ts` → `ordenes.rs` →
`estado.rs`, que arranca o para la escucha.

## Qué hace cada archivo

### `crates/nucleo`: las reglas

No sabe nada de Tauri ni de Windows, así que se prueba sin abrir ventanas. Sus pruebas
sirven de ejemplo de cada regla.

| Archivo | Qué hace |
| --- | --- |
| `tecla.rs` | Las cinco clases de tecla. Es todo lo que el programa sabe de una pulsación |
| `conteo.rs` | Decide qué es una palabra y cuándo suma |
| `sesion.rs` | Decide si se cuenta: sesión activa y programa elegido delante |

### `crates/sistema`: lo propio de Windows

| Archivo | Qué hace |
| --- | --- |
| `lib.rs` | Lo que ve el resto del programa. Otro sistema tendría que ofrecer lo mismo |
| `escucha.rs` | El hilo que escucha. Nace al iniciar la sesión y termina al finalizarla |
| `foco.rs` | Recibe el aviso de cambio de ventana y averigua el nombre del programa |
| `teclado.rs` | Conecta y desconecta el teclado, y clasifica cada tecla |
| `escritorio.rs` | Ancla el widget al escritorio y lo manda detrás de las demás ventanas |
| `explorador.rs` | Avisa si el Explorador se reinicia, para volver a crear el widget |
| `tests/privacidad.rs` | Pregunta a Windows si el teclado está conectado cuando no debe |

### `src-tauri`: la aplicación

| Archivo | Qué hace |
| --- | --- |
| `main.rs` | Arranca y desconecta el teclado que Tauri registra por su cuenta |
| `estado.rs` | Une sesión, contador y escucha, y avisa de los cambios |
| `ordenes.rs` | Las tres cosas que puede pedir la interfaz: consultar, iniciar y finalizar |
| `widget.rs` | Crea y destruye la ventana |
| `bandeja.rs`, `textos.rs` | El icono junto al reloj, su menú y sus textos |
| `tauri.conf.json` | Nombre, versión, seguridad de la ventana e instalador |
| `capabilities/widget.json` | Permisos del widget: recibir avisos y moverse |

### `interfaz`: Angular

| Archivo | Qué hace |
| --- | --- |
| `nucleo.service.ts` | Única puerta hacia Rust. Guarda el estado en una señal |
| `widget/` | El número, el estado y el botón |
| `textos.ts` | Todos los textos visibles |

### Lo demás

| Archivo | Qué hace |
| --- | --- |
| `Cargo.toml` | Reúne los tres paquetes de Rust y ajusta el tamaño del `.exe` |
| `package.json` | Las órdenes comunes, como `npm run pruebas` |
| `.github/workflows/pruebas.yml` | Estilo y pruebas en cada pull request |
| `.github/workflows/publicar.yml` | Con una etiqueta `v*`, compila y deja la versión en borrador |
| `docs/medir-consumo.ps1` | Mide memoria y CPU |

## Por qué se ha hecho así

- **El escritorio es el dueño del widget.** Win + D no minimiza las ventanas: sube el
  escritorio por encima. Windows coloca cada ventana por encima de su dueña, así que el
  widget sube con él. La alternativa era vigilar siempre qué ventana está delante, y eso
  incumple la regla de escuchar solo en sesión.
- **El widget no recibe el foco.** Al pulsar el botón no se sale de Obsidian.
- **Se desconecta el teclado de Tauri.** Tauri lo registra al arrancar. La opción
  `DeviceEventFilter::Always` lo evita, y la versión de desarrollo se cierra si algún día
  deja de funcionar.
- **Ocultar destruye la ventana.** Así se cierran los procesos del navegador y la aplicación
  baja de unos 82 MB a 3,5 MB.
- **El teclado se conecta y se desconecta, no se ignora.** Con WhatsApp delante, Windows no
  nos envía las teclas.

## Conceptos de Rust que aparecen

| Concepto | Qué es | Dónde verlo |
| --- | --- | --- |
| `enum` y `match` | Un tipo con opciones cerradas, y un `switch` que obliga a tratarlas todas | `tecla.rs`, `conteo.rs` |
| `struct` e `impl` | Los datos por un lado y sus métodos por otro. Juntos hacen de clase | `sesion.rs` |
| `&self` y `&mut self` | El método solo lee, o también puede cambiar los datos | `conteo.rs` |
| `Option` | Puede haber valor o no. Sustituye a `null` y obliga a comprobarlo | `leer_tecla` |
| `Result` y `?` | Éxito o error. `?` devuelve el error a quien llamó, como relanzar una excepción | `escucha.rs` |
| Propiedad y `move` | Cada dato tiene un solo dueño. `move` lo entrega a otro hilo | `Escucha::iniciar` |
| Hilo y canal | Dos partes que corren a la vez y se hablan por mensajes, sin compartir datos | `escucha.rs`, `estado.rs` |
| `Mutex` | Un turno: solo un hilo usa el dato en cada momento | `estado.rs` |
| `unsafe` | Llamadas a Windows que Rust no puede revisar. Cada una explica por qué es correcta | `crates/sistema` |
| `#[cfg(windows)]` | Código que solo se compila en Windows | `sistema/src/lib.rs` |
| `#[test]` | Una prueba. Se ejecutan con `cargo test` | `conteo.rs` |

## Medir el consumo

Con la aplicación abierta, desde la carpeta del proyecto. Cada medición dura un minuto:

```powershell
powershell -ExecutionPolicy Bypass -File docs\medir-consumo.ps1 -Situacion bandeja
powershell -ExecutionPolicy Bypass -File docs\medir-consumo.ps1 -Situacion sesion
```

- `bandeja`: finaliza la sesión y oculta el widget desde el icono junto al reloj.
- `sesion`: con el widget visible y la sesión iniciada, escribe en Obsidian mientras mide.

El medidor suma `seguimiento-escritura.exe` y los `msedgewebview2.exe` que cuelgan de él.
Otros programas también usan `msedgewebview2.exe`; esos no se cuentan. Para contrastarlo a
ojo, abre el Administrador de tareas, pestaña Detalles, y añade la columna «Memoria
(espacio de trabajo privado)».

Mediciones del 24 de diciembre de 2026 en el ordenador de desarrollo:

| Situación | Memoria máxima | Límite | CPU | Límite |
| --- | --- | --- | --- | --- |
| En la bandeja, sin ventanas ni sesión | 3,5 MB | 20 MB | 0,00 % | 0 % |
| Sesión activa con el widget visible, sin escribir | 82,9 MB | 120 MB | 0,00 % | 1 % |
| Sesión activa con el widget visible, escribiendo en Obsidian | 88,1 MB | 120 MB | 0,09 % | 1 % |

## Lo que aún no hace

- Solo cuenta en `Obsidian.exe`, y no guarda nada. Elegir programas y guardar es la fase 1.
- Corregir una palabra ya terminada puede contarla otra vez. Las borradas, modificadas y
  pegadas llegan en la fase 1.
- El widget no recuerda dónde lo dejas. Llega en la fase 3.
- Si abres la aplicación dos veces, aparecen dos widgets.
- Si Obsidian se abre como administrador, Windows puede impedir la lectura del teclado.
