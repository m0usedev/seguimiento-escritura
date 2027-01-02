# Panel (v0.5.0 y v0.5.1)

Los calendarios, de la `v0.5.0`, y las gráficas, de la `v0.5.1`. Aquí se explica cómo está hecho; las reglas están en
[`requisitos.md`](requisitos.md).

## Quién hace qué

| Dónde | Qué hace |
| --- | --- |
| `crates/nucleo/src/intensidad.rs` | El nivel de un valor, de 0 a 4, y cómo se combinan varias medidas |
| `crates/datos/migraciones/020_panel.sql` | Los calendarios, lo que mide cada uno, sus etiquetas y los dos de partida |
| `crates/datos/migraciones/021_tarjetas_del_panel.sql` | El tamaño de cada calendario y los datos que enseña |
| `crates/datos/src/panel.rs` | Los filtros, lo hecho en cada día, el nivel de cada día y el detalle de los elegidos |
| `crates/datos/src/calendarios.rs` | Guardar, ordenar, cambiar de tamaño, borrar y recuperar calendarios |
| `crates/datos/src/totales.rs` | Los datos de una semana, un mes o un año: totales, media, mejor día y listas |
| `crates/datos/migraciones/022_graficas.sql` | Las gráficas, sus etiquetas, las cuatro de partida y el filtro de fechas |
| `crates/datos/src/graficas.rs` | Guardar, ordenar, cambiar de tamaño, borrar y recuperar gráficas, y qué se puede combinar |
| `crates/datos/src/series_de_grafica.rs` | Las cifras de una gráfica: agrupar, filtrar y calcular |
| `src-tauri/src/ordenes/panel.rs` y `graficas.rs` | Lo que puede pedir la interfaz |
| `interfaz/src/app/principal/panel/` | El apartado |
| `interfaz/src/app/principal/campos/detalle-sesion.ts` | Todo lo de una sesión. Lo usan el panel y el historial |

En la carpeta de la interfaz:

| Archivo | Qué hace |
| --- | --- |
| `panel.ts` | Lee los datos, guarda los cambios y reparte a los demás |
| `calendario-panel.ts` | Una tarjeta: pide sus días, los pinta y atiende al elegirlos |
| `cuadricula-dias.ts` | La semana y el año. El mes es `app-mes`, el de toda la aplicación, con `enCuadros` |
| `tamanos.ts` | Cuánto mide el cuadrado de un día y dónde van los datos, según el sitio que haya |
| `lista-de-tarjetas.ts` | Lo que se hace con cualquier tarjeta: crear, configurar, duplicar, borrar, mover y estirar |
| `asa-tarjeta.ts`, `botones-tarjeta.ts` y `tiradores-tarjeta.ts` | El asa, los botones y los bordes de una tarjeta, con `tarjetas.css` para la cuadrícula |
| `mover-tarjeta.ts` y `estirar-tarjeta.ts` | Llevar una tarjeta a otro sitio y cambiar su tamaño con el ratón |
| `casar.ts` | Si un calendario o una gráfica se ve con los filtros puestos |
| `filtro-fechas.ts` | Las fechas de las gráficas |
| `elegir-datos.ts` | Las casillas de los datos, ordenar los elegidos y leerlos. Sirve para cualquier elemento del panel |
| `resumir.ts` y `datos-de-tramo.ts` | Escribir los datos elegidos y enseñar los que caben. También para cualquiera |
| `formulario-calendario.ts` y `leer-calendario.ts` | Configurar uno, y convertir lo rellenado en una ficha |
| `filtros-panel.ts` | Proyecto, plantilla y etiquetas. Es la barra y también los filtros propios de un calendario |
| `detalle-dias.ts` | Los totales y las sesiones de los días elegidos |
| `seleccion.ts` | Los días elegidos, los mismos en todos los calendarios |
| `tramos.ts` | Qué días entran en una semana, un mes o un año, y qué hace cada flecha |
| `frases-del-panel.ts` | Lo que se lee de un día y el color de cada nivel |

Y en `graficas/`:

| Archivo | Qué hace |
| --- | --- |
| `graficas-panel.ts` | El apartado de las gráficas: su lista y su cabecera |
| `grafica-panel.ts` | Una tarjeta: pide sus datos y los enseña dibujados, en tabla o como una cifra |
| `dibujo.ts` | De los datos a lo que pide ECharts: ejes, colores, barras, líneas y el globo. No carga ECharts |
| `lienzo.ts` | Donde se pinta. Repinta al cambiar los datos, el tamaño o el tema |
| `motor.ts` | ECharts, solo con barras, líneas, ejes y globo |
| `tabla-grafica.ts` | Las cifras en una tabla |
| `combinaciones.ts` | Qué se puede elegir junto con qué. Son las reglas de `comprobar`, en `graficas.rs` |
| `formulario-grafica.ts` | Configurar una |
| `frases-de-graficas.ts` | Las unidades, los nombres de cada barra y las fechas |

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
2. `series_de_grafica.rs` devuelve un punto por barra, el total y las fechas que ha usado.
3. `dibujo.ts` lo convierte en lo que pide ECharts, con los colores de `tema.css`.
4. ECharts reconoce cada barra por su clave y la lleva del valor que tenía al nuevo.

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
  al cambiar su nombre o su color.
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
- **ECharts va aparte,** en un trozo de 535 kB que `@defer` carga cuando hay una gráfica a la vista. El
  widget no lo lleva.
- **El detalle de los días elegidos va entre los calendarios y las gráficas,** junto a donde se eligen.
- **El globo se hace con elementos, no con HTML escrito:** lleva nombres que pone el usuario.
- **«Ver en tabla» no se guarda:** es para mirar un momento. Para tenerla siempre así está el tipo «Tabla».
- **El formulario de una gráfica lleva lo rellenado en una señal,** y no lo lee de la página como el de
  los calendarios: lo que se puede elegir en un desplegable depende de los demás.
- **Una gráfica que mide un campo propio** es del proyecto de ese campo, y se oculta con los demás.

## Cómo se ha comprobado

- Rust: la sesión que cruza la medianoche, cada filtro, que la suma de los días coincide con el
  historial, y que cinco años de datos se leen en menos de dos segundos.
- Angular: `panel.spec.ts` y `graficas/graficas.spec.ts`.
- Pantalla: `pruebas-app/vista/graficas.mjs`, con todos los tipos y ECharts de verdad, y
  `pruebas-app/vista/panel.mjs`, con ratón y teclado, en claro, en oscuro y en la ventana
  más pequeña. También los nueve tamaños en las tres vistas.
- Aplicación real: `pruebas-app/real/panel.mjs` y `graficas.mjs`, y `memoria.mjs` para el consumo: con
  las gráficas a la vista y una sesión activa, 126 MB como mucho y 0,16 % de CPU.
