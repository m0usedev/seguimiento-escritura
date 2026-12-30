# Widgets de objetivos (v0.4.0)

Tercera entrega de la fase 3. Aquí se explica cómo están hechos; las reglas están en
[`requisitos.md`](requisitos.md).

## Quién hace qué

| Dónde | Qué hace |
| --- | --- |
| `crates/datos/migraciones/014_widgets_de_objetivos.sql` | La chincheta de cada widget y la tabla `widget_objetivo` |
| `crates/datos/src/widgets.rs` | Lee, crea, cambia y borra widgets, y guarda su sitio |
| `crates/datos/src/objetivos.rs` | Los objetivos de un widget, los de una sesión y con qué empezar uno |
| `crates/nucleo/src/colocar.rs` | `apilar`: dónde va cada uno de los que comparten cuadro |
| `crates/nucleo/src/plan.rs` | `para_una_sesion`: cuánto pedir a la sesión que empieza |
| `src-tauri/src/widget.rs` | Las ventanas: crearlas, traerlas, quitarlas y saber cuánto miden |
| `src-tauri/src/colocacion.rs` | Junta los que coinciden y los lleva a su sitio |
| `src-tauri/src/ordenes/widget.rs` | Lo que puede pedir la interfaz |
| `interfaz/src/app/widget/marco.ts` y `marco.css` | Lo común a todos los widgets |
| `interfaz/src/app/widget-objetivos/` | El widget de objetivos |
| `interfaz/src/app/objetivos/` | La barra, las frases y los tipos, que usan el widget y la ventana principal |
| `interfaz/src/app/principal/ajustes/widgets.ts` | Elegir, crear y borrar widgets en los ajustes |
| `interfaz/src/app/principal/resumen/para-hoy.ts` | Lo que falta hoy, en el resumen |

## Varias ventanas

La del widget de la sesión se llama `widget`. Las demás llevan su número: `widget-3`. Todas abren la
misma página con su nombre detrás de «#», y `app.ts` decide qué enseñar. El widget de objetivos se
carga aparte con `@defer`, para que el de la sesión no lleve nada suyo.

`WIDGETS`, en `widget.rs`, recuerda de cada uno si se quiere ver, si tiene la chincheta y su alto. Las
órdenes de la chincheta y de la ✕ miran qué ventana las pide, así que cada una solo cambia la suya.

Todas las ventanas llevan los mismos argumentos para el motor web, `MOTOR`. Con ellos comparten
proceso y dibujan sin la tarjeta gráfica. **Tienen que ser iguales en todas**: con otros distintos,
WebView2 no abre la ventana.

## Cómo se apilan

1. La página mide sus barras con `ResizeObserver` y manda su alto con `medir_widget`.
2. `colocar` reúne los abiertos y pregunta a la base el sitio elegido de cada uno.
3. Los arrastrados y los de «Donde lo dejé» van a su último sitio.
4. Los demás se agrupan por monitor y cuadro, y `apilar` da la esquina de cada uno.

Se repite al abrir, quitar, arrastrar o crecer uno, y al cambiar el zoom o los monitores. Si se pide
otra vez mientras se colocan, `PEDIDAS` lo nota y se empieza de nuevo con los datos buenos.

## De la tecla a la barra

1. La sesión guarda las palabras cada 10 segundos, como hasta ahora, y envía el aviso `guardado`.
2. El widget lo oye y pide `objetivos_del_widget`. No manda su número: Rust mira qué ventana es.
3. `datos` lee sus objetivos y `nucleo` calcula la situación de cada uno.
4. `frases.ts` lo escribe y la barra crece hasta su sitio.

También se relee con el aviso `objetivos` (cuando cambia algo que no es escribir), al empezar o acabar
una sesión, al recibir el foco y una sola vez a medianoche. Nada pregunta en bucle.

## Empezar con un objetivo

`iniciar_objetivo` manda el encargo `IniciarObjetivo` al hilo de la sesión. Este lee el objetivo,
calcula lo que falta hoy (428 de cuota y 120 hechas dan 308) y acaba en el mismo `iniciar` que los
demás botones. Las opciones salen de la plantilla del objetivo o de las normales, y se añaden la
etiqueta y la aplicación por las que filtre: sin ellas, la sesión no contaría en él.

## Conceptos de Rust que aparecen

- **`BTreeMap`**: un diccionario ordenado por su clave. Los widgets salen siempre por su número, con
  el de la sesión, el 1, delante.
- **Pasar una función como dato**: `con_widgets(|widgets| ...)` abre el `Mutex`, hace lo que se le
  pide y lo cierra. Así nadie lo retiene mientras habla con una ventana, que podría bloquear las dos.
- **`impl Fn() -> Vec<Abierto>`**: `colocar` recibe cómo averiguar los abiertos, y no la lista, para
  poder volver a preguntar si algo cambia a mitad.
- **`filter_map` con `?`**: dentro de la función, `?` salta el widget si le falta algún dato.
