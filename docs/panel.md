# Panel (v0.5.0 a v0.5.2)

Los calendarios, de la `v0.5.0`, y las gráficas, de la `v0.5.1`, en una sola zona de tarjetas. Aquí se explica cómo está hecho; las reglas están en
[`requisitos.md`](requisitos.md).

## Quién hace qué

| Dónde | Qué hace |
| --- | --- |
| `crates/nucleo/src/intensidad.rs` | El nivel de un valor, de 0 a 4, y cómo se combinan varias medidas |
| `crates/datos/migraciones/020_panel.sql` | Los calendarios, lo que mide cada uno, sus etiquetas y los dos de partida |
| `crates/datos/migraciones/021_tarjetas_del_panel.sql` | El tamaño de cada calendario y los datos que enseña |
| `crates/datos/src/panel.rs` | Los filtros, lo hecho en cada día, el nivel de cada día y el detalle de los elegidos |
| `crates/datos/src/calendarios.rs` | Guardar y leer calendarios |
| `crates/datos/src/tarjetas.rs` | Lo común a calendarios y gráficas: ordenar, cambiar de tamaño, borrar y recuperar |
| `crates/datos/src/totales.rs` | Los datos de una semana, un mes o un año: totales, media, mejor día y listas |
| `crates/datos/migraciones/022_graficas.sql` | Las gráficas, sus etiquetas, las cuatro de partida y el filtro de fechas |
| `crates/datos/migraciones/023_varias_medidas.sql` | Varias medidas por gráfica, la dispersión y el orden común |
| `crates/datos/src/graficas.rs` | Guardar y leer gráficas, y qué se puede combinar |
| `crates/datos/src/series_de_grafica.rs` | Las cifras de una gráfica: agrupar, filtrar y calcular. También las sesiones de un elemento |
| `src-tauri/src/ordenes/panel.rs` y `graficas.rs` | Lo que puede pedir la interfaz |
| `interfaz/src/app/principal/panel/` | El apartado |
| `interfaz/src/app/principal/campos/detalle-sesion.ts` | Todo lo de una sesión. Lo usan el panel y el historial |

En la carpeta de la interfaz:

| Archivo | Qué hace |
| --- | --- |
| `panel.ts` | Lee los datos, pinta la cuadrícula y reparte a los demás |
| `nueva-tarjeta.ts` | El botón «Nueva tarjeta», que pregunta si un calendario o una gráfica |
| `calendario-panel.ts` | Una tarjeta: pide sus días, los pinta y atiende al elegirlos |
| `cuadricula-dias.ts` | La semana y el año. El mes es `app-mes`, el de toda la aplicación, con `enCuadros` |
| `tamanos.ts` | Cuánto mide el cuadrado de un día y dónde van los datos, según el sitio que haya |
| `lista-de-tarjetas.ts` | Los calendarios y las gráficas en una sola lista, y lo que se hace con cualquiera: crear, configurar, duplicar, borrar, mover y estirar |
| `asa-tarjeta.ts`, `botones-tarjeta.ts` y `tiradores-tarjeta.ts` | El asa, los botones y los bordes de una tarjeta, con `tarjetas.css` para la cuadrícula |
| `mover-tarjeta.ts` y `estirar-tarjeta.ts` | Llevar una tarjeta a otro sitio y cambiar su tamaño con el ratón |
| `casar.ts` | Si un calendario o una gráfica se ve con los filtros puestos |
| `barra-filtros.ts` | La barra: guarda lo elegido como borrador hasta que se aplica, y lo limpia |
| `filtro-fechas.ts` | Las fechas de las gráficas |
| `elegir-datos.ts` | Las casillas de los datos, ordenar los elegidos y leerlos. Sirve para cualquier elemento del panel |
| `resumir.ts` y `datos-de-tramo.ts` | Escribir los datos elegidos y enseñar los que caben. También para cualquiera |
| `formulario-calendario.ts` y `leer-calendario.ts` | Configurar uno, y convertir lo rellenado en una ficha |
| `filtros-panel.ts` | Proyecto, plantilla y etiquetas. Está en la barra y en los filtros propios de un calendario o una gráfica |
| `detalle-dias.ts` | Los totales y las sesiones de los días elegidos |
| `seleccion.ts` | Los días elegidos, los mismos en todos los calendarios |
| `tramos.ts` | Qué días entran en una semana, un mes o un año, y qué hace cada flecha |
| `frases-del-panel.ts` | Lo que se lee de un día y el color de cada nivel |

Y en `graficas/`:

| Archivo | Qué hace |
| --- | --- |
| `grafica-panel.ts` | Una tarjeta: pide sus datos y los enseña dibujados, en tabla o como una cifra. Recuerda qué elemento se ha pulsado |
| `dibujo.ts` | De los datos a lo que pide ECharts: ejes, escalas, colores, barras, líneas, puntos y el globo. No carga ECharts |
| `lienzo.ts` | Donde se pinta. Repinta al cambiar los datos, el tamaño o el tema, y dice qué elemento se pulsa |
| `circular.ts` | El anillo: sus partes, «Otros», el color de cada una y cuál se ha pulsado |
| `mapa-calor.ts` | Los cuadros de cada día y hora, y el color según la mejor |
| `motor.ts` | ECharts, solo con lo que se usa: barras, líneas, dispersión, circular, mapa de calor, ejes y globo |
| `tabla-grafica.ts` | Las cifras en una tabla, una columna por medida. Con un elemento elegido, su fila y sus sesiones |
| `combinaciones.ts` | Qué se puede elegir junto con qué. Son las reglas de `comprobar`, en `graficas.rs` |
| `formulario-grafica.ts` | Configurar una |
| `frases-de-graficas.ts` | Las unidades, los nombres de cada barra y las fechas |

La línea de tiempo y las barras de una sesión están en `interfaz/src/app/principal/campos/reparto.ts`. Salen
donde se ve el detalle de una sesión y en el resumen al finalizar.

## De la sesión a la línea de tiempo

1. `bloques_de_sesion`, en `crates/datos/src/historial.rs`, lee las pausas y los cambios de programa que la
   sesión ya guardaba. Por eso vale para las antiguas.
2. Los convierte en bloques seguidos y sin huecos: principio, final, si se trabajaba y con qué programa.
3. El reparto por programa es la suma de esos mismos bloques: la línea y las barras no pueden decir cosas distintas.
4. `reparto.ts` da a cada bloque un ancho según sus segundos, y un color según el programa.

## De la tecla al color

1. La sesión guarda lo escrito cada 10 segundos en `registro_palabras` y envía el aviso `guardado`.
2. `panel.ts` lo oye, solo si el apartado está abierto, y espera 15 segundos por si llegan más.
3. Sube `version`, y cada calendario pide `dias_de_calendario` con su ficha, los filtros de la barra
   y los días que tiene a la vista.
4. `panel.rs` suma lo hecho en cada día. SQLite hace las cuentas.
5. `intensidad.rs` pone un nivel a cada medida y las combina.
6. `fondoDe` convierte el nivel en un color: `--heat-0` a `--heat-4`, o el propio mezclado con el de
   la tarjeta.

No se guarda ningún total. Si corriges una sesión antigua, el calendario cambia solo.

## De la tecla a la barra

Los pasos 1 y 2 son los mismos. Después:

1. Al subir `version`, cada gráfica pide `serie_de_grafica` con su ficha, los filtros, las fechas y los
   días elegidos.
2. `series_de_grafica.rs` devuelve un punto por grupo, con un valor por medida, los totales y las fechas que ha usado.
3. `dibujo.ts` lo convierte en lo que pide ECharts, con los colores de `tema.css`.
4. ECharts reconoce cada barra por su clave y la lleva del valor que tenía al nuevo.
5. Al pulsar una, `lienzo.ts` busca a qué punto corresponde y `grafica-panel.ts` pide
   `elemento_de_grafica` con su clave. Vuelven sus sesiones, con las mismas medidas, y lo añadido a mano.

## Decisiones que conviene conocer

- **El calendario pide con la ficha, no con su número.** Así, al configurarlo, la misma orden sirve
  para verlo antes de guardar. Con una ficha que no vale, se queda lo anterior y sale el motivo.
- **Los días se atienden desde la caja que los contiene,** que los reconoce por `data-dia`. Es un solo
  código para la semana, el mes y el año, y evita cientos de escuchas.
- **Al arrastrar, el detalle espera 120 ms** sin cambios antes de pedirse. Las sesiones se pintan de 20
  en 20, porque en un año puede haber cientos.
- **Las respuestas se numeran.** Si se cambia deprisa de mes, la que llega tarde se descarta.
- **El número del día es negro o blanco** según la claridad del color, con `lch(from …)`. Así se lee con
  cualquier color propio. La primera versión ponía el color debajo del número.
- **El tamaño no cambia lo que se pide.** Al estirar o mover una tarjeta no se vuelve a leer nada:
  `loQueCuenta` solo avisa si cambia algo de la ficha que afecte a las cifras. En una gráfica, tampoco
  al cambiar su nombre o los colores y las formas de sus medidas.
- **Cuántas columnas y filas ocupa cada tamaño** lo dice `tarjetas.css`, que lo cambia con el ancho de la
  ventana. `estirar-tarjeta.ts` lo lee de ahí, para no tenerlo en dos sitios.
- **Los datos se colocan en su orden,** y el que no cabe deja su hueco a los siguientes. Al cambiar el
  tamaño se vuelven a probar todos.
- **El orden de los datos es el de las casillas en la página:** `FormData` las da así, y por eso no hay
  que guardarlo aparte mientras se configura.
- **Un campo propio se apunta al acabar la sesión,** así que cuenta en el día en que empezó.
- **Un calendario que solo mide un objetivo** se oculta según lo que cuente ese objetivo. El que se está
  configurando se ve siempre.
- **Lo de hoy con los datos ofuscados** se tapa en la línea, en la semana y en el detalle. El color del
  día se ve: no dice la cifra.
- **ECharts va aparte,** en un trozo de 545 kB que `@defer` carga cuando hay una gráfica a la vista. El
  widget no lo lleva.
- **El detalle de los días elegidos va debajo de toda la zona:** los calendarios pueden estar en cualquier
  sitio.
- **Un calendario y una gráfica pueden tener el mismo número,** porque son de tablas distintas. Por eso la
  interfaz usa una clave, «calendario-1», y las órdenes reciben la clase y el número.
- **Una escala por unidad.** `escalasDe` junta las medidas que se cuentan igual. Si alguna baja de cero, como
  el avance, `conElMismoCero` estira las demás para que el cero quede a la misma altura.
- **Se pulsa en la columna entera** porque `lienzo.ts` escucha en todo el dibujo y no en las barras: un día con
  poco tendría una barra imposible de acertar.
- **Lo elegido se guarda por su clave,** no por su sitio. Si llegan datos nuevos, sigue siendo el mismo día. Si
  ya no está, se vuelve a la tabla entera.
- **Dos medidas no pueden ser iguales.** El formulario apaga lo que ya lleva otra, y `ajustar` lo arregla si un
  cambio las deja repetidas: por ejemplo, al pasar a horas, que no admiten acumulado.
- **El globo se hace con elementos, no con HTML escrito:** lleva nombres que pone el usuario.
- **«Ver en tabla» no se guarda:** es para mirar un momento. Para tenerla siempre así está el tipo «Tabla».
- **El formulario de una gráfica lleva lo rellenado en una señal,** y no lo lee de la página como el de
  los calendarios: lo que se puede elegir en un desplegable depende de los demás.
- **Una gráfica que mide un campo propio** es del proyecto de ese campo, y se oculta con los demás.

## Cómo se ha comprobado

- Rust: la sesión que cruza la medianoche, cada filtro, que la suma de los días coincide con el
  historial, y que cinco años de datos se leen en menos de dos segundos.
- Angular: `panel.spec.ts` y `graficas/graficas.spec.ts`.
- Pantalla: `pruebas-app/vista/graficas.mjs`, con todos los tipos, con varias medidas, pulsando un elemento y
  con ECharts de verdad, y
  `pruebas-app/vista/panel.mjs`, con ratón y teclado, en claro, en oscuro y en la ventana
  más pequeña. También los nueve tamaños en las tres vistas.
- Aplicación real: `pruebas-app/real/panel.mjs` y `graficas.mjs`, y `memoria.mjs` para el consumo: con
  las gráficas a la vista y una sesión activa, 129 MB como mucho y 0,01 % de CPU.
