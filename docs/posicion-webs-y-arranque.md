# Posición del widget, webs y arranque con Windows (v0.3.5)

Primera entrega de la fase 3. Aquí se explica cómo está hecha; las reglas están en
[`requisitos.md`](requisitos.md).

## Dónde aparece el widget

Hay dos datos distintos, y los dos están en la tabla `widget`:

| Dato | Columnas | Quién lo cambia |
| --- | --- | --- |
| El cuadro elegido | `cuadro`, `monitor` | Tú, en los ajustes |
| El último sitio en el que se soltó | `ultimo_monitor`, `ultimo_x`, `ultimo_y` | Tú, al arrastrarlo |

`sitio`, en `src-tauri/src/colocacion.rs`, decide cuál manda:

| Situación | Manda |
| --- | --- |
| Se acaba de abrir la aplicación | El cuadro |
| Se ha arrastrado desde que se abrió | El último sitio |
| Se ha elegido «Donde lo dejé» | El último sitio, siempre |
| El monitor que toca no está conectado | El mismo cuadro, en el principal |

Que se haya arrastrado no se guarda en la base de datos: está en la memoria (`COLOCADO`), y
por eso se olvida al cerrar.

### De un clic en el dibujo al widget en su esquina

1. `lugar-widget.ts` pide los monitores con `consultar_lugar_widget` y los dibuja a escala. Cada
   cuadro es un `input` de tipo `radio`: así funciona con el teclado sin programarlo.
2. Al elegir uno, la orden `elegir_lugar_widget` lo guarda y llama a `colocar`.
3. `monitores.rs` pregunta a Windows qué monitores hay, cuánto ocupa la barra de tareas y qué
   escala tiene cada uno.
4. `Rectangulo::arrimar`, en `crates/nucleo/src/colocar.rs`, calcula la esquina. Con un widget de
   280 píxeles, un monitor de 1.920 y un margen de 40, «derecha» es 1.920 − 280 − 40 = 1.600.
5. La ventana se mueve, cambia de tamaño y se vuelve a mover. Hacen falta las dos veces: al
   llegar a un monitor con otra escala, Windows la estira y la desplaza un poco.

### Cómo se sabe que algo ha cambiado

Sin preguntar cada poco. `cambios.rs` tiene un hilo dormido al que Windows despierta cuando se
suelta una ventana de la aplicación, cambian los monitores o se reinicia el Explorador. Con los
monitores espera medio segundo, porque al conectar uno llegan varios avisos seguidos.

### Bloquear

A quien arrastra la ventana es a Tauri, que escucha el ratón en todo el documento. Con el
widget bloqueado, `sujetar`, en `widget.ts`, para el aviso antes de que le llegue.

### Opacidad

`widget.ts` pone dos variables en la placa, `--opacidad` y `--opacidad-encima`, y `widget.css` usa la
segunda con `main:hover`. Del ratón se encarga el navegador: no hay código que lo siga.

## La web del navegador

`web.rs` usa **UI Automation**, lo mismo con lo que un lector de pantalla sabe qué hay en una
ventana. Solo actúa con la opción encendida, una sesión en marcha y un navegador delante.

1. Una ventana pasa delante. `escucha.rs` llama a `Webs::entrar`, que mira si su programa está en
   la lista de navegadores que guarda Windows (`navegadores.rs`).
2. Busca dos piezas: la que dice si la ventana es privada y la barra de direcciones. No entra en
   la página.
3. `leer` comprueba tres cosas y, si falla una, no devuelve nada:
   - Consta que la ventana es normal. Si hay dudas, se da por privada.
   - El cursor no está en la barra, porque entonces contiene lo que se está escribiendo.
   - No queda en ella algo escrito sin abrir.
4. `dominio`, en `crates/nucleo/src/web.rs`, se queda con «youtube.com» de
   «https://www.youtube.com/watch?v=…». El resto se descarta ahí mismo.
5. Se guarda en `tramo_foco.web`, junto al programa.

Al cambiar de pestaña no cambia la ventana, pero sí su título. Windows avisa de eso y se vuelve a
leer 300 ms después, cuando la dirección ya está puesta. El título solo sirve de aviso: no se
guarda.

Si el navegador no contesta en medio segundo, se deja, y consta solo su nombre.

## Arranque con Windows

`arranque.rs` apunta la ruta del programa en la carpeta `Run` del registro de tu usuario. La
aplicación no guarda si está activado: lo pregunta a Windows cada vez. Así los ajustes no se
equivocan si lo desactivas desde el Administrador de tareas, que lo marca en otra carpeta.

El apunte lleva el nombre de la aplicación porque es el que borra el desinstalador.

## Archivos nuevos

| Archivo | Qué hace |
| --- | --- |
| `crates/nucleo/src/colocar.rs` | Las cuentas para arrimar un rectángulo a un lado de otro |
| `crates/nucleo/src/web.rs` | Sacar el dominio de una dirección y reconocer una ventana privada por su nombre |
| `crates/datos/src/widgets.rs` | Leer y guardar la tabla `widget` |
| `crates/datos/migraciones/009_webs_y_lugar_del_widget.sql` | La columna `web` y la tabla `widget` nueva |
| `crates/sistema/src/windows/monitores.rs` | Los monitores conectados |
| `crates/sistema/src/windows/cambios.rs` | Los avisos del escritorio. Antes era `explorador.rs` |
| `crates/sistema/src/windows/web.rs` | Leer la web del navegador que está delante |
| `crates/sistema/src/windows/navegadores.rs` | Los navegadores instalados |
| `crates/sistema/src/windows/registro.rs` | Leer y escribir en el registro de Windows |
| `crates/sistema/src/windows/arranque.rs` | Abrir la aplicación con Windows |
| `src-tauri/src/colocacion.rs` | Decidir dónde va el widget y recordar dónde se soltó |
| `src-tauri/src/ordenes/widget.rs`, `arranque.rs` | Las órdenes que usan los ajustes |
| `interfaz/…/ajustes/lugar-widget.*` | El dibujo de los monitores, el bloqueo y la opacidad |
| `interfaz/…/ajustes/arranque.ts` | El interruptor de «Abrir con Windows» |

## Rust que aparece

- **`enum Cambio { Explorador, Monitores, VentanaMovida(isize) }`** es un aviso que puede ser una
  de tres cosas. Solo la última lleva un dato: qué ventana.
- **El `?` con `Option`** corta la función y devuelve `None` si falta algo. En `web.rs` casi todo lo
  usa: «si no se puede leer, no hay web», sin un `if` en cada paso.
- **`Mutex<Colocado>`** guarda un dato que usan varios hilos. Quien lo quiere lo pide, y los demás
  esperan. `con_colocado` lo suelta enseguida, porque mover una ventana con él cogido podría dejar
  dos hilos esperándose.
- **`impl Fn(Cambio) + Send + 'static`** es una función que se entrega a otro hilo. `Send` dice que
  puede viajar a él, y `'static`, que no depende de nada que vaya a desaparecer.
- **`unsafe { … }`** rodea las llamadas directas a Windows. Encima, un comentario `SAFETY` explica
  por qué son correctas.
