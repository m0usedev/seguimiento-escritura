# El widget con objetivos y sesión (v0.4.0)

Tercera entrega de la fase 3. Aquí se explica cómo está hecho; las reglas están en
[`requisitos.md`](requisitos.md).

## Quién hace qué

| Dónde | Qué hace |
| --- | --- |
| `crates/datos/migraciones/014_…` y `015_…` | La chincheta, y qué objetivos enseña el widget y en qué orden |
| `crates/datos/src/widgets.rs` | Lee y guarda su sitio, su chincheta y su lista de objetivos |
| `crates/datos/src/objetivos.rs` | Los objetivos del widget, los de una sesión y con qué empezar uno |
| `crates/nucleo/src/plan.rs` | `para_una_sesion`: cuánto pedir a la sesión que empieza |
| `src-tauri/src/widget.rs` | La ventana: crearla, traerla, quitarla y cambiar su alto |
| `src-tauri/src/colocacion.rs` | La lleva a su cuadro, también cuando crece |
| `src-tauri/src/ordenes/widget.rs` | Lo que puede pedir la interfaz |
| `interfaz/src/app/widget/widget.ts` | La cabecera, las pestañas y qué vista se ve |
| `interfaz/src/app/widget/vistas.ts` | `vistaTras`: cuándo cambia de vista sola |
| `interfaz/src/app/widget/vista-objetivos.ts` y `vista-sesion.ts` | Cada una de las vistas |
| `interfaz/src/app/widget/marco.ts` y `marco.css` | Aparecer, desaparecer, chincheta, candado, opacidad y zoom |
| `interfaz/src/app/objetivos/elegir-objetivos.ts` | La lista para elegirlos y ordenarlos, en el widget y en los ajustes |
| `interfaz/src/app/objetivos/objetivos-del-widget.service.ts` | Pide y guarda los objetivos del widget |
| `interfaz/src/app/principal/ajustes/ajustes-widget.ts` | El widget en los ajustes |
| `interfaz/src/app/principal/resumen/para-hoy.ts` | Lo que falta hoy, en el resumen |

La 014 dejaba tener varios widgets. Se probó así y se cambió de idea; como ya estaba aplicada, la 015
junta todos los objetivos en el único que queda.

## Qué vista se ve

`vista` es un `linkedSignal` que sigue a la sesión. Cada vez que la sesión cambia, `vistaTras` compara
cómo estaba y cómo está: si acaba de empezar, de cumplir la meta o de terminar, dice a qué vista ir; si
no, deja la que había. Las pestañas escriben en la misma señal, así que lo elegido a mano dura hasta el
siguiente de esos cambios.

Cada vista se crea al enseñarla y se destruye al dejarla. Por eso los objetivos solo se piden mientras
se ven, y el marcador se calcula fuera, en `widget.ts`: también lo usa la pestaña.

Las vistas no separan sus estilos (`ViewEncapsulation.None`) porque comparten los botones y los textos
de `marco.css`. A cambio, las clases de una valen en la otra: no repitas nombres.

## Cómo cambia de alto

1. `ResizeObserver` avisa cuando el contenido ocupa otra cosa. `widget.ts` le suma la cabecera y las
   pestañas y lo manda con `medir_widget`.
2. `medir`, en `widget.rs`, lo guarda en `ALTO`.
3. `colocar` cambia el tamaño de la ventana y la lleva otra vez a su cuadro, para que crezca hacia
   dentro. Como mucho mide lo que la pantalla; si no cabe, el contenido se desplaza.

Si se pide otra vez mientras se coloca, `PEDIDAS` lo nota y se empieza de nuevo con los datos buenos.

Las dos ventanas de la aplicación llevan los mismos argumentos para el motor web, `MOTOR`. Con ellos
comparten proceso y dibujan sin la tarjeta gráfica. **Tienen que ser iguales**: con otros distintos,
WebView2 no abre la ventana.

## De la tecla a la barra

1. La sesión guarda las palabras cada 10 segundos, como hasta ahora, y envía el aviso `guardado`.
2. El widget lo oye y pide `objetivos_del_widget`.
3. `datos` lee sus objetivos y `nucleo` calcula la situación de cada uno.
4. `frases.ts` lo escribe y la barra crece hasta su sitio.

También se relee con el aviso `objetivos` (cuando cambia algo que no es escribir), al empezar o acabar
una sesión, al recibir el foco y una sola vez a medianoche. Nada pregunta en bucle.

## Empezar con un objetivo

`iniciar_objetivo` manda el encargo `IniciarObjetivo` al hilo de la sesión. Este lee el objetivo,
calcula lo que falta hoy (428 de cuota y 120 hechas dan 308) y acaba en el mismo `iniciar` que los
demás botones. Las opciones salen de la plantilla del objetivo o de las normales, y se añaden la
etiqueta y la aplicación por las que filtre: sin ellas, la sesión no contaría en él.

Al empezar, el proyecto y la plantilla del objetivo quedan elegidos: son los que enseña la vista de la
sesión la próxima vez.

## Conceptos de Rust que aparecen

- **`AtomicBool` y `Mutex` en un `static`**: un dato que ven todos los hilos. El primero vale para un sí
  o un no; el segundo, para lo demás, y hay que abrirlo para leerlo.
- **Pasar una función como dato**: `con_alto(|alto| ...)` abre el `Mutex`, hace lo que se le pide y lo
  cierra. Así nadie lo retiene mientras habla con una ventana, que podría bloquear las dos.
- **Transacción**: al guardar la lista se borra la anterior y se escribe la nueva dentro de una. Si algo
  falla a mitad, queda la de antes.
