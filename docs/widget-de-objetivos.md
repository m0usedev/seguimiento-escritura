# El widget con objetivos y sesión (v0.4.0) con su calendario y sus datos (v0.4.1)

Tercera y cuarta entregas de la fase 3. Aquí se explica cómo está hecho; las reglas están en
[`requisitos.md`](requisitos.md).

## Quién hace qué

| Dónde | Qué hace |
| --- | --- |
| `crates/datos/migraciones/014_…` y `015_…` | La chincheta, y qué objetivos enseña el widget y en qué orden |
| `crates/datos/migraciones/016_…` | El puesto del calendario entre los objetivos |
| `crates/datos/migraciones/017_…` | Qué datos enseña de cada objetivo |
| `crates/datos/src/datos_widget.rs` | Lee y guarda esos datos, y cuáles existen |
| `crates/datos/src/widgets.rs` | Lee y guarda su sitio, su chincheta y su lista de elementos: objetivos y calendario |
| `crates/datos/src/objetivos.rs` | Los objetivos del widget, los de una sesión y con qué empezar uno |
| `crates/nucleo/src/plan.rs` | `para_una_sesion`: cuánto pedir a la sesión que empieza |
| `src-tauri/src/widget.rs` | La ventana: crearla, traerla, quitarla y cambiar su alto |
| `src-tauri/src/colocacion.rs` | La lleva a su cuadro, también cuando crece |
| `src-tauri/src/ordenes/widget.rs` | Lo que puede pedir la interfaz |
| `interfaz/src/app/widget/widget.ts` | La cabecera, las pestañas y qué vista se ve |
| `interfaz/src/app/widget/vistas.ts` | `vistaTras`: cuándo cambia de vista sola |
| `interfaz/src/app/widget/vista-objetivos.ts` y `vista-sesion.ts` | Cada una de las vistas |
| `interfaz/src/app/widget/calendario-pequeno.ts` | El mes, con lo que toca cada día y su detalle |
| `interfaz/src/app/objetivos/lineas.ts` | Qué se dice de un objetivo en un día. Lo comparten los dos calendarios |
| `interfaz/src/app/widget/marco.ts` y `marco.css` | Aparecer, desaparecer, chincheta, candado, opacidad y zoom |
| `interfaz/src/app/objetivos/elegir-objetivos.ts` | La lista para elegirlos y ordenarlos, en el widget y en los ajustes |
| `interfaz/src/app/objetivos/orden-de-lista.ts` | Ordenar una lista arrastrando o con las flechas. Lo usan esa y la de los datos |
| `interfaz/src/app/objetivos/datos-widget.ts` | Qué datos hay, sus formas y cómo se escribe cada uno |
| `interfaz/src/app/principal/objetivos/datos-del-widget.ts` | El panel para elegirlos, en la tarjeta del objetivo |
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
4. `datos-widget.ts` escribe los datos elegidos y la barra crece hasta su sitio.

También se relee con el aviso `objetivos` (cuando cambia algo que no es escribir), al empezar o acabar
una sesión, al recibir el foco y una sola vez a medianoche. Nada pregunta en bucle.

## El calendario

**Cómo se guarda.** `widget.orden_calendario` y `widget_objetivo.orden` comparten numeración: con las
barras en el 1 y el 3, el calendario va en el 2. Vacío, no se enseña. En Rust cada pieza es un
`Elemento`; a la interfaz le llega como un número, el del objetivo, o vacío si es el calendario.

`objetivos_del_widget` devuelve las barras y cuántas van delante del calendario. Se cuentan solo las
que se ven, así que una archivada no lo descoloca.

**Cómo llega el mes:**

1. `vista-objetivos.ts` sube `version` cuando hay que leerlo otra vez. Si cambia un objetivo, se recibe
   el foco, empieza o acaba una sesión o llega la medianoche, en el momento. Si solo se ha escrito, como
   mucho cada 15 segundos: leer un mes recorre todo el historial.
2. `calendario-pequeno.ts` pide el mes con `calendario_de_todos` y los nombres con `listar_objetivos`.
3. `linea` junta cada objetivo con cada día, y `enFilas` escribe el detalle.

Los números del mes se pintan sin esperar a los datos. Si se pasa de mes antes de que lleguen, los del
anterior se descartan. Sin el calendario puesto, el componente no existe y no se lee nada.

**Abrir un día.** Usa el mismo encargo que abrir un objetivo: `editar` guarda un `Edicion::Dia` con la
fecha, abre la ventana y esta lo recoge, también recién abierta. `objetivos.ts` quita el filtro, pone el
calendario si estaba oculto y llama a su `verDia`, que lee el mes, elige el día y baja hasta su detalle.

**Por qué no es `app-mes`.** Aquel lleva botones e iconos de spartan, que el widget no carga para no
gastar memoria. Se comparten los cálculos (`lineas.ts`, `formato.ts` y `movimiento/flechas.ts`), no el
componente.

El mes ocupa solo las semanas que tiene, así que el widget cambia de alto al pasar a uno más largo o más
corto. Se probó a reservar siempre seis, para que las flechas no se movieran debajo del ratón, y se
descartó: dejaba un hueco vacío casi todos los meses.

## Los datos de cada objetivo

**Cómo se guardan.** `objetivo_dato_widget` tiene una fila por dato elegido, con su forma y su orden. Va
aparte de `widget_objetivo`, que se borra y se vuelve a escribir al cambiar la lista: así lo elegido no
se pierde al quitar el objetivo del widget. Sin filas, solo se ve la barra. Uno nuevo empieza con lo que
lleva y lo de hoy, que es lo que se enseñaba antes; por eso la 017 se lo pone también a los que ya había.

**Del lápiz al widget:**

1. El lápiz manda `editar` con `Edicion::ObjetivoEnWidget`, igual que al abrir un objetivo. En los
   ajustes hace lo mismo, aunque ya se esté en la ventana.
2. `objetivos.ts` abre el panel `widget` en su tarjeta y baja hasta ella. «Editar widget», en la propia
   tarjeta, lo abre sin encargo.
3. Cada cambio se guarda al momento con `elegir_datos_del_widget`, de uno en uno.
4. El núcleo emite `objetivos`, y el widget vuelve a leer y a escribir.

**Las frases** salen de lo que `nucleo` ya calculaba: no se lee nada más. Las escribe `escribirDato`, que
devuelve vacío si ahora no hay nada que decir, como la fecha de un objetivo sin plazo. El panel usa la
misma función para el ejemplo de cada fila.

**Para añadir un dato** hay que ponerlo en `DATOS` (Rust) y en `FORMAS`, `escribirDato` y los textos de
`datosDelWidget` (TypeScript). Rust no acepta uno que no esté en su lista.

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
- **`#[serde(from, into)]`**: `Elemento` viaja como otro tipo, un número que puede faltar. Las dos
  conversiones son los `impl From`, y así dentro de Rust nadie tiene que recordar qué significa vacío.
- **`let … else`**: saca el número de un `Objetivo(id)` y, si no lo es, hace otra cosa y sigue con el
  siguiente.
- **Transacción**: al guardar la lista se borra la anterior y se escribe la nueva dentro de una. Si algo
  falla a mitad, queda la de antes.
