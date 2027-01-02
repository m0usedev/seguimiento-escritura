# DESIGN.md

Reglas de interfaz, experiencia de uso, recompensas y sonido de Seguimiento de escritura. Se aplican a toda ventana, componente, gráfica y widget.

`docs/requisitos.md` manda sobre qué hace la aplicación; este documento, sobre cómo se ve, se siente y suena. Si se contradicen, pregunta antes de seguir.

Hay dos demos de referencia. Ábrelas en el navegador y lee su código antes de programar algo parecido:

- `docs/demo-recompensas.html`: hitos, objetivo cumplido, recuento y sello.
- `docs/demo-movimiento.html`: pestañas, tarjetas que se arrastran, calendario, listas, desplegables y avisos. Tiene cámara lenta para ver cada transición.

## 1. Filosofía: calma al escribir, recompensa al cumplir

La aplicación tiene dos ritmos y nunca los mezcla.

| Momento | Ritmo | Qué se permite |
| --- | --- | --- |
| Escribiendo | Calma | La cifra sube y la barra avanza. Una tarjeta pequeña en cada logro |
| Usando la aplicación | Tacto | Botones con peso, respuestas inmediatas, sonidos cortos |
| Cumplir un objetivo | Premio | Un estallido de menos de un segundo |
| Finalizar una sesión | Premio | El recuento: el momento más cuidado de la aplicación |

Principios, por orden de importancia:

1. **No romper la escritura.** Durante una sesión nada tapa otro programa, quita el foco ni pide respuesta. Excepciones: las alarmas que el usuario ha activado, el aviso de inactividad y los logros, que son pequeños, van a una esquina, no quitan el foco y se pueden apagar.
2. **Todo responde al instante.** Cada pulsación se nota en menos de 100 ms, aunque el resultado tarde más.
3. **El premio es proporcional.** Pequeño y frecuente en lo pequeño; grande y raro en lo importante. Si todo celebra, nada celebra.
4. **Se premia el trabajo real:** avance, tiempo y constancia. Nunca pulsar teclas, abrir la aplicación ni pasar rato en ella.
5. **Motivar sin castigar.** Un día sin escribir no resta, no se pinta en rojo y no suena. Los días libres no rompen la racha.
6. **Primero el resumen, luego el detalle.** Una acción principal por apartado; lo avanzado aparece al pedirlo.
7. **Estado siempre visible.** Contando, en pausa o parada, y por qué.
8. **Ligereza.** Un efecto que gaste en reposo no entra, por bonito que sea.

## 2. Componentes

| Pieza | Se usa |
| --- | --- |
| Componentes de la ventana principal | **spartan/ui** (estilo shadcn/ui para Angular) con Tailwind CSS 4 |
| Iconos | Lucide, con `@ng-icons/lucide` |
| Gráficas | **ECharts**, cargado con `@defer` y solo con los tipos usados |
| Calendarios | Componente propio con CSS Grid |
| Widget | HTML, CSS y SVG propios. Sin spartan, Tailwind ni ECharts |
| Animaciones y sonido | Lo que ya trae el navegador: CSS, Web Animations y Web Audio. Sin librerías |

Reglas:

- Antes de crear un componente, comprueba si spartan/ui lo tiene.
- El código que genera spartan va en `interfaz/src/app/ui/` y es nuestro: se puede cambiar.
- El generador `@spartan-ng/cli` se instala para generar y se desinstala después. Arrastra más de 100 MB de herramientas que no hacen falta en el repositorio.
- No uses el componente de gráficas de spartan/ui. Se apoya en una versión de TanStack Charts anterior a la 1.0, y los requisitos ya fijan ECharts.
- Los desplegables son el `<select>` del navegador con `appearance: base-select`, en `interfaz/src/desplegable.css`. Con un WebView2 que no lo admita se ven las opciones de Windows.
- Para elegir entre muchas cosas, `app-selector-fichas`: buscador, fichas con ✕ y, si hace falta, crear al vuelo. Lo usan las etiquetas y las plantillas de un proyecto nuevo. Es propio porque el de spartan/ui trae capas flotantes y formularios que no usamos. Baja y suena como los desplegables.
- **Nada empieza transparente del todo al abrirse una ventana.** Si no ve contenido, el navegador retiene medio segundo el primer dibujo. Se empieza con opacidad 0,01.
- **El widget no puede engordar.** La hoja de Tailwind solo la carga la ventana principal. Compara «Initial total» de `npm run build` antes y después: no debe crecer por culpa de los componentes.
- Colores, tamaños y radios salen de las variables de la sección 4, nunca escritos a mano.

## 3. Organización de la ventana principal

Barra lateral con icono y texto, y una barra de sesión fija arriba, visible en todos los apartados: estado, proyecto, tiempo, palabras y los botones de empezar, pausar y finalizar.

| Apartado | Pregunta que responde |
| --- | --- |
| Panel (el que se abre primero) | ¿Cómo voy? Calendarios y gráficas en una sola zona, mezclados como se quiera |
| Objetivos | ¿Cuánto me toca y llego a tiempo? |
| Sesiones | ¿Qué he hecho? Historial y plantillas |
| Proyectos | ¿Qué estoy escribiendo? |
| Papelera | ¿Puedo recuperar lo que he borrado? |
| Ajustes | Aplicaciones, aspecto, widget, logros y metas, sonido y movimiento, arranque, papelera y copias |

- Al pie de la barra lateral, separados de los apartados, un botón silencia todo y otro muestra u oculta el widget.
- La ventana se abre a 1200 x 840, o a lo que quepa en la pantalla. Tamaño mínimo: 600 x 440. Por debajo de 760 px, la barra lateral se queda en iconos con su nombre al pasar el ratón.
- Objetivos va en dos columnas: el calendario fijo a la izquierda y la lista a la derecha. Con menos de 840 px para el contenido, el calendario va encima.
- Apartado vacío: una frase que explica qué aparecerá y el botón para empezar.
- Carga: si tarda menos de 300 ms no se muestra nada; si tarda más, un esqueleto con la forma del contenido.
- Error: qué ha pasado, si se ha perdido algo y qué hacer.
- «Deshacer» en lugar de «¿Seguro?». Lo borrado va a la papelera y el aviso con «Deshacer» dura 6 segundos. La confirmación se reserva para lo que no se puede recuperar.

## 4. Aspecto visual

### Colores

```css
:root {
  --background: #F7F9F9;
  --card: #FFFFFF;
  --foreground: #14191B;
  --muted-foreground: #566166;
  --border: #DFE5E6;
  --primary: #0F766E;
  --primary-foreground: #FFFFFF;
  --primary-low: #0A544E;      /* canto inferior de los botones */
  --prize: #C2410C;            /* solo para lo conseguido */

  --success: #15803D;
  --warning: #B45309;
  --destructive: #B91C1C;

  --chart-1: #0D9488;
  --chart-2: #EA580C;
  --chart-3: #7C3AED;
  --chart-4: #9D174D;
  --chart-5: #0C5A94;

  --heat-0: #E8EDED;
  --heat-1: #B5E3DC;
  --heat-2: #6CC5BA;
  --heat-3: #249A8D;
  --heat-4: #0B5F58;

  --radius: 10px;
  --radius-card: 16px;
}

.dark {
  --background: #0E1113;
  --card: #161A1D;
  --foreground: #EEF2F3;
  --muted-foreground: #9BA7AC;
  --border: #2A3135;
  --primary: #2DD4BF;
  --primary-foreground: #06201D;
  --primary-low: #138C7E;
  --prize: #FF9A62;

  --success: #4ADE80;
  --warning: #FBBF24;
  --destructive: #F87171;

  --chart-1: #0FA596;
  --chart-2: #E0662B;
  --chart-3: #9B7BF0;
  --chart-4: #C2255C;
  --chart-5: #1F78B4;

  --heat-0: #22282B;
  --heat-1: #12443F;
  --heat-2: #15716A;
  --heat-3: #1FA396;
  --heat-4: #5EEAD4;
}
```

- El color de premio aparece solo en algo conseguido: logro, objetivo cumplido, total del recuento y sello. Por eso llama la atención.
- Los colores de proyecto, objetivo y calendario los elige el usuario. Acompáñalos siempre del nombre y no escribas texto encima sin comprobar el contraste.
- Un calendario con color propio calcula sus cinco niveles mezclando ese color con el de la tarjeta (`color-mix`).
- Ningún significado depende solo del color: siempre va con icono o texto.
- El tema se elige en Ajustes, por separado para la ventana principal y el widget: claro, oscuro o como Windows. De fábrica, la ventana sigue a Windows y el widget es oscuro.

### Estados de un objetivo

| Estado | Color | Icono de Lucide |
| --- | --- | --- |
| Por delante | `--success` | `trending-up` |
| Al día | `--primary` | `check` |
| Con retraso | `--warning` | `clock` |
| En riesgo | `--destructive` | `triangle-alert` |
| Plazo agotado | `--muted-foreground` | `calendar-x` |
| Cumplido | `--prize` | `trophy` |
| Por empezar | `--muted-foreground` | `calendar-clock` |

- La barra tiene el color del objetivo y pasa al de premio al cumplirse. Una raya marca dónde se debería ir hoy. Al pasar del 100 %, la barra entera es lo hecho y la raya señala dónde estaba la meta.
- La barra es propia: la de spartan/ui no admite la raya ni pasar del 100 %.
- En los calendarios de objetivos, un día libre lleva una taza, o un paraguas si lo es para todos. La fecha límite, una bandera. Lo que toca, una diana, y su día va teñido con `--primary`.
- Cada objetivo lleva una letra además de su color, porque varios pueden compartirlo: la misma en su tarjeta, en los días y en el detalle. En un día solo salen los que tienen algo que decir, y al pulsar la letra se va a su tarjeta. Como un botón no puede llevar otro dentro, con el teclado se va desde el detalle.
- El trabajo de varios días juntos lleva unas capas. Lo que tocaba un día pasado y no se hizo, solo el contorno, discontinuo y apagado: informa, no riñe.
- Debajo del calendario, una leyenda dice qué es cada icono y, detrás, «Cómo se usa el calendario» despliega una lista. Está plegado hasta que se abre. Los nombres de los objetivos salen en el detalle del día.
- En el detalle de un día, cada objetivo se arrastra al calendario y tiene una ✕ que lo quita de ese día. Los quitados salen al final, con «Devolver».
- En los calendarios de objetivos, hoy lleva el número relleno y los días elegidos, el borde.
- Un mes se ve igual en todas partes: `app-mes`. También en los campos de fecha, que no usan el calendario de Windows. La excepción es el widget, que no puede cargar spartan/ui: tiene el suyo, en pequeño.
- En los calendarios del panel, cada día es un cuadrado del color de su nivel con el número dentro, en negro o en blanco: el que se lea mejor sobre ese color. En la vista de año no hay número. Hoy lleva el borde de `--foreground`, y lo elegido, un anillo de `--primary`.
- Las tarjetas del panel tienen tres anchos y tres altos, que se combinan. El cuadrado es el mayor que quepa dejando sitio a los datos, que van al lado o, si así los cuadrados quedan demasiado pequeños, debajo. Un dato que no cabe entero no se ve.
- Una tarjeta se mueve por su cabecera, que lleva un asa de puntos: levanta sombra, y las demás se apartan. Se estira desde la esquina o desde un borde: una silueta discontinua sigue al ratón y dice el tamaño, y la tarjeta salta al más cercano. Las dos cosas se hacen también con las flechas.
- Debajo de cada calendario del panel hay dos líneas fijas para lo que se dice del día señalado, y la leyenda de «Menos» a «Más». Nada se mueve al pasar de un día a otro. El nivel también se lee: «Nivel 3 de 4».
- Mientras se configura, una tarjeta del panel ocupa toda la fila, pero su calendario se ve del tamaño que va a tener. Si el año no cabe, se desliza, y se abre por el día de hoy.
- Lo que no se entienda a la primera lleva al lado un icono `info` que lo explica con un ejemplo. Sale con el ratón, con el teclado o al pulsar. El globo es un `popover` del navegador, que se coloca solo; el de spartan/ui necesita más código para lo mismo.

### Tipografía y forma

- Letra del sistema: `"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`. No se añaden fuentes, para no sumar memoria en el widget.
- Tamaños: 12 px (etiquetas), 14 px (texto), 20 px (títulos), 40 px (cifras importantes).
- Cifras con `font-variant-numeric: tabular-nums`.
- Espaciado en múltiplos de 4 px.
- Los botones tienen canto: 4 px de sombra sólida debajo. Al pulsar bajan esos 4 px y vuelven con rebote.
- Sin degradados, brillos, desenfoques ni fondos animados.

## 5. Recompensas

### Escala

| Nivel | Cuándo | Qué se ve | Duración | Sonido |
| --- | --- | --- | --- | --- |
| Toque | Pulsar un botón | El botón baja y rebota | 180 ms | Pulsar |
| Subida | Cambia el avance | La cifra rueda hasta el nuevo valor | 220 ms | Ninguno |
| Logro | Un hito (cada 100 palabras, configurable), una meta que no es la principal, lo de hoy en un objetivo, su meta o uno de serie | Una tarjeta en una esquina de la pantalla, sin papelitos | 5 s, configurable | Logro, más agudo cada vez |
| Premio | Se cumple la meta principal de una sesión | Bote mayor, barra en color de premio y papelitos | 2 s | Objetivo cumplido |
| Recuento | Se finaliza una sesión | La secuencia de abajo | 3 a 4 s | Recuento y sello |

- Un hito o un objetivo se premia una sola vez. Borrar palabras y volver a escribirlas no lo repite.
- Si coinciden varios logros, se apilan hasta tres y suena solo el primero. Los demás esperan un hueco. Si coinciden con el premio, suena solo el premio.
- Mientras se escribe, el widget solo celebra el premio. Lo demás son logros.
- **Tarjeta de un logro:** 300 x 64 px y 8 px entre una y otra, a 40 px de los bordes. Un icono en color de premio (bandera en un hito o una cifra redonda, marca en una meta, estrella en la meta de un objetivo, llama en una racha, diana en la concentración, trofeo en un récord, flecha que sube en lo que va mejor de lo normal y flecha de vuelta al regresar), qué se ha logrado y, debajo, cuánto y de qué. Cada línea se corta si no cabe. Con los datos ofuscados no lleva ninguna cifra.
- Entra y sale por el borde que tiene al lado. La más antigua queda junto a la esquina y, al irse, las demás ocupan su sitio.
- Lleva el tema, el tamaño y el movimiento reducido del widget.
- Los papelitos son 24, de 10 x 14 px, sin esquinas redondeadas ni cambios de tamaño: cada detalle de esos cuesta varios megas en el widget.
- Si la sesión se interrumpe al cumplir la meta, la ventana que da la noticia lleva un borde en color de premio hasta que se elige «Seguir» o «Finalizar». Es el widget o, si está quitado y así se ha elegido, la barra de sesión de la ventana principal.

### La racha

- Encima de la lista de «Objetivos», en una línea: una llama, los días que se llevan en negrita y, al lado, los mejores en texto de ayuda. Hay una de objetivos y otra de escritura.
- La llama va en color de premio y, con la racha a cero, en gris. Al romperse no se dice nada.
- El widget no la lleva.

### El recuento

Es el resumen que ya piden los requisitos al finalizar, contado paso a paso, de lo pequeño a lo importante:

1. Aparecen las líneas de una en una: escritas, borradas, minutos trabajados y, desde el segundo día, la racha de escritura. Cada cifra sube desde cero.
2. Cada línea empieza en un tono un poco más agudo que la anterior.
3. Pausa de unos 300 ms. Esa espera crea la expectación.
4. Sube el avance, la cifra más grande, en color de premio, y termina con un bote.
5. Si se ha cumplido el objetivo del día, un sello cae sobre el día de hoy en el calendario.

Reglas del recuento:

- Un clic, Intro o Escape lo completa al instante. Nunca obliga a esperar. (La demo no lo incluye; la aplicación sí debe hacerlo.)
- La sesión se guarda **antes** de empezar la animación.
- Los campos de la nota y del total real se pueden usar desde el primer momento.
- Sin objetivo cumplido, el recuento es igual de cuidado, pero sin sello ni reproches: «Sesión guardada. Quedan 120 para hoy».

### Movimiento

El movimiento explica qué ha pasado: de dónde viene algo, adónde va y qué ha cambiado. Si no explica nada, sobra.

| Situación | Cómo se mueve | Duración |
| --- | --- | --- |
| Cambiar de apartado | El actual se va rápido; el nuevo entra pieza a pieza, en la dirección de la pestaña | 130 ms y 520 ms, con 38 ms entre piezas |
| Indicador de la pestaña o del selector | Se estira hasta el destino y se recoge | 340 ms |
| Arrastrar una tarjeta | Sigue al puntero sin retraso y se inclina según la velocidad. Las demás le hacen sitio | 420 ms |
| Soltarla | Cae en su hueco con un rebote pequeño | 520 ms |
| Borrar, filtrar u ordenar una lista | Lo que sale se va por un lado; el resto se recoloca; lo nuevo llega después | 260 y 460 ms |
| Mostrar el widget | Se monta: la placa se abre, cada pieza llega desde su lado y encaja con un rebote, y al final el conjunto da un golpe pequeño | 820 ms, con 45 ms entre piezas. Se puede usar desde el principio |
| Quitar el widget | Las piezas se sueltan y la placa se pliega | 270 ms |
| Abrir un desplegable | Las opciones bajan desde el campo y la flecha da la vuelta | 240 ms |
| Abrir o cerrar algo que empuja lo de debajo, como un calendario o el plan | Crece hasta lo que mide, con los datos ya leídos, y se recoge al cerrar. Un solo movimiento: lo de debajo no se recoloca por su cuenta | 680 ms y 480 ms |
| Arrastrar un día | Una copia sigue al puntero, el hueco se señala y al soltarla cae en él. Sobre un botón de mes, se pasa de mes | 520 ms al caer |
| Mostrar u ocultar el calendario de los objetivos | La lista le hace sitio mientras aparece. Con la ventana estrecha, crece encima de ella | 680 ms y 480 ms |
| Cambiar de mes | El calendario se desliza en el sentido del tiempo | 460 ms |
| Cambiar datos de una gráfica | Las barras pasan de un valor a otro, sin volver a cero | 650 ms |
| Cambiar una cifra | Rodillos: solo giran los dígitos que cambian | 600 ms |
| Finalizar una sesión | La cifra vuela en arco hasta la pestaña «Sesiones» | 620 ms |

- Dos muelles para todo, escritos con `linear()`: uno firme, sin rebote visible, para desplazar; otro con rebote, para botones, interruptores y premios. Solo lo que se abre empujando lo de debajo usa otra curva, que arranca despacio: puede recorrer media pantalla.
- **La interfaz nunca espera a una animación.** Se puede pulsar otra cosa a mitad, y el movimiento sigue desde donde estaba.
- Al recolocar elementos se usa FLIP: medir, cambiar, volver a medir y animar la diferencia. En Angular, después de que se pinte el cambio (`afterNextRender`).
- Se animan `transform`, `opacity` y `clip-path`. La única excepción es el alto de un desplegable, con `grid-template-rows`.
- En un calendario, las flechas del teclado pasan de un día a otro.
- Todo lo que se arrastra se puede mover también con las flechas del teclado. Si al caer se suma a lo que hay, con Ctrl pulsado se elige el sitio y cae al soltar Ctrl: así no se queda en los sitios por los que pasa.
- Al arrastrar cerca del borde de lo que se desplaza, se desplaza solo.
- Nada se anima en bucle. Al terminar un efecto, sus elementos se eliminan.
- ECharts anima sus propias gráficas: usa `animationDurationUpdate: 650` y una curva sin rebote para que vaya acorde.
- En el widget, los datos se actualizan como mucho una vez por segundo. Una recompensa puede animarse durante su duración, y después el consumo vuelve a cero.
- Con `prefers-reduced-motion` o la opción «Reducir movimiento» de esa ventana, todo cambia de golpe y no hay papelitos ni botes.

## 6. Sonido

- Ajustes, por separado para la ventana principal y para el widget: sonido activado o no, volumen y los grupos de cada una. El widget tiene logros, premios y botones; la ventana, premios y botones.
- De fábrica, los logros y los premios están activados y los botones desactivados. El grupo de botones incluye pestañas, casillas, desplegables, barras de nivel, arrastrar, seleccionar días y borrar.
- Una casilla suena hacia arriba al marcarla y hacia abajo al desmarcarla. Un desplegable suena al abrirlo, al pasar por cada opción y al elegir. Una barra de nivel suena diez veces como mucho en todo su recorrido, cada vez más aguda.
- Un número suena al cambiarlo con sus flechas o con la rueda: más agudo si sube. La rueda solo actúa en el campo en el que se está, para no cambiar nada sin querer al bajar por la página.
- Al pasar el ratón por los días de un calendario suena una nota suave, más aguda cuanto más avanza la semana.
- En un calendario suena elegir un día, marcarlo o desmarcarlo como libre y pasar de mes. Al arrastrar un día suenan cogerlo, cada hueco por el que pasa y soltarlo.
- **Nunca** suena cada palabra ni cada tecla.
- Las alarmas de las metas mantienen su propio ajuste. Si una alarma y un premio coinciden, suena solo la alarma.
- Ningún sonido informa por sí solo: siempre hay algo en pantalla que dice lo mismo.
- Carácter: golpes cortos y cálidos, tipo madera o marimba. Notas de una escala pentatónica, para que cualquier combinación suene bien.
- Las recetas están en `SONIDOS`, dentro de cada demo. No se usan sonidos sacados de otros juegos.
- El audio se suspende cuando lleva dos segundos sin sonar.
- Los premios saltan con el foco en Obsidian, y el navegador puede bloquear un sonido si nadie ha pulsado en esa ventana. Compruébalo en Windows. Si falla, usa el mismo reproductor que las alarmas.

## 7. Gráficas

| Pregunta | Forma recomendada |
| --- | --- |
| ¿Cuánto llevo? | Cifra destacada |
| ¿Cuánto me falta? | Barra de progreso |
| ¿Cuánto cada día o semana? | Barras |
| ¿Cómo evoluciono? | Línea o área |
| ¿A qué hora rindo más? | Mapa de calor |
| ¿Cómo van varias medidas a la vez? | Barras, líneas y áreas superpuestas |
| ¿Hay relación entre dos medidas? | Dispersión |
| ¿Cómo se reparte el total? | Barras; circular solo si el usuario la elige |

- Hasta cuatro medidas superpuestas. Las que se cuentan igual comparten escala. La primera unidad va en el eje de la izquierda, la segunda en el de la derecha y las demás sin eje: su cifra sale al pasar el ratón. Con dos unidades o más, cada eje lleva su nombre encima.
- Todas las escalas empiezan en cero, a la misma altura. Que dos medidas de distinta unidad se crucen no significa nada: para ver si van juntas está la dispersión.
- El área va detrás de las barras, para no teñirlas, y las líneas delante.
- En la dispersión, la primera medida va a lo ancho y la segunda a lo alto, las dos con nombre y cuadrícula. Un punto por día, semana o mes, y sin los que no tienen nada.
- La circular es un anillo con el total en el centro. Los nombres y los porcentajes van al lado, en la leyenda, nunca encima del dibujo. Más de cinco partes se juntan en «Otros», que abre la tabla al pulsarla.
- En la circular, un proyecto lleva su color. Una plantilla o una aplicación reciben uno de `--chart-1` a `--chart-5` según su número, sin repetir ni parecerse al de un proyecto. «Otros» y lo que no es de nada van en gris.
- El mapa de calor lleva los días de la semana en filas y las horas en columnas, con `--heat-0` a `--heat-4` o el color propio mezclado con el fondo. Los cuatro niveles son cuartos de la mejor hora.
- Cada proyecto o aplicación conserva su color aunque cambien los filtros.
- Dos o más series llevan leyenda; una sola, no. La leyenda son los totales: una muestra con la forma de la medida (cuadro, línea o área), su nombre y su cifra.
- Cuadrícula horizontal muy suave. Barras desde cero, con el extremo redondeado. Líneas de 2 px.
- Al pasar el ratón: fecha y valor exacto. Los datos se pueden ver también en tabla.
- Los colores se leen de las variables CSS y la gráfica se repinta al cambiar de tema.
- Al abrir el panel, las barras crecen desde la base. Al filtrar, pasan del valor anterior al nuevo.
- Lo que tiene nombre (proyectos, etiquetas, plantillas y aplicaciones) va en barras tumbadas, de mayor a menor y con su cifra al lado, sin eje. Se dibujan las que caben, y debajo se dice cuántas faltan: salen en la tabla. Lo que no tiene proyecto o etiqueta va en gris.
- Cada medida usa `--chart-1` a `--chart-4` según su orden, o el color que se le ponga. Con una sola medida, el color de un proyecto o una etiqueta manda sobre ella; con varias, el color dice qué medida es.
- `--chart-4` era ocre y se cambió por granate: con deuteranopía, el ocre no se distinguía del naranja de `--chart-2`.
- Se pulsa en toda la columna, no solo en la barra. La tarjeta pasa a la tabla con esa fila y sus sesiones. Con el teclado se llega por «Ver en tabla»: cada fila es un botón.
- En una tabla de varias medidas, las celdas van sin unidad: la dicen los totales de encima.
- Con más de 12 puntos, una línea va sin marcas, salvo que tenga huecos: un punto suelto no se vería.
- La cifra destacada mide 40 px y va en `--foreground`. `--prize` es solo de los premios.
- Debajo del título se dice qué mide y con qué filtros, salvo que se llame igual. Al pie, las fechas que se ven.
- Con la sesión ofuscada, las gráficas y los calendarios se siguen leyendo: solo se tapa la sesión.

**El tiempo de una sesión**

- Una línea de 24 px con cada rato en su sitio y tan ancho como lo que duró. Trabajando, `--chart-1`. En pausa, de `--chart-2` a `--chart-5` para los cuatro programas que más tiempo suman; los demás, en gris.
- Un rato muy corto mide 2 px para que se vea, pero esos mínimos no pasan, entre todos, de una quinta parte de la línea: con cientos de ratos dejaría de decir la verdad.
- Al pasar el ratón, los demás ratos se atenúan y debajo se lee qué fue, de qué hora a qué hora y cuánto duró. Si no, el principio y el final.
- Debajo, una barra por programa con los mismos colores, que hacen de leyenda. Su ancho es la parte de toda la sesión.

## 8. Widget

- Se entiende en un segundo. Una cifra principal, su progreso y el estado.
- No toma el foco por su cuenta mientras se escribe, salvo que se haya pedido con «Interrumpir al cumplir la meta». Al pulsarlo sí lo recibe.
- **Es una pizarra con paneles.** La cabecera arriba y las pestañas abajo no se mueven: solo cambia lo de en medio, que entra 32 px desde el lado de su pestaña, en 340 ms. El fondo de la pestaña elegida se desliza, como en la barra lateral. Con una sola pestaña no hay barra.
- **Los paneles no llevan marco ni título:** se separan con espacio, 16 px. Solo un grupo lleva fondo, el más suave de la paleta, y su nombre en pequeño. Así el widget de siempre se ve igual que antes.
- Cuatro anchos: 280, 440, 600 y 840. Las columnas se reparten el hueco según lo que llevan de lado. Una barra corta su texto en otra línea, sin encoger la letra.
- Con una sesión abierta, su pestaña lleva un punto de 7 px: de color si cuenta, gris si está parada. El lector de pantalla lo lee. Es donde bota el premio cuando se mira otra pestaña.
- El panel de la sesión mide lo mismo antes, durante y después, para que la ventana no dé saltos. Los de objetivos crecen con sus datos: nombre y estado arriba, la barra, y debajo los datos elegidos, con sus dos botones a la derecha, siempre arriba, junto a la barra.
- **Al editar,** cada cosa que se puede mover lleva un borde a rayas y una fila con el asa de puntos, su nombre, «⋯» y ✕. Un objetivo lleva además el lápiz, que abre en la ventana principal qué datos suyos se ven. Debajo, la bandeja con lo que se puede poner. El lápiz de la cabecera pasa a ser una marca de visto.
- **Al arrastrar,** lo que se lleva se atenúa en su sitio y una etiqueta junto al ratón dice lo que pasará al soltar: «Juntar con…», «Aparte, a la derecha», «A una pestaña nueva». Si va a juntarse, el otro se rodea con el color de acción; si va a quedar al lado, sale una raya en el hueco. El borde mide el 22 % del panel, 32 px como mucho. Al soltar, todo se desliza a su sitio.
- **Al tirar del borde** del widget salen los cuatro anchos, con el que quedará marcado. La ventana cambia al soltar, de una vez.
- **Los datos de un objetivo** se eligen en un panel de su tarjeta, que también abre «Editar widget», con la misma casilla y la misma asa. Cada fila mide 68 px: arriba el nombre y, si está marcado, su forma en un desplegable; debajo, en color secundario, cómo queda ahora mismo con sus cifras. Si ahora no dice nada, lo avisa.
- En el widget, cada dato va en su línea y sin punto final. El de hoy lleva el color del texto; los demás, el secundario.
- **El calendario pequeño:** días de 32 px, más estrechos si la columna no da para más, con el número y, debajo, un solo icono. Los mismos que en el grande: la diana y el tinte si toca algo, la taza o el paraguas si es libre, y la bandera, que manda sobre los demás. Hoy lleva el número relleno y el día elegido, el borde. Ocupa solo las semanas que tiene el mes, sin huecos debajo.
- Debajo, siempre a la vista, una leyenda de los cuatro iconos en dos columnas, o en una si no caben, en el color de los textos secundarios.
- Su detalle lleva, a la derecha de la fecha, el botón de abrir de las barras, con el mismo dibujo.
- Su detalle aparece con un fundido y la ventana crece de una vez: cambiarla de tamaño en cada fotograma daría tirones.
- En la cabecera, a la derecha y siempre iguales: el lápiz, inicio, silencio, candado, chincheta y quitar. El proyecto va en el panel de la sesión.
- El candado está siempre en la cabecera, junto a la chincheta: cerrado y en color de acción si está bloqueado; abierto y en gris si no.
- El sitio en el que aparece se elige sobre un dibujo de los monitores a escala. Cada cuadro es una opción, así que también se elige con las flechas del teclado. Si no caben, el dibujo se desliza: los cuadros no bajan de 32 px. Queda a 40 px del borde de la pantalla.
- Lo ofuscado se desenfoca con `.ofuscado` (`styles.css`): se nota que hay algo, pero no se lee. Una barra desenfocada seguiría diciendo cuánto falta, así que se vacía en el widget y se esconde en la ventana. El estado y los botones no se ofuscan, ni tampoco los objetivos y las estadísticas.
- Al crear una recompensa para el widget, mide memoria y CPU con `docs/medir-consumo.ps1`, en la pestaña de la sesión y en otra.

## 9. Textos y accesibilidad

- Español, de tú, frases cortas. Todos en `textos.ts`.
- Los botones dicen lo que hacen: «Guardar objetivo», no «Aceptar».
- Las pausas explican el motivo: «En pausa: has salido de Obsidian».
- Sin culpa ni euforia: «Hoy te quedan 320 palabras».
- Todo se puede usar con el teclado y el foco siempre se ve.
- Contraste mínimo del texto: 4,5:1. Zona pulsable mínima: 32 x 32 px.

## 10. Antes de dar un apartado por terminado

- [ ] Se entiende qué hacer en cinco segundos.
- [ ] Están los estados vacío, cargando y error.
- [ ] Funciona en claro, en oscuro, con teclado, sin sonido y con movimiento reducido.
- [ ] Se ve bien a 600 x 440 y con la escala de Windows al 150 %.
- [ ] No hay colores ni tamaños escritos a mano.
- [ ] El recuento se puede saltar y la sesión ya estaba guardada.
- [ ] El paquete inicial del widget no ha crecido por los componentes.
- [ ] El consumo sigue dentro de la tabla de `requisitos.md`.
