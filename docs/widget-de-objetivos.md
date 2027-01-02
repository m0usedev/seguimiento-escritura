# El widget: la pizarra (v0.5.3), los objetivos (v0.4.0), su calendario y sus datos (v0.4.1)

Aquí se explica cómo está hecho; las reglas están en
[`requisitos.md`](requisitos.md).

## Quién hace qué

| Dónde | Qué hace |
| --- | --- |
| `crates/datos/migraciones/014_…` y `015_…` | La chincheta, y qué objetivos enseña el widget y en qué orden |
| `crates/datos/migraciones/024_…` y `025_…` | La pizarra, rellena con lo que ya enseñaba el widget, y adiós a la lista de antes |
| `crates/datos/src/pizarra.rs` | Lee, comprueba y guarda la pizarra, y qué se puede poner en ella |
| `crates/datos/migraciones/016_…` | El puesto del calendario entre los objetivos |
| `crates/datos/migraciones/017_…` | Qué datos enseña de cada objetivo |
| `crates/datos/src/datos_widget.rs` | Lee y guarda esos datos, y cuáles existen |
| `crates/datos/src/widgets.rs` | Lee y guarda su sitio y su chincheta |
| `crates/datos/src/objetivos.rs` | Los objetivos del widget, los de una sesión y con qué empezar uno |
| `crates/nucleo/src/plan.rs` | `para_una_sesion`: cuánto pedir a la sesión que empieza |
| `src-tauri/src/widget.rs` | La ventana: crearla, traerla, quitarla y cambiar su ancho y su alto |
| `src-tauri/src/colocacion.rs` | La lleva a su cuadro, también cuando crece |
| `src-tauri/src/ordenes/widget.rs` | Lo que puede pedir la interfaz |
| `interfaz/src/app/widget/widget.ts` | La cabecera, las pestañas y cuánto mide |
| `interfaz/src/app/pizarra/pizarra.ts` y `mover.ts` | Las cuentas de la pizarra: pesos, anchos y qué queda al mover algo. Sin Angular |
| `interfaz/src/app/pizarra/pizarra.service.ts` | La pide y la guarda |
| `interfaz/src/app/widget/tablero.ts` | La pestaña abierta, si se edita y los cambios |
| `interfaz/src/app/widget/arrastre.ts` | Mover con el ratón: qué hay debajo y qué pasará al soltar |
| `interfaz/src/app/widget/pagina.ts` | Una pestaña: columnas, grupos y paneles, y cuándo releer sus datos |
| `interfaz/src/app/widget/bandeja.ts`, `menu-mover.ts` y `tirador.ts` | Lo que se puede poner, el menú «⋯» y el borde que cambia el ancho |
| `interfaz/src/app/widget/vistas.ts` | `trasSesion`: cuándo cambia de pestaña sola |
| `interfaz/src/app/widget/panel-objetivo.ts` y `vista-sesion.ts` | El panel de un objetivo y el de la sesión |
| `interfaz/src/app/widget/calendario-pequeno.ts` | El mes, con lo que toca cada día y su detalle |
| `interfaz/src/app/objetivos/lineas.ts` | Qué se dice de un objetivo en un día. Lo comparten los dos calendarios |
| `interfaz/src/app/widget/marco.ts` y `marco.css` | Aparecer, desaparecer, chincheta, candado, opacidad y zoom |
| `interfaz/src/app/objetivos/orden-de-lista.ts` | Ordenar una lista arrastrando o con las flechas. Lo usan la de los datos y la del panel |
| `interfaz/src/app/objetivos/datos-widget.ts` | Qué datos hay, sus formas y cómo se escribe cada uno |
| `interfaz/src/app/principal/objetivos/datos-del-widget.ts` | El panel para elegirlos, en la tarjeta del objetivo |
| `interfaz/src/app/objetivos/objetivos-del-widget.service.ts` | Pide los objetivos del widget |
| `interfaz/src/app/principal/ajustes/ajustes-widget.ts` | El widget en los ajustes |
| `interfaz/src/app/principal/resumen/para-hoy.ts` | Lo que falta hoy, en el resumen |

La 014 dejaba tener varios widgets. Se probó así y se cambió de idea; como ya estaba aplicada, la 015
junta todos los objetivos en el único que queda.

## La pizarra

**Cómo se guarda.** Un widget tiene páginas, las pestañas; cada página, grupos, con su columna y su orden;
y cada grupo, paneles. Un panel suelto es un grupo de uno, así que no hay dos casos. La interfaz recibe y
devuelve la pizarra entera: guardar borra lo anterior y lo escribe otra vez en una transacción.

**Los números.** Lo que llega de la base de datos no trae `id`. Los pone `numerar`, en la interfaz, y al
releer conserva los que había: así Angular mueve cada panel en vez de crearlo de nuevo.

**Lo oculto.** Un objetivo archivado llega con `oculto`. No se pinta ni cuenta para el ancho, pero viaja de
vuelta al guardar: si no, se perdería su sitio.

**El ancho.** `pesoDe` dice cuántos paneles lleva de lado una columna y `anchoPara`, el menor ancho en el
que caben. Al mover algo se usa ese ancho si es mayor, y nunca se baja de él al estirar. La ventana la
cambia `ensanchar`, en `widget.rs`, al guardar.

**De soltar un panel a la base de datos:**

1. El asa llama a `Arrastre.coger`. Mientras se mueve el ratón, mira qué hay debajo y deja en `viaje` el
   destino, la raya y el texto de la etiqueta.
2. Al soltar, `Tablero.llevar` pide a `mover` la pizarra nueva. `mover` no cambia la que recibe: devuelve
   otra, o la misma si no tiene sentido.
3. `PizarraService.guardar` la enseña ya y la manda con `guardar_pizarra`, de una en una. Si falla, relee
   la que vale.

El teclado y el menú «⋯» acaban en el mismo `llevar`.

**Editar desde los ajustes.** `editar_widget` muestra el widget, lo apunta en `EDITAR` y avisa. La página lo
recoge con `recoger_edicion_del_widget`, también si se acaba de crear y no llegó a oír el aviso.

## Qué pestaña se ve

Cada vez que la sesión cambia, `trasSesion` compara cómo estaba y cómo está: si acaba de empezar o de
cumplir la meta, se abre la pestaña de su panel; si acaba de terminar, se vuelve a la de antes, salvo que se
haya pulsado otra entretanto. Si al empezar no hay panel de sesión, `ensenar_sesion`, en Rust, abre la
aplicación.

Cada pestaña se crea al enseñarla y se destruye al dejarla. Por eso los objetivos solo se piden mientras
se ven, y el marcador se calcula fuera, en `widget.ts`: también lo usa la pestaña.

Los componentes no separan sus estilos (`ViewEncapsulation.None`) porque comparten los botones y los textos
de `marco.css`. A cambio, las clases de uno valen en los otros: no repitas nombres.

## Cómo cambia de alto

1. `ResizeObserver` avisa cuando el contenido ocupa otra cosa. `widget.ts` le suma la cabecera y las
   pestañas y lo manda con `medir_widget`.
2. `medir`, en `widget.rs`, lo guarda en `MEDIDA`, junto al ancho.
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

Es un panel más de la pizarra.

**Cómo llega el mes:**

1. `pagina.ts` sube `version` cuando hay que leerlo otra vez. Si cambia un objetivo, se recibe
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
aparte de la pizarra, que se borra y se vuelve a escribir en cada cambio: así lo elegido no
se pierde al quitar el objetivo del widget. Sin filas, solo se ve la barra. Uno nuevo empieza con lo que
lleva y lo de hoy, que es lo que se enseñaba antes; por eso la 017 se lo pone también a los que ya había.

**Del lápiz al widget:**

1. El lápiz manda `editar` con `Edicion::ObjetivoEnWidget`, igual que al abrir un objetivo.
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
- **Pasar una función como dato**: `con_medida(|medida| ...)` abre el `Mutex`, hace lo que se le pide y lo
  cierra. Así nadie lo retiene mientras habla con una ventana, que podría bloquear las dos.
- **`#[serde(tag = "tipo")]`**: `Contenido` es un `enum` y viaja como un objeto con su `tipo`. Cada variante
  lleva solo lo suyo: un objetivo, su número; la sesión, nada.
- **`#[serde(flatten)]`**: mete los campos de una estructura dentro de otra. Un panel viaja como su contenido
  más `oculto`, sin un nivel de más.
- **Transacción**: al guardar la pizarra se borra la anterior y se escribe la nueva dentro de una. Si algo
  falla a mitad, queda la de antes.
