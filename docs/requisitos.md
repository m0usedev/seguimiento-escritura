# Seguimiento de escritura: requisitos de la aplicación

Versión del 25 de diciembre de 2026.

Aplicación de escritorio para Windows, local y para un solo usuario, que mide cuánto se escribe y cuánto tiempo se dedica a ello. Tiene cuatro piezas: sesiones de trabajo cronometradas, objetivos con barra de progreso, un panel con calendarios y gráficas, y un widget fijo en el escritorio. Los datos se guardan en SQLite y se exportan a Excel. Se construye pensando en llevarla más adelante a Mac y Linux.

## Decisiones principales

Estas decisiones marcan el resto del documento.

| Tema | Decisión |
| --- | --- |
| Cómo se cuentan las palabras | Solo por teclado, en las aplicaciones elegidas y cuando tienen el foco. Si no se elige ninguna, cuenta lo que se escriba en cualquier programa |
| Salir de la aplicación de escritura | Pausa la sesión por defecto |
| Escribir sin sesión activa | No se registra nada, aunque la aplicación o el widget estén abiertos |
| Sesiones que cruzan la medianoche | Aparecen en los dos días. En los objetivos cuentan para el día en que empezaron, y se pueden marcar para que cuenten también en el siguiente |
| Color del calendario | Configurable: palabras, tiempo u otra medida, sola o combinada, con tantos calendarios como se quiera |
| Tecnología | Tauri 2, con núcleo en Rust e interfaz en Angular, por su bajo consumo |

## Conceptos básicos

Estos nombres se usan igual en la interfaz, en el código y en la base de datos.

- **Proyecto:** aquello que se escribe, por ejemplo la novela «Pepe Molina». Tiene nombre, color y las palabras que ya llevaba al crearlo.
- **Etiqueta:** clasificación libre para filtrar, por ejemplo «borrador», «revisión» o «personajes». Puede ser **general**, y salir en todas partes, o **de un proyecto**, y salir solo en él.
- **Sesión:** un rato de trabajo con principio y fin, asociado a un proyecto. Es lo único que genera datos.
- **Aplicación:** un programa en el que se escribe, como Obsidian o Word.
- **Salida:** cada vez que, durante una sesión, se pasa a un programa que no forma parte de ella.
- **Plantilla:** configuración guardada para empezar una sesión con un clic, por ejemplo «Obsidian, 30 minutos, 500 palabras, con alarma». Las generales sirven de modelo y cada proyecto tiene las suyas.
- **Objetivo:** una meta medida sobre los datos filtrados, por ejemplo «100.000 palabras en Pepe Molina». Se muestra como barra de progreso.

## Cómo se cuentan las palabras

Las palabras se cuentan solo por teclado y solo con una sesión activa. Si la sesión tiene aplicaciones elegidas, cuentan únicamente mientras una de ellas tiene el foco. Si no tiene ninguna, cuenta lo que se escriba en cualquier programa.

### Cómo funciona

- Una palabra cuenta al pulsar espacio, Intro o tabulador después de ella, sin importar el idioma. La última se cuenta al pausar o finalizar, aunque no lleve espacio.
- La aplicación recuerda en memoria cuántas letras tiene cada palabra reciente, no qué letras son. Al retroceder sabe así cuándo ha desaparecido una palabra entera y la anota como borrada.
- Volver atrás para corregir una palabra la marca como modificada, no como una nueva.
- Ctrl + Retroceso borra una palabra entera. Con Ctrl + V se cuentan las palabras del portapapeles y se anotan como pegadas.
- En pausa, sin sesión o con el foco en un programa no elegido, el teclado no se escucha.

### Lo que el teclado no puede saber

- **Seleccionar y borrar:** se sabe que se ha borrado algo, pero no cuántas palabras había seleccionadas.
- **Deshacer y rehacer:** Ctrl + Z cambia el texto sin decir cuánto.
- **Borrar en otro punto del texto:** al mover el cursor se pierde la referencia. Se estima una palabra por cada seis letras borradas.
- **Entradas sin teclas:** pegar con el ratón, dictar o aceptar un autocompletado.

Por eso el avance es una estimación, muy cercana si se borra con Retroceso y menos si se borran selecciones grandes. Al finalizar se puede escribir, de forma opcional, el total real que marca el editor: la aplicación guarda la diferencia como un ajuste y el total del proyecto vuelve a cuadrar.

### Las cinco cifras

| Cifra | Qué mide |
| --- | --- |
| Escritas | Todas las palabras tecleadas, aunque luego se borren |
| Borradas | Todas las palabras eliminadas |
| Modificadas | Palabras cambiadas en el sitio, como corregir «cassa» por «casa» |
| Pegadas | Palabras que entran de golpe al pegar un bloque |
| Avance | Escritas + pegadas − borradas: lo que ha crecido el texto |

Los objetivos usan el avance por defecto. Ejemplo con un objetivo de 1.500 palabras:

| Momento | Escritas | Borradas | Avance |
| --- | --- | --- | --- |
| Se llega a 1.000 palabras | 1.000 | 0 | 1.000 de 1.500 |
| Se borran 2 | 1.000 | 2 | 998 de 1.500 |
| Se escriben otras 2 | 1.002 | 2 | 1.000 de 1.500 |

### Reglas de conteo

- **Qué es una palabra:** un tramo entre espacios con al menos una letra o un número. Un guion o un signo suelto no cuenta.
- **Tildes:** la tecla de la tilde no suma como letra; «á» es una sola, aunque se pulsen dos teclas.
- **Palabras a medias:** una palabra que se borra antes de terminarla no cuenta ni como escrita ni como borrada.
- **Atajos:** las combinaciones con Ctrl, Alt o la tecla Windows no suman letras. AltGr sí, porque escribe símbolos.
- **Volver y no cambiar nada:** borrar solo el espacio y volver a ponerlo no altera ninguna cifra. Cambiar solo un signo, como una coma, tampoco modifica la palabra.
- **Mover el cursor:** las flechas, Inicio, Fin, Re Pág, Av Pág, Ctrl + Z, Ctrl + Y, Ctrl + X y Ctrl + A hacen perder la referencia. Si después se teclean letras y se vuelve a mover sin pulsar espacio, cuenta como una palabra modificada.
- **Borrar hacia delante:** Supr y Ctrl + Supr no dicen qué palabra borran. Supr se estima, a una palabra por cada seis letras, y Ctrl + Supr suma una borrada.
- **Pegar:** cuentan Ctrl + V, Ctrl + Mayús + V y Mayús + Insert. El portapapeles solo se lee en ese momento y su texto se descarta al contarlo.
- **Ratón:** los clics no se detectan. Mover el cursor con el ratón y corregir en otro sitio puede desviar algo la cuenta.
- **Memoria:** se recuerda la forma de las 2.000 últimas palabras de cada sesión. Lo que se borre más atrás se estima.
- **Punto de partida:** al crear un proyecto se indica cuántas palabras lleva ya. Suman en su total, pero no como escritas ese día.
- **Correcciones a mano:** se puede añadir o ajustar un registro, por ejemplo para lo escrito en papel. Queda marcado como manual.

## Aplicaciones y foco

Cada sesión sabe en qué programas se está trabajando. Pasar a cualquier otro cuenta como una salida y pausa el cronómetro.

Las aplicaciones se añaden una vez en la configuración, eligiéndolas entre los programas abiertos. Después aparecen siempre como opciones al empezar una sesión, y cada plantilla recuerda las suyas.

Lo que se escribe en la propia aplicación no cuenta nunca. La lista no se puede cambiar durante una sesión.

Elegir aplicaciones es opcional. En una sesión sin ninguna no hay salidas ni pausas automáticas por foco, porque todos los programas cuentan.

| Papel | ¿Cuenta palabras? | ¿Cuenta como salida? | Ejemplo |
| --- | --- | --- | --- |
| Escritura | Sí | No | Obsidian, Word |
| Apoyo | No | No | Diccionario, navegador para documentarse |
| Fuera | No | Sí | WhatsApp y todo lo que no esté en la lista |

### Qué pasa al salir

Se elige en cada plantilla o al empezar:

- **Pausar** (por defecto): el cronómetro se para al momento y se anota la salida. Hay un margen para ignorar los cambios rápidos, de 5 segundos si no se cambia: el tiempo sigue corriendo y, si se supera, la pausa cuenta desde el momento de salir. Si se vuelve antes, no consta como salida.
- **Solo registrar:** el cronómetro sigue y se anota la salida.

Al volver, la sesión se reanuda sola. También se puede configurar para que espere a un clic. Una pausa hecha a mano nunca se reanuda sola.

Cambiar entre dos aplicaciones de escritura, como de Obsidian a Word, no es una salida. Usar el widget o la propia aplicación sí lo es, con el mismo margen. Bloquear el equipo también, y sin margen.

- **Al empezar:** si se inicia sin estar en una aplicación de la sesión, pasado el margen se pausa hasta entrar en ella. Esa espera no es una salida, pero se apunta en qué programa se pasa.
- **Aplicaciones de apoyo:** entrar en una no pausa, y reanuda una pausa por salida.
- **La propia aplicación:** estar en la ventana principal o en el widget pausa, pasado el margen, y al volver se reanuda. Tras pulsar «Iniciar» o «Reanudar», la sesión arranca al entrar en una de sus aplicaciones, sin otro clic, aunque esté configurada para esperar a uno.

### Qué se registra

- Número de salidas, hora y duración de cada una, y a qué programa se fue. Pasar por varios programas antes de volver es una sola salida.
- Tiempo con el foco en cada programa y palabras escritas en cada aplicación.
- En qué se va el tiempo en pausa, también en las pausas a mano: cuánto con cada programa delante, con el equipo bloqueado o suspendido y con la aplicación cerrada. Lo trabajado y lo parado, juntos, suman la sesión entera.
- Rato más largo de concentración sin ninguna salida.

Se conoce el programa, no su contenido: si se abre YouTube, consta como «Chrome». Guardar el nombre del programa se puede desactivar.

### Webs del navegador

Es la única excepción a esa regla, es opcional y viene **desactivada**. Al activarla en los ajustes, los navegadores constan con la web que tienen delante: «Chrome · youtube.com».

- **Qué se guarda:** solo el dominio, sin «www». Nunca la dirección completa, el título de la pestaña ni lo que se escribe en la barra de direcciones.
- **Cuándo se mira:** con una sesión abierta y un navegador delante, al pasar a él o al cambiar de pestaña. Nunca en bucle.
- **Ventanas privadas:** no se registran. Consta solo el navegador.
- **En qué navegadores:** en todos los que se pueda, no en una lista cerrada. Se parte de los que hay instalados según Windows y se busca su barra de direcciones por lo que es, no por su nombre, que cambia con el idioma y el navegador.
- **Si no se puede leer:** consta solo el navegador, como con la opción apagada. Nunca se muestra un error ni se para la sesión.
- **Aviso al pie de la opción, siempre visible:** «Puede fallar: no funciona en todos los navegadores ni reconoce siempre la pestaña. Cuando no se pueda saber la web, solo se guardará el navegador».

Si no se guarda el nombre de los programas, tampoco se guardan las webs. Con la opción apagada no se mira ningún navegador.

La web se lee con lo mismo que usa un lector de pantalla. Resultado de la prueba técnica de la fase 3, con ventanas reales:

| Pregunta | Resultado |
| --- | --- |
| ¿En cuáles funciona? | Comprobado en Chrome y Edge. Los que usan su mismo motor, como Brave, Opera o Vivaldi, y Firefox están previstos, sin comprobar |
| ¿Se distinguen las ventanas privadas? | Sí, probado en seis idiomas. Se mira al revés: si no consta que la ventana es normal, no se guarda la web |
| ¿Y lo que se escribe en la barra? | Se puede leer, así que no se mira mientras el cursor esté en ella ni si queda algo sin abrir. Lo que no parece un dominio se descarta |
| ¿Cuánta memoria añade? | Menos de 2 MB a la aplicación. En el navegador no se nota: con y sin lectura da las mismas cifras |

## Sesiones de trabajo

Una sesión mide tiempo y palabras a la vez, y no se cierra hasta que se pulsa «Finalizar». Alcanzar la meta puede hacer sonar una alarma, pero no detiene el contador, salvo que se pida con «Interrumpir al cumplir la meta».

```mermaid
stateDiagram-v2
  [*] --> Activa: iniciar
  Activa --> EnPausa: pausar o salir de la aplicación
  EnPausa --> Activa: reanudar o volver
  Activa --> Interrumpida: cierre inesperado
  Interrumpida --> Activa: continuar
  Activa --> Finalizada: finalizar
  EnPausa --> Finalizada: finalizar
  Interrumpida --> Finalizada: finalizar
  Finalizada --> Activa: seguir escribiendo, desde el resumen
  Finalizada --> [*]
```

Ante un reinicio o un cuelgue, la sesión queda «Interrumpida» y al abrir la aplicación se puede continuar o finalizar.

### Al empezar

- Se elige una plantilla del proyecto o se configura a mano: proyecto, aplicaciones, etiquetas, meta de tiempo, meta de palabras y alarmas.
- Las dos metas son opcionales e independientes: solo tiempo, solo palabras, ambas o ninguna.
- **Meta principal:** con las dos metas puestas se elige cuál da la sesión por cumplida, las palabras o el tiempo. La barra y el premio siguen esa; la otra solo avisa. Si solo hay una, es esa. También se puede elegir «ninguna»: las metas puestas avisan al alcanzarse, pero no hay barra, la sesión no se da por cumplida y no se puede interrumpir al cumplirla.
- **Interrumpir al cumplir la meta:** desactivado de fábrica. Al cumplir la principal, el tiempo se para como en una pausa a mano y el widget pasa delante con la noticia y los botones «Seguir» y «Finalizar». Ignora el teclado un momento, para que lo que se estaba tecleando no pulse un botón. Se queda por encima hasta que se va a otra ventana; si Windows no le da el foco, unos 10 segundos.
- **Con el widget quitado**, se elige en los ajustes qué pasa delante al interrumpir: el widget, que vuelve, o la ventana principal. La que sea da la noticia y celebra el premio, aunque haya que abrirla en ese momento. Si es el widget, se quita otra vez al pulsar «Seguir» o «Finalizar», salvo que se le haya puesto la chincheta.
- Cada meta tiene su propia alarma, que se puede activar o silenciar. Cada una suena distinto: se elige un sonido para el tiempo y otro para las palabras, de los que trae Windows, y un volumen para los dos. Al probar un sonido se corta el que estuviera sonando.
- El desplegable, en la aplicación y en el widget, enseña solo las plantillas del proyecto elegido. Al cambiar de proyecto se mantiene la misma plantilla si también la tiene; si no, queda «Sin plantilla». El proyecto se cambia en los mismos dos sitios, sin una sesión abierta. Vale el último elegido, también si se ha elegido al empezar a mano.
- Cambiar una plantilla no altera las sesiones ya hechas con ella.

### Durante la sesión

- **Ofuscar:** el botón del ojo, en el widget y en la ventana principal, desenfoca el tiempo, las palabras, lo que falta y la barra en los dos sitios a la vez, para que no distraigan. Solo tapa la sesión: los objetivos y las estadísticas se siguen leyendo. Otro toque los enseña. «Contando» y «En pausa» se siguen leyendo, y el premio se celebra igual; los logros salen sin cifras. Se quita solo al cumplir la meta principal, para ver lo conseguido, y al finalizar. Después de la meta se puede volver a poner. En cada plantilla y al empezar a mano se elige si la sesión arranca así; de fábrica, no.
- Se ven el tiempo trabajado, el avance de palabras y lo que falta para cada meta.
- Al pasar de la meta, el contador sigue y muestra el extra: «30:00 + 12:40».
- «Pausar» detiene el tiempo y guarda la hora. Al reanudar se calcula cuánto duró la pausa. Se puede anotar un motivo.
- Lo escrito durante una pausa no se cuenta.
- **Logros:** al llegar a un hito, a una meta de la sesión que no es la principal, a lo que tocaba hoy en un objetivo o a su meta, sale una tarjeta en una esquina de la pantalla. No quita el foco ni pausa nada, y se va sola o al pulsarla. Un botón con una bandera, junto al ojo, los calla en esa sesión. Se guardan siempre y se ven en la sesión, en el objetivo y en el día.
- **Logros de serie:** no hay que configurarlos. Premian la constancia y superar las marcas propias: rachas, concentración, récords, cifras redondas... Cada grupo se puede apagar en los ajustes. Las reglas están en «Decidido para la `v0.4.3`».
- Cada 100 palabras de avance hay un hito, y al cumplir la meta principal, un premio. Cada uno se da una sola vez, aunque se borre y se vuelva a escribir. El número de palabras se cambia en los ajustes, y cada plantilla o sesión a mano puede tener el suyo; con 0 no hay hitos. Los sonidos y el movimiento se eligen por separado para la ventana principal y para el widget. Cómo se ven y suenan está en `DESIGN.md`.
- Solo puede haber una sesión abierta a la vez.

### Al finalizar

«Finalizar» para el tiempo, **guarda la sesión en ese momento** y muestra un resumen en la ventana principal, con sitio para una nota, etiquetas, los campos propios y, si se quiere, el total de palabras del proyecto que marca el editor. Desde ahí se añaden esos datos o se sigue escribiendo: «Seguir escribiendo» reabre la misma sesión y el rato en el resumen queda como una pausa a mano. Si se cierra la ventana, solo se pierde lo rellenado sin guardar.

En una sesión interrumpida se confirma antes la hora de final, y al hacerlo se guarda.

La diferencia con el total del editor es un ajuste: cambia el avance, no las palabras escritas ni borradas. Se puede finalizar antes de llegar a la meta: queda como «no alcanzada», sin perder ningún dato.

El resumen enseña también cuánto tiempo se ha llevado cada programa, trabajando y en pausa.

### Etiquetas

Las generales se pueden poner a proyectos, plantillas, sesiones y campos propios. Las de un proyecto, solo a sus sesiones, a sus campos y a sus plantillas. Así, cien etiquetas de un libro no estorban en los demás.

- Dos proyectos pueden tener cada uno su `borrador-1`, y se cuentan por separado. En un mismo sitio no hay dos con el mismo nombre: una general no puede llamarse como una de un proyecto, ni al revés.
- Se eligen con un buscador al que no le importan las tildes ni las mayúsculas. Salen primero las del proyecto.
- Si no existe la que se escribe, se crea ahí mismo, para ese proyecto o para todos.
- En la lista de Proyectos se renombran, se borran y se cambian de sitio. Una que se usa fuera de un proyecto no puede pasar a ser solo de él: se avisa de dónde está.

### Campos propios

Datos que se apuntan a mano al acabar cada sesión, como las páginas o los capítulos. Se crean en cada proyecto, con las etiquetas con las que salen: «Páginas» puede salir con `borrador-1` y no con `esquema`. Sin etiquetas, salen siempre.

- Se apunta **lo hecho en esa sesión**, no por qué página se va. Son números enteros, de 0 en adelante, y se pueden dejar vacíos.
- Salen en el resumen al marcar una de sus etiquetas, y en el historial, donde se corrigen o se rellenan en sesiones antiguas. Uno ya apuntado sale siempre, aunque se quite la etiqueta.
- El proyecto enseña el total de cada campo, separado por etiqueta. Una sesión con dos etiquetas cuenta en las dos, pero una sola vez en el total. Si el campo no tiene etiquetas, se separa por las que lleven las sesiones.
- Un campo borrado va a la papelera con lo apuntado.
- Los objetivos, las gráficas y el Excel los podrán usar cuando lleguen, en las fases 3, 4 y 5.

### Corregir una sesión finalizada

Desde el historial se pueden cambiar el proyecto, la nota, las etiquetas, los campos propios y el total del editor, o borrar la sesión con sus palabras, que va a la papelera.

- El total es el que marcaba el editor **al acabar esa sesión**.
- Si después hay otra sesión con su propio total, ese sigue valiendo: el cambio se descuenta en ella.
- Cambiar de proyecto se lleva las palabras de la sesión. Las etiquetas y los campos propios que son solo del otro proyecto se quitan, y se avisa antes.

### Plantillas generales y de proyecto

- **Generales:** se crean, editan, duplican y borran en Sesiones. Son el modelo para todos los proyectos y no se empieza una sesión con ellas directamente. Una general nueva no está en ningún proyecto hasta que se le asigna.
- **De un proyecto:** en su tarjeta se le asignan generales, se quitan o se crean solo para él. Al crear un proyecto se eligen con un buscador, como las etiquetas; ninguna sale puesta.
- **Editar en un proyecto** cambia solo la de ese proyecto. Ni la general ni las de los demás se tocan.
- **Editar una general** que ya tiene algún proyecto pregunta, al guardar, si se les aplican los cambios, y dice cuáles son y a qué proyectos afectan. Si se acepta, se lleva solo lo que se acaba de cambiar. El dato que un proyecto ya tuviera distinto se queda como está.
- **Borrar una general** no quita las de los proyectos.

Ejemplo: «Mañanas» tiene 500 palabras en la general y en Novela, y 800 en Relatos. Al cambiar la general a 600 y aplicarlo, Novela pasa a 600 y Relatos sigue en 800.

### Papelera

Las sesiones, los proyectos, las plantillas, las etiquetas y los campos propios no se borran al momento: van a la papelera, con un aviso para deshacerlo. Tiene su apartado en la barra lateral, donde se recuperan o se eliminan para siempre.

- Lo que está en la papelera no sale en ninguna lista ni suma en ningún total.
- Se elimina solo a los **5 días**, que se pueden cambiar en los ajustes, de 1 a 365. Se comprueba al abrir la aplicación y al empezar o acabar una sesión.
- Un proyecto se lleva sus sesiones, sus palabras, sus etiquetas y sus plantillas, y al recuperarlo vuelven con él. No se puede borrar con una sesión abierta.
- Una etiqueta desaparece de todo lo que la lleva y, al recuperarla, vuelve a su sitio. Al borrar una plantilla, sus sesiones se conservan.
- Eliminar para siempre y vaciar la papelera piden confirmación. Lo eliminado sigue en las copias de seguridad hasta que caduquen.
- Quitar una aplicación no pasa por la papelera: pide confirmación.

### Qué se guarda de cada sesión

| Dato | Detalle |
| --- | --- |
| Inicio y fin | Fecha y hora exactas |
| Pausas | Hora de inicio, hora de reanudación, duración, motivo y origen: manual o automática por salida, inactividad, suspensión o cierre |
| Salidas | Cuántas, cuándo, cuánto duró cada una y a qué programa |
| Reparto del tiempo | Cuánto con cada programa delante, trabajando y en pausa |
| Tiempo total, en pausa y trabajado | Trabajado = total − pausas |
| Metas fijadas | Minutos y palabras que se marcaron al empezar |
| Resultado de cada meta | Si se alcanzó y en qué momento exacto |
| Palabras | Escritas, borradas, modificadas, pegadas y avance, por aplicación |
| Antes y después de la meta | Palabras hasta cumplirse el tiempo, y palabras y minutos de más |
| Ritmo | Palabras por hora de tiempo trabajado, también minuto a minuto |
| Contexto | Proyecto, etiquetas, plantilla, aplicaciones, nota y campos propios |

### Recuperación tras un cierre inesperado

1. El inicio, las pausas y las metas alcanzadas se guardan en cuanto ocurren. Las palabras se guardan cada 10 segundos, junto con la señal de que la sesión sigue viva.
2. Al volver a abrir, la sesión aparece como «Interrumpida» en la aplicación y en el widget.
3. El tiempo con el ordenador apagado se convierte en una pausa automática y no cuenta como trabajado.
4. Se puede continuar, o finalizar con la hora de la última señal de vida. Esa hora se puede corregir.

«Salir» en la bandeja con una sesión abierta la deja guardada, y al volver aparece también como interrumpida.

La suspensión del equipo queda como una pausa, y la sesión se reanuda sola al volver a la aplicación de escritura. El tiempo se calcula siempre con las horas guardadas, no sumando segundos, para que no se desvíe.

### Sesiones que cruzan la medianoche

Una sesión que empieza un día y termina al siguiente pertenece a los dos.

- **En estadísticas y calendarios:** cada día recibe las palabras y los minutos hechos en él, y la sesión aparece en ambos. En los totales se cuenta una sola vez.
- **En los objetivos diarios:** la sesión entera cuenta para el día en que empezó. El segundo día no queda cumplido por ella, aunque tenga palabras.
- **Para que cuente también el segundo día:** se abre el objetivo en ese día y se marca la sesión compartida. El objetivo suma entonces la parte hecha después de medianoche. El primer día no cambia.

| Sesión de 23:30 a 00:30 | Primer día | Segundo día |
| --- | --- | --- |
| Palabras en estadísticas | 600 | 200 |
| Objetivo diario, por defecto | 800 | 0 |
| Objetivo diario, con la sesión marcada | 800 | 200 |

La misma regla se aplica a los objetivos semanales y mensuales cuando la sesión cruza de una semana o un mes a otro. Al finalizar una sesión así, el resumen ofrece marcarla directamente.

## Objetivos y barras de progreso

Un objetivo es una medida, unos filtros y una meta. La barra se rellena de izquierda a derecha y se actualiza sola mientras se escribe.

| Campo | Opciones | Ejemplo |
| --- | --- | --- |
| Nombre | El que se quiera poner a la barra | Acabar Pepe Molina |
| Medida | Total de palabras del proyecto, avance, palabras escritas, tiempo trabajado, sesiones, días escritos o un campo propio del proyecto | Total de palabras del proyecto |
| Filtros | Proyecto, etiquetas, plantilla, aplicación y desde qué día cuenta | Proyecto = Pepe Molina |
| Meta | Un número en la unidad de la medida | 100.000 |
| Periodo | Único, diario, semanal o mensual | Único |
| Plazo | Ninguno, uno o varios, solo en los de periodo único | 30 de junio de 2027 |
| Días de escritura | Qué días de la semana se escribe, más los días libres | De lunes a viernes |
| Se muestra como | Porcentaje, cantidad o ambos | 42.300 de 100.000 · 42 % |
| Color | Libre; por defecto, el del proyecto | Verde |

- «Total de palabras del proyecto» incluye las palabras que ya llevaba al crearlo. «Avance» cuenta solo desde la fecha de inicio del objetivo.
- Los objetivos con periodo vuelven a cero al empezar cada día, semana o mes y guardan el historial de cumplidos.
- Al llegar al 100 % la barra no se corta: muestra el exceso, por ejemplo 104 %.
- Un objetivo se puede archivar sin borrar su historial. Al borrarlo va a la papelera.
- Al cambiar la meta de uno con periodo, los días, semanas o meses ya cumplidos se quedan con la que tenían.
- Los filtros se cumplen todos a la vez. Con varias etiquetas, basta con que la sesión tenga una. Una plantilla general incluye las copias de los proyectos.
- Con el filtro de aplicación cuentan solo las palabras escritas en ella. Si se mide tiempo, sesiones o días, cuentan enteras las sesiones en las que se usó.
- «Total de palabras del proyecto» no admite más filtros ni periodo: lo cuenta todo y no vuelve a cero.
- Las palabras añadidas a mano no tienen sesión: cuentan si el objetivo solo filtra por proyecto.
- Un objetivo puede ser para una parte de un proyecto: por ejemplo, 100 páginas con la etiqueta «borrador-1» de «Pepe Molina». El proyecto, las etiquetas y los campos propios se eligen a la vista, y la tarjeta los enseña.
- «Ver plan» enseña también cómo está configurado el objetivo.
- Mientras un objetivo use una etiqueta, una plantilla, una aplicación o un campo, no se puede borrar: el objetivo pasaría a contarlo todo sin avisar.

### Plazos

El plazo es el límite para llegar a la meta. No tiene por qué ser una fecha:

| Plazo | Cómo se gasta | Ejemplo |
| --- | --- | --- |
| Fecha límite | Pasan los días; se elige en un calendario o como duración («en 90 días») | Antes del 30 de junio |
| Tiempo invertido | Suma el tiempo trabajado de las sesiones, sin pausas | En 100 horas de escritura |
| Número de sesiones | Cada sesión finalizada gasta una | En 150 sesiones |
| Días de escritura | Solo gastan los días en que se escribe; los demás no cuentan | En 120 días de escritura |
| Ritmo fijo | No hay límite: se dice cuánto se quiere hacer y la aplicación calcula la fecha final | 500 palabras al día |

- El tiempo, las sesiones y los días se cuentan desde el inicio del objetivo y con sus mismos filtros.
- Se pueden combinar varios, como «antes del 30 de junio y en menos de 100 horas». El ritmo fijo va solo. La barra muestra el más exigente y el detalle los muestra todos.
- Un plazo no puede medir lo mismo que la meta. Si la meta son 50 horas, el plazo puede ser una fecha, pero no otras horas.
- Cada opción del formulario tiene un icono de información que la explica con un ejemplo.
- La fecha límite aparece marcada en los calendarios del panel.

### El plan: cuánto hay que hacer

Con lo que falta para la meta y lo que queda de plazo, la aplicación reparte el trabajo. Se ve a la vez por día de escritura, por semana, por mes, por hora y por sesión de la duración que se elija.

Ejemplo a 24 de diciembre de 2026: faltan 57.700 palabras, se escribe de lunes a viernes, el ritmo habitual es de 600 palabras por hora y las sesiones son de 30 minutos.

| Plazo | Queda | Hay que hacer |
| --- | --- | --- |
| 30 de junio de 2027 | 135 días de escritura | 428 palabras al día (43 minutos), 2.138 a la semana, o 193 sesiones |
| 100 horas, 36 ya gastadas | 64 horas | 902 palabras por hora, 451 por sesión |
| 150 sesiones, 40 ya hechas | 110 sesiones | 525 palabras por sesión |
| 120 días de escritura, 30 ya gastados | 90 días de escritura | 642 palabras al día (65 minutos) |
| Ritmo fijo de 500 al día | 116 días de escritura | Se acaba el 3 de junio de 2027 |

- **Cuota de hoy:** se calcula al empezar el día y no se mueve mientras se escribe. Lo que falte o sobre se reparte entre los días siguientes.
- **Días libres:** se eligen en el calendario y se marcan con un botón, para un objetivo o para todos. El plan no les asigna trabajo, pero lo que se escriba en ellos cuenta.
- **Lo que enseña cada día:** lo hecho y, de hoy en adelante, lo que toca. Los días pasados dicen también lo que tocaba, se hiciera o no, calculado con lo hecho hasta entonces y el plan de ahora. Los objetivos de una sola vez sin fecha, días ni ritmo no tienen nada que repartir por días, y se avisa.
- **Calendario:** hay uno solo, a la izquierda de la lista, y se queda a la vista al bajar por ella. Enseña todos los objetivos a la vez, cada uno con su letra y su color; con el desplegable, o con «Calendario» en una tarjeta, uno solo. Al pulsar un día sale debajo su detalle, y con Mayús, el de varios seguidos. Al pulsar la letra de un objetivo se va a su tarjeta. Se puede ocultar, y la aplicación recuerda cómo se dejó. Si la ventana es estrecha, va encima de la lista.
- **Mover un día a otro:** al arrastrarlo, o con Ctrl y las flechas, los dos días se intercambian: si se escribe, si son libres. Si se lleva a un día en el que no tocaba escribir, pasa a tocar. La fecha límite no se mueve.
- **Mover días que ya han pasado:** si los dos han llegado ya, se intercambia también lo hecho en ellos. Entre uno pasado y uno que no ha llegado, lo que toca se suma al día de destino y el otro queda libre; lo ya escrito se queda en su día, porque no puede estar en el futuro. Ejemplo: ayer se hizo algo que era de mañana; al llevar mañana a ayer, ayer tiene el trabajo de dos días y mañana ninguno.
- **Mover un solo objetivo:** desde el detalle de un día se arrastra al día que se quiera o, con el teclado, se elige con Ctrl y las flechas y cae al soltar Ctrl. Si ya estaba en ese día, se suman lo que toca y lo hecho: una hora y una hora son dos. En uno diario, la meta de ese día crece igual.
- **Quitar un objetivo de un día:** la ✕ del detalle. Ese día no le toca nada ni cuenta lo que se haya hecho en él. Queda en «Quitados de este día», desde donde se devuelve.
- **Devolver:** el día recupera lo que tenía. Si se había llevado a otro, a ese se le resta: con una hora en cada uno, juntarlas y devolver una deja otra vez una y una. Vale también si por el camino ha pasado por varios días. Quitar el día libre en un objetivo hace lo mismo.
- **Lo que no cambia:** las sesiones. En el historial, en las estadísticas y en los demás objetivos siguen en su día. Todos estos cambios se pueden deshacer durante 6 segundos. No se puede cambiar un día con una sesión sin finalizar, uno anterior al inicio del objetivo ni, en los diarios, una sesión marcada para contar en dos días.
- **Ritmo habitual:** la media de los últimos 30 días en sesiones con los mismos filtros. Con menos de 2 sesiones se pide un ritmo a mano, y no hay previsión ni «En riesgo».
- **Metas que no son palabras:** funciona igual. Para 50 horas antes de una fecha, el plan se da en minutos al día y en sesiones.
- **Empezar con la cuota:** un botón abre una sesión con la meta de palabras o de tiempo ya puesta.
- **Probar antes de guardar:** al mover la fecha, las horas o los días de escritura, el plan cambia al momento.

### Saber si se va bien

La barra lleva una marca en el punto donde se debería ir hoy, y el objetivo muestra uno de estos estados:

| Estado | Cuándo | Qué se muestra |
| --- | --- | --- |
| Por delante | Se va por encima de la marca | Cuánto se lleva de ventaja |
| Al día | Se está en la marca, con un 5 % de margen | La cuota de hoy |
| Con retraso | Se va por debajo, pero el ritmo necesario es asumible | La nueva cuota para recuperarlo |
| En riesgo | El ritmo necesario supera el habitual en más de un 50 % | La fecha realista y las opciones: ampliar el plazo, bajar la meta o añadir días |
| Plazo agotado | Se acaba el plazo sin llegar | Cuánto faltó; se puede ampliar, seguir sin plazo o cerrar |
| Cumplido | Se llega a la meta | Cuánto se ha pasado |
| Por empezar | Su primer día aún no ha llegado | Qué día empieza |

- Un objetivo sin plazo no enseña estado. En los que tienen periodo, el plazo es que se acabe el día, la semana o el mes.
- El día de hoy no cuenta como retraso hasta que acaba.
- En un objetivo con periodo, un día, una semana o un mes sin ningún día de escritura no pide nada ni cuenta como retraso. Lo que se escriba entonces es ventaja.
- El 5 % de margen es sobre la marca: con 40.000, de 38.000 a 42.000.
- «En riesgo» compara lo que hay que hacer con la media de 30 días en la misma unidad. En los diarios y en los de ritmo fijo no sale.
- Ofuscar la sesión no tapa los objetivos, aunque cuente en ellos.

Junto al estado aparece la previsión con el ritmo real. En el ejemplo, escribiendo 350 palabras al día en vez de 428, Pepe Molina se acabaría el 11 de agosto de 2027, 42 días tarde.

Nada se cierra solo: al agotarse el plazo se avisa y decide el usuario.

## Panel: calendario y gráficas

Es la pantalla que se ve al abrir la aplicación: calendarios y gráficas configurables en una sola zona, mezclados como se quiera. Una barra de filtros común (proyecto, etiquetas, plantilla y fechas) afecta a todo el panel, salvo las fechas, que solo limitan las gráficas: los calendarios enseñan siempre todos los días. Los días elegidos en un calendario mandan sobre esas fechas. Lo que se elige en la barra no cambia nada hasta pulsar «Aplicar filtros». «Limpiar filtros» lo quita todo.

### Calendarios

Se pueden tener varios a la vez, cada uno con su nombre, su color, sus filtros y su forma de calcular la intensidad. Por ejemplo, uno de palabras y otro de tiempo.

- Cuadrícula de días como la de GitHub, con vista de semana, mes y año.
- Al pasar el ratón por un día se ven sus palabras, minutos y sesiones.
- Un clic selecciona un día. Arrastrar selecciona un rango y Ctrl + clic añade días sueltos.
- La selección filtra todas las gráficas y abre, debajo de la zona, el detalle: sesiones, pausas y salidas de esos días.

La intensidad tiene cinco niveles. En cada calendario se elige una o varias medidas: palabras escritas, avance, tiempo trabajado, sesiones, metas alcanzadas o porcentaje de un objetivo. Cada medida trae unos umbrales editables:

| Nivel | Palabras escritas en el día | Minutos trabajados en el día |
| --- | --- | --- |
| 0 · vacío | 0 | 0 |
| 1 · muy claro | 1 a 249 | 1 a 14 |
| 2 · claro | 250 a 499 | 15 a 29 |
| 3 · medio | 500 a 999 | 30 a 59 |
| 4 · intenso | 1.000 o más | 60 o más |

Con dos o más medidas en el mismo calendario, se calcula el nivel de cada una y se combinan de la forma elegida. Ejemplo de un día con 1.200 palabras (nivel 4) y 20 minutos (nivel 2):

| Combinación | Cuándo sirve | Resultado |
| --- | --- | --- |
| Media (por defecto, redondeada hacia arriba) | Valorar el día en conjunto | 3 |
| La más baja | Exigir que se cumplan todas | 2 |
| La más alta | Que baste con una | 4 |

Cambiar la medida o los umbrales repinta todo el calendario al momento, porque los datos guardados no cambian. Al pasar el ratón se ve el valor de cada medida y el nivel resultante.

**Colocarlos.** Las tarjetas se ordenan agarrándolas por la cabecera y se estiran desde la esquina o desde un borde. Hay tres anchos y tres altos, que se combinan, y se salta al más cercano. También se puede con las flechas del teclado.

**Datos a la vista.** Junto a los días salen los datos de la semana, el mes o el año que se ve. En cada calendario se elige cuáles:

- Cifras: palabras escritas, avance, tiempo trabajado, días escritos, media por día, mejor día, palabras por hora, sesiones y metas alcanzadas.
- Los campos propios de los proyectos, como las páginas. Lo apuntado en una sesión cuenta en el día en que empezó.
- Los proyectos, las etiquetas y las plantillas con los que se ha trabajado: los cuatro primeros, y cuántos más hay.

Se ordenan arrastrándolos o con las flechas. Salen los que caben enteros, empezando por el primero; el que no cabe deja su hueco a los siguientes. La media y el mejor día son de la primera medida del calendario. La media se reparte entre los días escritos; la de tiempo, entre los días con tiempo trabajado, porque se puede revisar sin escribir. De partida: palabras, tiempo, días escritos, media y mejor día.

**Con los filtros del panel,** un calendario que no está casado con nada cuenta solo lo filtrado. El que está casado con otro proyecto, otra plantilla u otra etiqueta no se ve, y un aviso dice cuáles faltan. El que solo mide un objetivo sigue los filtros de ese objetivo.

### Gráficas

Comparten la zona con los calendarios, y se mezclan con ellos. Se pueden añadir tantas como se quiera, moverlas, cambiarlas de tamaño, duplicarlas y borrarlas. Cada una se define con estas elecciones:

1. **Tipo:** barras y líneas, dispersión, circular, mapa de calor, cifra destacada o tabla.
2. **Medidas:** hasta cuatro. Cualquiera de las cifras de palabras, tiempo trabajado, tiempo en pausa, número de sesiones, salidas, tiempo fuera, ritmo, porcentaje de metas alcanzadas o un campo propio. Cada una lleva su **cálculo** (suma, media, máximo o acumulado), su **color** y su **forma** (barras, línea o área), que se pueden mezclar.
3. **Agrupación:** hora del día, día de la semana, día, semana, mes, proyecto, etiqueta, plantilla o aplicación.
4. **Filtros propios:** se suman a los del panel, o la gráfica se desvincula de ellos.

Las medidas con la misma unidad comparten escala. La dispersión lleva dos, una a lo ancho y otra a lo alto, para ver si van juntas.

Al pulsar una barra, un punto o una fila se ven sus cifras y las sesiones de las que sale.

Al agrupar por etiqueta, una sesión cuenta entera en cada una de las suyas. La gráfica avisa de que las barras suman más que el total, y no se ofrece en circular.

El panel trae cuatro gráficas de partida: palabras por día, tiempo por semana, ritmo por hora del día y metas alcanzadas.

### Gráficas de cada sesión

Van en el resumen y en el detalle del historial:

- **Línea de tiempo:** una barra desde que empezó la sesión hasta que terminó, dividida en bloques en orden. El ancho de cada uno es lo que duró. Un color para el tiempo escribiendo y uno por cada programa usado en pausa.
- **Reparto:** barras con la parte de toda la sesión que se ha llevado cada programa.

## Widget de escritorio

El widget es una ventana pequeña y sin marco de la propia aplicación, colocada sobre el escritorio. No usa el panel de widgets de Windows 11, porque ese panel [solo aparece al abrirlo](https://learn.microsoft.com/windows/apps/design/widgets) y aquí la barra debe estar siempre visible.

Es una **pizarra en blanco** donde se ponen paneles (`v0.5.3`). De momento hay un solo widget; varios, en la `v0.5.4`.

| Panel | Qué muestra | Qué permite hacer |
| --- | --- | --- |
| Sesión | Tiempo, palabras y metas de la sesión abierta, o el proyecto y la plantilla de la próxima | Iniciar desde plantilla, pausar, reanudar y finalizar |
| Un objetivo | Su barra, con los datos elegidos | Abrirlo en la aplicación y empezar una sesión con lo que queda para hoy |
| Calendario de objetivos | El mes, con lo que toca cada día | Ver el detalle de un día y abrirlo en la aplicación |

**La pizarra**

- **Pestañas:** las que se quieran, abajo, con el nombre que se quiera. Con una sola no sale la barra. De fábrica hay dos, «Objetivos» y «Sesión», con lo que el widget ya enseñaba.
- **Columnas y grupos:** los paneles van uno debajo de otro o de lado, y se pueden juntar en un grupo, que se mueve entero, lleva nombre y se apila o se pone en fila.
- **El ancho va a saltos,** 280, 440, 600 u 840, tirando de un borde o con las flechas del teclado. Crece solo cuando se pone algo al lado y no cabe, y no baja de lo que ocupa lo que hay de lado. Con el candado puesto no se estira.
- **La sesión es un panel más, pero solo hay uno.** Si ya está puesto, la bandeja ofrece «Traer la sesión aquí». Los demás se pueden repetir.
- **Se edita con el lápiz** de la cabecera o con «Editar el widget», en los ajustes, que lo muestra si estaba quitado. Cada cambio se guarda al momento. Editando, debajo sale una bandeja con lo que se puede poner.
- **Arrastrando:** en medio de otro panel se junta con él; en su borde queda al lado. Sobre una pestaña va a ella, y si se espera un momento, se abre. Sobre «+» estrena una pestaña. Una etiqueta junto al ratón dice lo que va a pasar, y con «Escape» no cambia nada.
- **Con el teclado,** las flechas mueven lo que tiene el foco y, con Mayúsculas, lo juntan con lo de ese lado. El menú «⋯» lleva a otra pestaña, saca del grupo y separa.
- Una pestaña que se queda vacía al llevarse su contenido desaparece. Lo que se quita del widget no se borra.
- Un objetivo archivado o en la papelera no se ve, pero conserva su sitio por si vuelve. Uno nuevo no aparece solo.

**Qué pestaña se ve**

- Se abre en la primera. Si hay una sesión a medias, en la que tiene el panel de la sesión, para continuarla o finalizarla.
- Pasa sola a la de la sesión al empezar una, desde donde sea, y cuando se para al cumplir la meta. Si el widget estaba quitado, vuelve. Empezar una también cierra la edición.
- Al guardar y cerrar el resumen vuelve sola a la que había antes, si no se ha cambiado de pestaña entretanto.
- El resto del tiempo manda la pestaña. Cambiarla no pausa la sesión ni la reanuda: estar en el widget sigue siendo una salida, con el margen de siempre.
- Con una sesión abierta, su pestaña lleva un punto, de color si cuenta y gris si está en pausa.
- **Sin panel de sesión,** al empezar una se abre la aplicación, que es donde se lleva.

**Los objetivos del widget**

- Los cumplidos siguen hasta quitarlos, y los archivados o borrados dejan de salir.
- El de la sesión abierta cambia el botón de empezar por uno que lleva a ella.
- **Datos de cada objetivo** (`v0.4.1`): debajo de su barra salen los que se elijan, en el orden y de la forma que se quiera. Cada objetivo tiene los suyos.
  - Se eligen en la ventana principal, en un panel de su tarjeta. Lo abren «Editar widget», junto a «Editar» en la tarjeta, y el lápiz que lleva cada objetivo al editar el widget. Se guardan al momento, y se conservan aunque el objetivo se quite del widget.
  - Hay diez: lo que llevas, lo que queda para hoy, lo que falta para la meta, cuándo acaba, el tiempo que queda, lo que queda del máximo de horas, sesiones o días, cuándo acabarás a tu ritmo, la ventaja o el retraso, el ritmo que necesitas y el de ahora.
  - Cada uno tiene sus formas: cantidad o porcentaje, fecha corta o con su nombre, días, semanas o días de escritura, al día o por hora…
  - De fábrica salen los dos primeros. Se pueden quitar todos. Uno que ahora no dice nada, como la fecha de un objetivo sin plazo, no ocupa sitio.
- **Calendario pequeño** (`v0.4.1`): otro panel. De fábrica no sale.
  - Es de todos los objetivos en marcha, tengan o no barra en el widget.
  - Cada día enseña lo que toca: si hay trabajo previsto, si es libre y si es una fecha límite. De los días pasados solo sale el número. Debajo del mes, una leyenda dice qué es cada icono.
  - Al pulsar un día sale debajo, para leer, lo hecho y lo que toca en cada objetivo. Al pulsarlo otra vez se cierra.
  - El detalle lleva el mismo botón de abrir que las barras. Abre la ventana principal en «Objetivos», con ese día elegido en el calendario y todos los objetivos a la vista. Si el calendario estaba oculto, lo muestra.
  - Se abre en el mes actual y se puede pasar a otros. No recuerda ni el mes ni el día.
  - Desde aquí no se cambia nada: los días se marcan y se mueven en la ventana principal.

**La ventana**

- Está pegado al escritorio, detrás de las demás ventanas. Nunca toma el foco por su cuenta. Al pulsarlo o arrastrarlo pasa delante y recibe el foco, y vuelve al escritorio al pulsar otra ventana.
- Un clic en el icono junto al reloj trae delante el widget; si está quitado, abre la ventana principal. El menú sale con el botón derecho, y desde él o desde la ventana principal se muestra y se oculta.
- Un botón de silencio, en la cabecera del widget y en la ventana principal, calla de una vez todo lo que suena: las dos ventanas y las alarmas de las metas. Es el mismo en los dos sitios, se recuerda y no cambia los sonidos elegidos.
- Una chincheta lo deja siempre por encima. Se recuerda al cerrar la aplicación.
- Un botón ✕ lo quita, sin cerrar la aplicación ni parar la sesión. Vuelve con «Mostrar widget» o al abrir de nuevo la aplicación.
- Pegado al escritorio, el widget sigue visible con Win + D: el dueño de su ventana es la del escritorio, y por eso sube con ella. No hace falta escuchar los cambios de foco. Si el Explorador de Windows se reinicia, el widget se vuelve a crear.
- Se arrastra con el ratón desde cualquier parte que no sea un botón, también desde las barras. Un candado, siempre en la cabecera, lo bloquea para no moverlo sin querer y lo desbloquea; también se cambia en los ajustes. Bloqueado, los botones siguen funcionando.
- Su tamaño cambia con el zoom y con el ancho elegido. El alto es el de la pestaña que enseña y, si no cabe en la pantalla, se desplaza por dentro. Al crecer no se separa de su cuadro.
- **Dónde aparece:** se elige en los ajustes sobre un dibujo de los monitores, colocados como en Windows, con nueve cuadros en cada uno: esquinas, bordes y centro. Al elegir uno, va allí en el momento.
- **Al arrastrarlo,** se queda donde se suelta hasta que se vuelve a abrir la aplicación o se elige un cuadro. Entonces aparece en el cuadro. Con «Donde lo dejé» vuelve siempre al último sitio.
- Si el monitor elegido no está conectado, pasa al principal, y vuelve al conectarlo.
- La opacidad va del 40 al 100 %. Se puede elegir otra distinta para cuando el ratón está encima o hay una lista abierta, por ejemplo 50 % normalmente y 100 % al pasarlo. De fábrica no cambia.
- El tema puede ser claro, oscuro o el de Windows, y el zoom va del 80 al 150 %. Los dos se eligen por separado para el widget y para la ventana principal. El zoom de la que tenga el foco cambia también con Ctrl y +, − o 0.
- Un botón abre la ventana principal por su primer apartado. Sin una sesión abierta, otros dos van a editar el proyecto y la plantilla elegidos, en la tarjeta del proyecto. La barra de la aplicación tiene los mismos, con un lápiz junto a cada desplegable. La plantilla y el proyecto de la próxima sesión se eligen en desplegables. Durante una sesión el proyecto no se cambia; se puede corregir después, desde el historial.
- Sigue funcionando con la ventana principal cerrada: la aplicación queda en la bandeja del sistema.
- **Arranque con Windows:** una opción en los ajustes, apagada de fábrica, abre la aplicación al iniciar sesión en Windows. Aparecen el widget y el icono junto al reloj, sin la ventana principal. Lo guarda Windows en el registro del usuario, y al desinstalar se quita. Si se desactiva desde el Administrador de tareas, los ajustes lo enseñan apagado.
- Todo lo que hace el widget se puede hacer también desde la aplicación.

**Empezar con un objetivo.** El botón está en cada barra del widget y en la tarjeta del objetivo. Con una sesión abierta, está desactivado. El proyecto y la plantilla del objetivo quedan elegidos para la próxima sesión.

| El objetivo mide | La sesión empieza con |
| --- | --- |
| Palabras | Meta de palabras: lo que queda de la cuota de hoy |
| Tiempo | Meta de tiempo: lo que queda de la cuota de hoy |
| Sesiones, días escritos o un campo propio | Sin meta. Se cierra a mano y se mide al finalizar o al guardar el campo |

- Si el plazo no va por días, se usa lo que toca por sesión. Sin plazo, con la cuota hecha o en un día sin escritura, empieza sin meta.
- El proyecto es el del objetivo o, si no tiene, el elegido. Las demás opciones salen de la plantilla del objetivo o, sin ella, de las normales. Si el objetivo filtra por etiqueta o por aplicación, se añaden, para que la sesión cuente en él.

Tener la aplicación en segundo plano o el widget visible no registra nada. Solo se cuenta desde que se inicia una sesión hasta que se pausa o finaliza.

## Datos: modelo SQLite

Todo vive en un único archivo SQLite local. Se guardan los hechos (horas, pausas, palabras) y los totales se calculan al consultar, así nunca se contradicen. El SQL completo está en el anexo.

| Tabla | Qué guarda |
| --- | --- |
| `proyecto`, `etiqueta` | Proyectos y etiquetas |
| `aplicacion` | Programas configurados y su papel: escritura o apoyo |
| `campo`, `sesion_campo` | Campos propios de cada proyecto y lo apuntado en cada sesión |
| `plantilla` | Configuraciones para empezar sesiones, generales y de cada proyecto |
| `sesion` | Inicio, fin, días que toca, estado, metas, momento en que se alcanzó cada una y qué hacer al salir |
| `pausa` | Inicio, fin, origen y motivo de cada pausa |
| `tramo_foco` | Cada rato con el foco en un programa, también en pausa; de aquí salen las salidas y el reparto del tiempo |
| `registro_palabras` | Palabras escritas, borradas, modificadas y pegadas, por aplicación y minuto |
| `objetivo`, `objetivo_etiqueta` | Medida, filtros, periodo y días de escritura de cada barra |
| `objetivo_meta` | La meta de cada objetivo desde cada día |
| `objetivo_plazo` | Los plazos de cada objetivo: fecha, horas, sesiones, días o ritmo |
| `dia_libre` | Días sin trabajo asignado, para un objetivo o para todos |
| `dia_escritura` | Días en los que se escribe en un objetivo aunque no toque por su día de la semana, o en los que se hace el trabajo de varios |
| `objetivo_traslado` | Lo hecho que en un objetivo se apunta a otro día, o que se ha quitado del suyo |
| `objetivo_jornada` | De qué día viene el trabajo que se ha llevado a otro |
| `objetivo_sesion` | Sesiones de dos días marcadas para contar también en el segundo |
| `calendario`, `calendario_medida`, `calendario_etiqueta`, `calendario_dato` | Los calendarios del panel: qué miden, sus niveles, sus filtros, su tamaño y los datos que enseñan |
| `grafica`, `widget`, `exportacion` | Configuración de lo que se ve y se exporta |
| `ajuste` | Preferencias generales |

- **Fechas:** las horas se guardan en UTC y se muestran en la hora local. `dia` es la fecha local en que se escribió, con cambio de día a medianoche.
- **Una fila por minuto:** los registros de la misma aplicación y minuto se agrupan. La fila se corta antes si llega la medianoche, cambia el estado de la sesión o se alcanza una meta, para separar bien el antes y el después.
- **Sin texto:** la base guarda cifras, nunca lo que se ha escrito.
- **Copias de seguridad:** una al día, conservando las 30 últimas, en una carpeta a elegir. Se comprueba si falta al abrir la aplicación y al iniciar o finalizar una sesión.
- **Proyectos:** se pueden archivar, sin perder nada, o borrar, y entonces van a la papelera con sus registros.
- **Papelera:** la fecha de borrado es una columna de cada tabla, `borrado_en`. Los totales se suman siempre con vistas que dejan fuera lo borrado.
- **Una sola aplicación abierta:** al abrirla otra vez se muestra la que ya estaba, para que no escriban dos en la misma base.
- **Cambios de versión:** el esquema se actualiza con migraciones numeradas y una copia previa automática.

## Exportación a Excel

Hay dos exportaciones, juntas en un mismo `.xlsx` o por separado.

**Datos completos.** Una hoja por tabla, con nombres legibles en lugar de identificadores, fechas y números con formato real, y filtros activados. Incluye dos hojas ya calculadas: una fila por sesión y una fila por día.

**Informe a medida.** Se elige qué entra y en qué orden:

- Tablas de resumen con su medida, agrupación y filtros, igual que las gráficas del panel.
- Gráficos nativos de Excel, editables después, no imágenes.
- Los calendarios elegidos, como celdas coloreadas.
- El estado de los objetivos seleccionados.
- El rango de fechas, los proyectos y las etiquetas.

Cada informe se puede guardar con nombre y repetir con un clic. Cualquier gráfica del panel tiene además un botón «Añadir a un informe».

La exportación va en un solo sentido: cambiar el Excel no modifica los datos de la aplicación.

## Tecnología y requisitos técnicos

La aplicación se construye con Tauri 2: un núcleo en Rust que está siempre encendido y pesa poco, e interfaz en Angular que solo se carga cuando hace falta. Pasa muchas horas abierta, así que el consumo manda sobre la comodidad de usar un solo lenguaje.

| Criterio | Tauri + Angular | Electron + Angular |
| --- | --- | --- |
| En segundo plano, sin ventanas | Solo el núcleo en Rust | Node y procesos de Chromium siempre cargados |
| Con ventanas abiertas | Usa el navegador del sistema; la ventaja se reduce | Usa su propio navegador |
| Tamaño del instalador | Pocos megas | Más de 80 MB |
| Widget pegado al escritorio | [Viene de serie](https://v2.tauri.app/release/@tauri-apps/api/v2.0.0-alpha.9/) | Hay que programarlo |
| Lenguajes | TypeScript y Rust | TypeScript |
| Mac y Linux | Sí | Sí |

El precio es Rust. Se compensa dejando el núcleo pequeño, probado y explicado, y toda la parte visual en Angular.

```mermaid
flowchart LR
  T[Teclado, solo en sesión] --> N
  F[Programa con foco, solo en sesión] --> N
  subgraph N[Núcleo en Rust]
    C[Conteo de palabras]
    S[Sesiones y alarmas]
    Q[Consultas e informes]
  end
  N <--> P[Panel en Angular]
  N <--> W[Widget en Angular]
  N --> X[Excel .xlsx]
  N <--> D[(SQLite local)]
```

Solo el núcleo escribe en la base de datos. Por eso la ventana principal se puede cerrar sin que se pare nada.

| Pieza | Propuesta |
| --- | --- |
| Base | Tauri 2 en su versión estable, no la 3, que sigue en pruebas |
| Interfaz | Angular sin `zone.js`, y ECharts cargando solo los tipos de gráfica usados |
| Componentes de la ventana principal | spartan/ui con Tailwind CSS 4. Necesita `@angular/cdk`, `@angular/forms`, `luxon`, `tw-animate-css` y una utilidad para combinar clases. El widget no carga nada de esto: cada ventana se compila por separado |
| Iconos | Lucide, con `@ng-icons/lucide` |
| Teclado en Windows | Raw Input, [más ligero que interceptar las teclas](https://learn.microsoft.com/sv-se/archive/blogs/alejacma/global-hooks-getting-lost-on-windows-7) y sin frenar a otros programas |
| Programa con foco | El aviso de Windows de [cambio de ventana activa](https://devblogs.microsoft.com/oldnewthing/20131202-00/?p=2503), sin preguntar cada poco |
| Base de datos | SQLite con `rusqlite` |
| Elegir carpetas | `tauri-plugin-dialog`, oficial de Tauri |
| Evitar abrirla dos veces | `tauri-plugin-single-instance`, oficial de Tauri |
| Excel | [`rust_xlsxwriter`](https://docs.rs/rust_xlsxwriter/), que crea gráficos nativos |
| Instalador | NSIS, un `.exe` normal |
| Calidad del código | Pruebas automáticas, `clippy` y `rustfmt` en Rust, ESLint en Angular, todo en GitHub Actions |

### Consumo

Estos límites son una guía, no un tope: hay que tener presente la optimización, medir y anotar el resultado, pero pasarse un poco no impide sacar una versión. Se comprueban en la fase 0 y antes de cada versión, sumando todos los procesos de la aplicación, incluidos los del navegador del sistema.

| Situación | Memoria | CPU |
| --- | --- | --- |
| En la bandeja, sin ventanas ni sesión | Menos de 20 MB | 0 % |
| Sesión activa con el widget visible | Menos de 120 MB | Menos del 1 % |
| Panel abierto | Menos de 300 MB | Menos del 1 % en reposo |

- **Memoria** es el espacio de trabajo privado, la cifra del Administrador de tareas. No repite lo que los procesos comparten, así que se puede sumar.
- **CPU** es el porcentaje sobre todo el equipo. «0 %» quiere decir menos de 0,1 %.
- **Medido en la v0.4.0**, con una sesión activa: 70 MB mirando la sesión y 74 mirando los objetivos. La CPU no pasa del 0,1 %. En la `v0.4.1`, con el calendario puesto, 78 MB de media y 81 de máximo, con la misma CPU. Antes de compartir proceso, en reposo, gastaba 101 MB.
- El widget gasta más cuantos más píxeles pinta: con el zoom al 150 % o con la pantalla de Windows a una escala alta se pasa unos megas. Se admite.
- La fila «Panel abierto» se comprueba a partir de la fase 4, que es cuando existe el panel.

Para cumplirlos:

- **Nada pregunta en bucle.** El teclado y el foco llegan por avisos del sistema, y fuera de sesión están desconectados.
- **Cerrar el panel lo destruye**, no lo esconde. Su memoria se libera y al reabrirlo tarda un instante más.
- **Todas las ventanas comparten proceso y dibujan sin la tarjeta gráfica.** Se le pide al motor web con los mismos argumentos en todas (`MOTOR`, en `widget.rs`). Las animaciones van igual de fluidas.
- **El widget** no carga ni el panel ni la librería de gráficas. Solo se redibuja cuando cambia un dato, como mucho una vez por segundo.
- **Las palabras se acumulan en memoria** y se guardan juntas cada 10 segundos, y siempre al pausar o finalizar.
- **Los cálculos se hacen en SQLite**, que devuelve a la interfaz solo el resultado.

El widget es la pieza crítica, porque está visible todo el día. Si en la fase 0 supera su límite, se dibuja directamente desde Rust, sin navegador: son barras, números y cuadritos.

### Cómo se organiza el código para entenderlo

- **`nucleo` (Rust):** las reglas de conteo, sesiones, objetivos y calendarios. Sin nada de Tauri ni de Windows, y con pruebas que sirven de ejemplo.
- **`sistema` (Rust):** lo que cambia según el sistema operativo: teclado y foco. Portar la aplicación es escribir otra versión de esta carpeta.
- **`datos` (Rust):** SQLite, migraciones, consultas y Excel.
- **`interfaz` (Angular):** el panel y el widget.

El Rust se escribe sencillo y con comentarios, aunque quede algo más largo. Cada fase termina con una explicación corta en `docs/`: qué hace cada archivo nuevo, por qué se ha hecho así, qué conceptos de Rust aparecen y cómo seguir un dato desde la tecla hasta la gráfica.

### Privacidad del teclado

Escuchar el teclado de todo el sistema es delicado, así que estas reglas no son opcionales:

- Solo se escucha con una sesión activa y, si hay aplicaciones elegidas, con una de ellas delante. El resto del tiempo el teclado está desconectado, no ignorado.
- En una pausa se sigue atendiendo a qué programa está delante, para reanudar y para saber en qué se va el tiempo. El teclado está desconectado: en una pausa a mano, o si hay que esperar a un clic, ni siquiera se conecta al volver a la aplicación de escritura.
- Mientras se enseña el resumen, o sin sesión, no se escucha nada.
- Cada tecla se clasifica al llegar como letra, separador, borrado o movimiento, y se descarta. Nunca se guarda ni se escribe en registros de errores.
- El widget y la bandeja muestran siempre si se está contando.
- Las webs del navegador solo se miran si se activa la opción, y solo se guarda el dominio.

Hay dos riesgos que probar pronto. Un antivirus puede desconfiar de un programa sin firmar que lee el teclado, y Windows puede impedir la lectura si el editor se abre como administrador.

### Llevarla a Mac y Linux

| Sistema | Qué cambia |
| --- | --- |
| Mac | Otra versión de `sistema`. El usuario debe dar [permiso de accesibilidad](https://github.com/narsil/rdev) para leer el teclado |
| Linux con X11 | Otra versión de `sistema`, sin permisos especiales |
| Linux con Wayland | [No permite saber qué ventana está activa](https://www.npmjs.com/package/get-windows), y leer el teclado global también está restringido |

Wayland es una limitación del sistema que afecta igual a cualquier tecnología. Allí haría falta otra vía, como un complemento de Obsidian que avise a la aplicación.

### Dónde desarrollar

Lo más cómodo es hacerlo en Windows, con Claude Code instalado en Windows y no dentro de WSL, porque el teclado, el foco, el widget y el consumo solo se pueden probar allí. En Linux se puede avanzar con el núcleo, los datos y la interfaz, simulando las pulsaciones.

En Windows hacen falta Git, GitHub CLI, Node.js, Rust y las [herramientas de compilación de C++ de Microsoft](https://v2.tauri.app/start/prerequisites), con la opción «Desarrollo para el escritorio con C++».

### Requisitos

- Funciona sin internet, sin cuenta y sin enviar datos a ningún sitio.
- Un corte de luz no pierde más de los últimos 10 segundos de sesión.
- El widget refleja cada palabra en menos de 1 segundo, sin retrasar la escritura.
- El panel abre en menos de 2 segundos con cinco años de datos.
- Cumple los límites de memoria y CPU de la tabla de consumo.
- Interfaz en español, con los textos separados del código por si se traduce.
- Windows 11 como sistema de referencia, sin nada de Windows fuera de la carpeta `sistema`.

## Repositorio e instaladores

Todo el proyecto vive en una sola carpeta, que es también el repositorio de GitHub: [m0usedev/seguimiento-escritura](https://github.com/m0usedev/seguimiento-escritura). Es público, así que no puede contener datos personales, claves ni textos propios.

```text
seguimiento-escritura/
  CLAUDE.md             normas para Claude Code
  DESIGN.md             cómo se ve, se mueve y suena
  README.md             qué es y cómo se arranca
  CHANGELOG.md          qué trae cada versión
  docs/                 requisitos.md, las demos de diseño y la explicación de cada fase
  interfaz/             Angular: panel y widget
  src-tauri/            ventanas, bandeja y configuración del instalador
  crates/
    nucleo/             reglas de conteo, sesiones y objetivos
    sistema/            teclado y foco de cada sistema operativo
    datos/              SQLite, consultas y Excel
  .github/workflows/    pruebas y publicación automáticas
```

La base de datos y las copias de seguridad no están aquí: se guardan en la carpeta de datos del usuario de Windows y nunca se suben a GitHub.

### Qué se genera

| Archivo | Para qué |
| --- | --- |
| Instalador `.exe` | La forma normal de instalar: accesos directos, arranque con Windows y desinstalador |
| `.exe` portable | Abrir la aplicación sin instalarla; necesita WebView2, que Windows 11 ya trae |
| `.dmg`, `.deb` o AppImage | Mac y Linux, cuando se porte |

### Ramas, commits y versiones

Los gestiona Claude Code. El usuario solo prueba cada fase en Windows y da el visto bueno; con ese único «vale» se integra, se etiqueta y se publica.

- **`main`** siempre funciona. Nunca se trabaja directamente en ella.
- **Una rama por fase**, como `fase-1-conteo`, y una por arreglo suelto, como `arreglo-pausa-al-salir`.
- **Commits pequeños**, uno por cambio con sentido, con las pruebas pasadas y el mensaje en español: `nuevo: pausa automática al salir de la aplicación`.
- **Una pull request por fase**, con qué cambia, qué se ha comprobado y qué hay que probar a mano.
- **`CHANGELOG.md`** cuenta en lenguaje normal qué trae cada versión.

| Momento | Versión |
| --- | --- |
| Fase 0 aprobada | `v0.1.0` |
| Cada fase siguiente, de la 1 a la 5 | `v0.2.0` a `v0.6.0` |
| Fase 6 aprobada | `v1.0.0` |
| Un arreglo o un cambio de diseño entre fases | Sube el último número, como `v0.2.1` |
| Entregas de la fase 3 | `v0.3.5`, `v0.3.6`, `v0.4.0`, `v0.4.1`, `v0.4.2` y `v0.4.3` |
| Entregas de la fase 4 | `v0.5.0`, `v0.5.1`, `v0.5.2`, `v0.5.3` y `v0.5.4` |

### Cómo se publica una versión

1. Claude Code genera el instalador desde la rama de la fase y el usuario lo prueba.
2. Con el visto bueno, integra la rama en `main`, actualiza el número de versión y crea la etiqueta.
3. GitHub Actions pasa las pruebas y compila en Windows con [`tauri-action`](https://github.com/tauri-apps/tauri-action).
4. Claude Code comprueba que ha terminado bien y publica la versión con sus `.exe`.

También se puede generar el instalador en el propio ordenador con `tauri build`.

### Aviso de Windows al instalar

Sin firma digital, Windows muestra una advertencia al abrir un `.exe` descargado y hay que elegir «Ejecutar de todas formas». Para uso propio basta con eso. Hay una excepción: si está activado el Control inteligente de aplicaciones de Windows 11, [bloquea los programas desconocidos sin firmar](https://v2.tauri.app/distribute/sign/windows/) y no permite excepciones. Conviene comprobarlo en la fase 0. La firma cuesta dinero y solo compensa si se reparte a más gente.

## Ideas añadidas

Estas propuestas no estaban en la idea original. Se pueden quitar sin afectar al resto.

### Recomendadas para la primera versión

- **Modo revisión:** para sesiones de corregir. La meta es de tiempo o de palabras modificadas, y borrar no resta.
- **Aviso de inactividad:** tras 5 minutos sin cambios, pregunta si se quiere pausar y ofrece descontar ese rato.
- **Racha con descansos:** días seguidos escribiendo; los días libres no la rompen.
- **Atajo de teclado global:** iniciar, pausar y finalizar sin salir de Obsidian.

### Para más adelante

- **Progreso por capítulo:** una barra por capítulo con su propia meta, eligiendo el capítulo al empezar la sesión.
- **Curva de objetivo:** línea ideal frente a línea real hasta la fecha límite, útil para retos de un mes.
- **Sesiones por ciclos:** bloques de trabajo y descanso encadenados, tipo pomodoro.
- **Valoración de la sesión:** nota de energía o ánimo del 1 al 5, para cruzarla con el ritmo.
- **Comparativas y récords:** esta semana frente a la anterior, mejor día y sesión más larga.
- **Resumen semanal:** una notificación el domingo con lo escrito y lo que falta.
- **Papelitos fuera del widget:** que el premio salga del recuadro. Un widget no puede dibujar fuera de su ventana, así que necesita otra transparente encima, que deje pasar los clics. Antes hace falta una prueba técnica: con otra ventana web se pasaría del límite de memoria, así que habría que dibujarla desde Rust.
- **Hitos:** metas intermedias dentro de un objetivo, cada una con su plazo, como «primer acto, 30.000 palabras, antes de marzo».

## Plan por fases para Claude Code

Cada fase deja algo que ya se puede usar y no se empieza la siguiente hasta cumplir su condición. La fase 0 va primero porque el widget y la lectura del teclado en Windows son los mayores riesgos técnicos.

| Fase | Qué se construye | Terminada cuando |
| --- | --- | --- |
| 0. Prueba técnica | Una ventana sin marco pegada al escritorio que cuenta las palabras tecleadas en Obsidian, y el primer instalador | El número sube al escribir en Obsidian y no al escribir en WhatsApp; la ventana sigue visible tras Win + D; el antivirus no la bloquea; el consumo medido está dentro de los límites; se instala y se desinstala con el .exe |
| 1. Conteo y datos | Proyectos, aplicaciones, conteo por teclado, base de datos y copias | Escribir 1.000 palabras, borrar 2 y escribir 2 da 1.002 escritas y 1.000 de avance. Sin sesión activa no se guarda nada |
| 2. Sesiones | Plantillas, cronómetro, pausas, salidas, alarmas, tiempo extra y recuperación | Salir a otro programa pausa y volver reanuda. Si se mata el proceso a mitad de sesión, se puede continuar o finalizar sin perder más de 10 segundos |
| 3. Objetivos y widget | Barras de progreso, plazos, plan y estados, widget con los objetivos y la sesión y su posición en pantalla, webs del navegador, bandeja y arranque con Windows | El widget aparece al reiniciar en la posición elegida. Con la opción de webs apagada no se guarda ninguna. Los ejemplos del plan y de la sesión de 23:30 a 00:30 dan las cifras de este documento |
| 4. Panel | Varios calendarios configurables, selección de días, filtros y gráficas | Las gráficas cuadran con las sesiones para los mismos filtros, y un calendario de palabras y otro de tiempo conviven con los mismos datos |
| 5. Excel | Datos completos e informes a medida | El archivo abre en Excel sin avisos y sus totales coinciden con el panel |
| 6. Remates | Ideas recomendadas e instalador | Se instala y actualiza en un Windows limpio conservando los datos |
| 7. Muestrario | Con la aplicación acabada, una página con sus paletas de colores, todos sus elementos y todos sus sonidos, para revisarlos y cambiarlos | Cada color y cada sonido se ha revisado, y lo elegido está en la aplicación y en `DESIGN.md` |

### El muestrario (fase 7)

Una página HTML aparte, que no va dentro de la aplicación y sale de su mismo código:

- **Colores:** las paletas clara y oscura, con el nombre de cada color y dónde se usa. Se proponen variantes y se elige.
- **Elementos:** uno de cada: botones, campos, casillas, desplegables, calendarios, avisos, tarjetas y barras, en todos sus estados.
- **Sonidos:** una fila por sonido. En la primera columna, el actual; en las demás, alternativas. Se oyen al pulsarlas y también sobre un elemento de verdad, como un calendario por el que pasar el ratón. De cada fila se elige una.

Referencias que pidió revisar el usuario antes de proponer nada (1 de enero de 2027):

- **Paleta Jellybeans**, el tema de colores para terminal: como punto de partida para las variantes de color.
- **[HabitKit](https://habitkit.app):** para el diseño de la interfaz.

Son para inspirarse: lo que se tome de ellas se elige en el muestrario y se apunta en `DESIGN.md`.

Con lo elegido se hace una versión nueva.

La fase 3 se hizo en seis entregas. Cada una tuvo su rama, su instalador y su visto bueno:

| Entrega | Qué trae |
| --- | --- |
| `v0.3.5` | Posición del widget, arranque con Windows y webs del navegador |
| `v0.3.6` | Objetivos: barras, plazos, plan, estados, días libres, calendario de todos y sesiones que cruzan la medianoche |
| `v0.4.0` | El widget con dos vistas, objetivos y sesión; empezar una sesión con lo que toca hoy y lo que falta hoy en el resumen |
| `v0.4.1` | Calendario pequeño en la vista de objetivos del widget, y elegir qué datos enseña de cada uno |
| `v0.4.2` | Logros: avisos en un lado de la pantalla, que además se guardan |
| `v0.4.3` | Logros de serie: rachas, constancia, récords y progreso. Cierra la fase 3 |

La fase 4 se hace en cuatro entregas, también con su rama, su instalador y su visto bueno:

| Entrega | Qué trae |
| --- | --- |
| `v0.5.0` | Apartado Panel, calendarios configurables, filtros, selección de días y su detalle |
| `v0.5.1` | Gráficas: las cuatro de partida, crear, editar, duplicar y borrar; barras, líneas y áreas con varias medidas, dispersión, cifra destacada y tabla. Pulsar un elemento para ver sus sesiones. Moverlas y cambiarlas de tamaño, en la misma zona que los calendarios. También el filtro de fechas |
| `v0.5.2` | Gráficas circular y mapa de calor; línea de tiempo de cada sesión. Con ella quedan terminadas las estadísticas de la aplicación |
| `v0.5.3` | El widget como pizarra: paneles de sesión, objetivos, calendario y estadísticas, con grupos, pestañas y ancho a saltos. Panel aparte al interrumpir |
| `v0.5.4` | Varios widgets, cada uno con su sitio en la pantalla. Cierra la fase 4 |

**Por dónde vamos** (2 de enero de 2027). Se actualiza al cambiar de paso:

- Publicada: `v0.5.0`, el panel con sus calendarios, integrada en `main`, con su etiqueta y su instalador en GitHub. La fase 3 terminó con la `v0.4.3`.
- **Siguiente paso:** el primero sin marcar de esta lista. Lo decidido está más abajo.
  - [x] Núcleo: los niveles de intensidad y cómo se combinan, con pruebas.
  - [x] Datos: migración 020, las cifras de cada día, el detalle de los días y los calendarios guardados. Cinco años de datos se leen en 0,26 s sin optimizar.
  - [x] Órdenes de Tauri.
  - [x] Interfaz: apartado, filtros, calendarios de semana, mes y año, selección, detalle y configuración.
  - [x] Pruebas de pantalla, `docs/panel.md` y `DESIGN.md`.
  - [x] Pruebas en la aplicación real: `panel`, `objetivos-raton`, `objetivos-dias` y `memoria`, el 2 de enero de 2027. Con el panel abierto y una sesión activa, 106 MB como mucho y 0,13 % de CPU.
  - [x] Instalador generado desde la rama. Lleva todavía el número 0.4.3: la versión se sube con el visto bueno.
  - [x] Rama subida y pull request 15 abierta.
  - [x] Cambios pedidos por el usuario el 2 de enero de 2027, al ver la primera versión. Dio por buena `docs/demo-panel.html`. Programados, con sus pruebas de Rust, Angular y pantalla.
    - Decidido: los huecos de los días de la semana y del mes son cuadrados de color con el número dentro. Se descartaron sin número y con las semanas en columnas, como el año.
    - Decidido: ordenar las tarjetas agarrándolas. Estaba previsto para las gráficas en la `v0.5.2`; los calendarios lo llevan antes.
    - Decidido: con un filtro puesto, lo que no está casado con nada cuenta solo lo filtrado, y lo que está casado con otro proyecto, otra plantilla u otra etiqueta desaparece. Vale para todos los filtros que haya.
    - Decidido: en vez de botones de tamaño, estirar la tarjeta desde la esquina o un borde. Salta entre tres anchos y tres altos, que se combinan. A lo ancho salen los totales al lado; a lo alto, debajo; en las dos direcciones, los cuadrados crecen.
    - Decidido: en cada calendario se elige qué datos se ven junto a los días: cifras, campos propios (como las páginas) y los proyectos, etiquetas y plantillas de ese tiempo. Salen los que caben. La pieza es aparte, para que las gráficas de la `v0.5.1` la usen igual.
    - Decidido el mismo día: esos datos se ordenan, para que en un tamaño pequeño salgan primero los que se quiera.
    - Para más adelante, por estudiar: que una tarjeta pequeña crezca al pasar por encima o al pulsarla.
    - Decidido el mismo día: la media de un calendario de tiempo se reparte entre los días trabajados, no entre los escritos.
  - [x] Pruebas en la aplicación real de lo cambiado, el 2 de enero de 2027: `panel`, `objetivos-raton`, `objetivos-dias` y `memoria`. Con el panel abierto y una sesión activa, 116 MB como mucho y 0,23 % de CPU.
  - [x] Instalador nuevo, generado desde la rama. Sigue llevando el número 0.4.3.
  - [x] Rama subida, probada por el usuario en Windows y con su visto bueno, el 2 de enero de 2027.
  - [x] Número de versión `0.5.0` y `CHANGELOG.md`.
  - [x] Pull request 15 integrada en `main`.
  - [x] Etiqueta `v0.5.0` creada en el equipo.
  - [x] Etiqueta subida por el usuario.
  - [x] GitHub Actions bien y versión publicada con su `.exe`, el 2 de enero de 2027.
- En marcha: `v0.5.1`, las gráficas. Rama `fase-4-graficas`, creada desde `main`. El detalle está aprobado el 2 de enero de 2027, más abajo.
  - [x] Datos: migración 022, las gráficas guardadas, sus cifras y el filtro de fechas, con pruebas. También se pueden medir los campos propios.
  - [x] Órdenes de Tauri.
  - [x] Interfaz: ECharts, gráficas, formulario y filtro de fechas.
  - [x] Pruebas de pantalla y documentos.
  - [x] Pruebas en la aplicación real: `graficas`, `panel` y `memoria` con `SOLO_PANEL=1`, el 2 de enero de 2027. Con las gráficas a la vista y una sesión activa, 126 MB como mucho y 0,16 % de CPU.
  - [x] Instalador generado desde la rama. Lleva el número 0.5.0: la versión se sube con el visto bueno.
  - [x] Probada por el usuario en Windows el 2 de enero de 2027. Pidió tres cambios y dio por bueno lo demás. El plan está aprobado, y lo decidido, más abajo:
    - [x] Datos y órdenes: migración 023, el orden común, varias medidas por gráfica y las sesiones de cada elemento, con pruebas. Con cinco años de datos y sin optimizar, cuatro medidas tardan 0,45 s.
    - [x] Interfaz: una sola zona de tarjetas, varias medidas, dispersión y pulsar un elemento.
    - [x] Pruebas de pantalla, `docs/panel.md`, `DESIGN.md` y `pruebas-app/README.md`.
    - [x] Pruebas en la aplicación real: `graficas`, `panel` y `memoria` con `SOLO_PANEL=1`, el 2 de enero de 2027. Con tres gráficas a la vista y una sesión activa, 129 MB como mucho y 0,01 % de CPU.
    - [x] Instalador nuevo, generado desde la rama. Sigue con el número 0.5.0.
    - [x] Pedido después por el usuario: «Aplicar filtros» y «Limpiar filtros». Hecho, con pruebas de Angular y de pantalla. `graficas` y `panel`, de la aplicación real, están adaptadas pero sin repetir.
    - [x] Instalador con esos botones.
  - [x] Rama subida por el usuario y pull request abierta: la número 16.
  - [x] Los cambios, probados por el usuario en Windows y con su visto bueno, el 2 de enero de 2027.
  - [x] Número de versión `0.5.1` y `CHANGELOG.md`.
  - [x] Commit de la versión subido por el usuario, y GitHub Actions bien en la pull request.
  - [x] Pull request 16 integrada en `main`, el 2 de enero de 2027.
  - [x] Etiqueta `v0.5.1` creada en el equipo.
  - [x] Etiqueta subida por el usuario.
  - [x] GitHub Actions bien y versión publicada con su `.exe`.
  - [x] Borrada en GitHub la rama `fase-4-graficas`, ya integrada.
- Publicada: `v0.5.2`, la circular, el mapa de calor y la línea de tiempo. Rama `fase-4-estadisticas`, creada desde `main`. El plan está aprobado el 2 de enero de 2027, más abajo.
  - [x] Datos: las reglas y las cifras de las dos gráficas, y los bloques de una sesión, con pruebas.
  - [x] Interfaz: circular y mapa de calor, con su tabla y su elemento al pulsar.
  - [x] Interfaz: línea de tiempo y reparto en barras.
  - [x] Pruebas de pantalla, `docs/panel.md`, `DESIGN.md` y `pruebas-app/README.md`.
  - [x] Pruebas en la aplicación real, con permiso del usuario, el 2 de enero de 2027: solo `graficas`, ampliada con la circular, el mapa de calor y la línea de tiempo. Todo bien.
  - [x] Instalador. Lleva todavía el número `0.5.1`: se sube con el visto bueno.
  - [x] Rama subida por el usuario y pull request abierta: la número 17.
  - [x] Probada por el usuario en Windows y con su visto bueno, el 2 de enero de 2027.
  - [x] Número de versión `0.5.2` y `CHANGELOG.md`.
  - [x] Commit de la versión subido por el usuario, y GitHub Actions bien en la pull request.
  - [x] Pull request 17 integrada en `main` y etiqueta `v0.5.2` creada en el equipo, el 2 de enero de 2027.
  - [x] Etiqueta subida por el usuario.
  - [x] GitHub Actions bien y versión publicada con su `.exe`, el 2 de enero de 2027.
  - [x] Borrada en GitHub la rama `fase-4-estadisticas`, ya integrada.
- En marcha: `v0.5.3`, las estadísticas en el widget. Rama `fase-4-widget-estadisticas`, creada desde `main`.
  - [x] Muestra con cuatro alternativas, que se pueden mover, agrupar y estirar: `docs/demo-widget-estadisticas.html`.
  - [x] Elegidas la 3 y la 4 juntas, con el ancho a saltos. Lo decidido está en el apartado de la `v0.5.3`.
  - [x] Segunda muestra, con los gestos de agrupar, poner al lado y sacar del widget: `docs/demo-widget-grupos.html`.
  - [x] El usuario cambia la idea de base: el widget es una pizarra, con pestañas, y la sesión es un panel más.
  - [x] Tercera muestra, con eso y con sesiones simuladas: `docs/demo-widget-pizarra.html`. Es la que vale.
  - [x] Probada por el usuario: le gusta todo, menos lo que sale al interrumpir.
  - [x] En la misma muestra, al interrumpir sale un panel aparte, solo con la sesión.
  - [x] Probado y aprobado por el usuario el 2 de enero de 2027, con lo que se proponía.
  - [x] Plan detallado, en el apartado de la `v0.5.3`.
  - [x] Visto bueno del usuario al plan y a sus tres propuestas, el 2 de enero de 2027.
  - [x] 1. Datos: migración 024 y `pizarra.rs`, con pruebas. La interfaz todavía no lo usa: el widget sigue con las tablas de antes, que se quitan con la migración 025 en el paso 3.
  - [x] 2. Memoria medida el 2 de enero de 2027, con estadísticas dibujadas por la prueba: 73 MB como hoy, 94 a 840 px y 96 como mucho con seis o doce estadísticas. La CPU no pasa del 0,18 %. Cabe, así que se sigue. Al acabar se repite con las de verdad, en `memoria`.
  - [x] 3. La pizarra: pestañas, columnas, grupos, paneles y anchos. Empezar una sesión abre su pestaña, y los datos ofuscados tapan solo la sesión. La migración 025 quita la lista de antes.
  - [x] 4. Editar con el lápiz: arrastrar, teclado, menú «⋯», pestañas y el botón de los ajustes. El 3 y el 4 se hicieron juntos, el 2 de enero de 2027, porque sin la lista de antes hacía falta otra forma de elegir. Con pruebas de Rust, Angular y pantalla (`vista/pizarra.mjs`). En la aplicación real no se ha probado todavía: `widget-objetivos` y `memoria` están adaptadas, sin pasar. Se pide permiso al entregar.
  - [ ] 5. Estadísticas en pequeño. Es lo siguiente. La pizarra ya guarda `cifras_hoy`, `grafica` y `calendario_panel`, pero la bandeja no los ofrece y `pagina.html` no los pinta. Empieza por ahí.
  - [ ] 6. El panel al interrumpir.
  - [ ] 7. Pruebas, documentos e instalador.
- Qué leer: este documento, `DESIGN.md`, `docs/objetivos.md`, `docs/widget-de-objetivos.md`, `docs/panel.md`, `docs/fase-3.md` y `pruebas-app/README.md`.
- `git push` lo hace siempre el usuario, porque está denegado a Claude: subir ramas y etiquetas, y borrar ramas en GitHub. Hay que darle la orden exacta.
- Antes de las pruebas en la aplicación real hay que volver a compilar la de desarrollo: en `target/release` está la normal.
- Por vigilar: «se arrastra desde una barra», de `widget-objetivos`, falló en una de tres pasadas porque el widget se movió menos de lo esperado. No se sabe la causa. El usuario probó el widget a mano y va bien.

Decidido para la fase 4, el panel:

- **Cada día recibe lo hecho en él,** también en las sesiones que cruzan la medianoche. En los totales cuentan una vez.
- **Lo añadido a mano** cuenta al filtrar por proyecto, pero no con etiquetas o plantilla, porque no tiene sesión. Con varias etiquetas basta con que la sesión tenga una. Como en los objetivos.
- **Una sesión abierta** cuenta con lo que ya tiene guardado.
- **Metas alcanzadas:** las de tiempo y palabras de las sesiones, en el día en que se alcanzaron.
- **Porcentaje de un objetivo:** en uno diario, lo hecho ese día sobre su meta de entonces. En los demás, lo que se llevaba del periodo al acabar el día.
- **Umbrales de fábrica** de las demás medidas: avance, como palabras; sesiones y metas, 1, 2, 3 y 4; porcentaje, 1, 50, 75 y 100.
- **De partida:** dos calendarios, palabras y tiempo, uno al lado del otro y en el mes actual.
- **El filtro de fechas** llega con las gráficas, en la `v0.5.1`: antes no haría nada.
- **Selección:** una sola para todos los calendarios. Con el teclado, Mayús + flechas y Ctrl + Espacio.
- **«Añadir a un informe»** espera a la fase 5.
- **Un calendario borrado** se recupera con «Deshacer», pero no sale en la papelera: no tiene datos, solo lo que se eligió para verlos.
- **Las pausas y las salidas** de los días elegidos van enteras al día en el que empiezan.
- **El porcentaje de un objetivo** no se filtra con la barra del panel: el objetivo ya dice qué cuenta en él.

Decidido para la `v0.5.1`, las gráficas (2 de enero de 2027):

- **Se crean, editan, duplican y borran** con «Deshacer». La gráfica cambia mientras se configura.
- **Se mueven y se estiran** como los calendarios, con las mismas piezas. Estaba previsto para la `v0.5.2`.
- **Solo se ofrecen combinaciones con sentido.** El acumulado, por ejemplo, solo por día, semana o mes.
- **La media** se reparte entre los días con actividad, como en los calendarios. **El máximo** es el del mejor día.
- **El ritmo y el porcentaje de metas** no se suman: se calculan con los totales de cada grupo. Las metas son de sesiones terminadas, en el día en que empezaron.
- **Por horas,** el tiempo se reparte entre las horas en las que se trabajó. Las pausas, las salidas y las sesiones van a la hora en que empezaron. Lo añadido a mano no cuenta, porque no se sabe su hora.
- **Por aplicación** solo se ven las palabras: es lo único que se guarda de cada programa de escritura.
- **Lo que no tiene etiqueta, plantilla o aplicación** sale aparte, para que las barras no escondan nada.
- **Desvinculada,** una gráfica no hace caso del proyecto, la plantilla ni las etiquetas del panel. Las fechas y los días elegidos le afectan igual.
- **De partida:** palabras por día, tiempo por semana y ritmo por hora del día, en barras, y el porcentaje de metas alcanzadas como cifra destacada.
- **Fechas:** últimos 7, 30 o 90 días, este año, todo o entre dos fechas. De partida, 30 días. Se recuerda, y los días elegidos en un calendario mandan sobre él.
- **Filtros de cada gráfica:** se suman a los del panel, o se desvincula de ellos. Las que son de otra cosa desaparecen, como los calendarios.

Cambios pedidos al probar la `v0.5.1` (2 de enero de 2027):

- **Una sola zona.** Los calendarios y las gráficas son lo mismo: paneles de datos. Comparten cuadrícula y orden, y se mezclan como se quiera. Se descarta lo de antes, las gráficas debajo de los calendarios. Al actualizar, primero van los calendarios y luego las gráficas.
- **Un solo botón, «Nueva tarjeta»,** que pregunta qué se quiere añadir.
- **El detalle de los días elegidos** va debajo de toda la zona.
- **Los mismos altos** para todas las tarjetas, para que queden alineadas. Solo la cifra destacada es más baja.
- **Varias medidas en una gráfica,** hasta cuatro. Cada una con su cálculo, su color y su forma: barras, línea o área, que se mezclan. La cifra destacada sigue con una sola.
- **Superpuestas, con una escala por unidad.** Las que se miden en lo mismo comparten escala. La primera unidad va en el eje izquierdo, la segunda en el derecho y las demás sin eje. Todas empiezan en cero. Se descartaron las franjas, una medida debajo de otra, y elegir entre las dos cosas. Cambia la regla de un solo eje de `DESIGN.md`. Que dos medidas de distinta unidad se crucen no significa nada: para la relación está la dispersión.
- **Por proyecto, etiqueta, plantilla o aplicación** solo hay barras: una línea entre proyectos no tiene sentido.
- **La dispersión se adelanta** de la `v0.5.2`. Dos medidas, una a lo ancho y otra a lo alto, y un punto por día, semana o mes. Sin acumulado: dos cosas que solo crecen parecen siempre relacionadas.
- **Al pulsar un elemento** de una gráfica, su tarjeta pasa a la tabla con solo esa fila y, debajo, sus sesiones. Lo añadido a mano sale aparte. Se descartaron enseñar solo la fila y marcarla en la tabla entera.
- **Un campo en la papelera** se quita de la gráfica hasta que vuelve. Si era lo único que enseñaba, la gráfica no se ve.
- **«Aplicar filtros» y «Limpiar filtros».** Antes cada filtro se aplicaba al tocarlo. Ahora se eligen todos, fechas incluidas, y se aplican a la vez. Limpiar es inmediato y deja los últimos 30 días. Los filtros propios de una tarjeta siguen igual: se ven al momento y se guardan con ella.
- **El cuarto color de las gráficas** pasa de ocre a granate. Con cuatro medidas juntas, quien no distingue bien el rojo del verde confundía el ocre con el naranja del segundo.

Plan de la `v0.5.2`, aprobado por el usuario el 2 de enero de 2027. Sin dependencias nuevas ni cambios en la base de datos:

- **Circular:** un anillo con el total en el centro. Una sola medida, sumada y repartida por proyecto, plantilla o aplicación. Hasta cinco partes, y el resto junto en «Otros».
- **No se ofrece en circular** lo que no se puede repartir: el ritmo, las metas y el avance, que puede ser negativo. Por etiqueta tampoco, porque una sesión con dos contaría dos veces.
- **Mapa de calor:** los siete días de la semana en filas y las 24 horas en columnas. Una sola medida, de las que tienen hora: las metas y los campos propios no la tienen.
- **Su color** va en proporción a la mejor hora, sin umbrales que configurar.
- **En las dos,** pulsar una parte o un cuadro enseña su fila y sus sesiones, y se pueden ver en tabla.
- **Línea de tiempo de cada sesión:** una barra con los bloques en orden, un color para el rato escribiendo y uno por cada programa usado en pausa. Al pasar el ratón, qué fue, de qué hora a qué hora y cuánto duró. Vale para las sesiones que ya había.
- **El reparto por programa** pasa de lista a barras, con las mismas cifras.
- **Dónde salen:** en el resumen al finalizar, en el historial y en el detalle de los días del panel.

Pedido para la `v0.5.3`, las estadísticas en el widget (2 de enero de 2027). Se hace cuando estén terminadas todas las secciones de estadísticas de la aplicación:

- **El widget es una pizarra en blanco** donde se ponen paneles: la sesión, cada objetivo, su calendario y cada estadística. Decidido por el usuario el 2 de enero de 2027, después de ver dos muestras.
- **Pestañas:** cada widget tiene las que se quieran, con el nombre que se quiera, también la de la sesión. Con una sola no sale la barra.
- **Varios widgets,** tantos como se quiera. Un panel, un grupo o una pestaña se arrastra fuera y pasa a ser otro widget. Ese gesto se puede quitar en Ajustes.
- **La sesión es un panel más, pero solo hay uno** entre todos los widgets y todas las pestañas, para que nunca se dude de cuál usar. Los demás se pueden repetir.
- **Al empezar una sesión,** desde un objetivo o desde donde sea, se va a donde esté su panel: se abre su pestaña y empieza allí.
- **Sin panel de sesión** funciona como si no hubiera widget: la sesión se lleva en la aplicación.
- **Al interrumpir** sale delante un panel aparte, solo con la sesión: la noticia, las cifras, «Seguir» y «Finalizar». Desaparece al elegir. Los widgets no se mueven, ni cambian de pestaña ni pasan delante. Decidido por el usuario al probar la tercera muestra; antes pasaba delante el widget entero. En la `v0.5.3` sustituye a lo que dice «Interrumpir al cumplir la meta» sobre qué pasa delante.
- **Ese panel,** aprobado por el usuario el 2 de enero de 2027:
  - Sale en la esquina del widget que tiene la sesión. Si está quitado o no hay, en el centro.
  - Sin panel de sesión en ningún widget sale también él, en lugar de la aplicación entera. Así hay una sola regla y sobra el ajuste de qué pasa delante.
  - Se queda hasta que se elige, aunque se vaya a otra ventana. Hoy deja de estar por encima al cambiar de ventana.
- **Los datos ofuscados** tapan solo la sesión, en su panel y en la aplicación. No las estadísticas ni los objetivos, de momento. Cambia lo decidido en la `v0.4.0`, que tapaba también los objetivos en los que cuenta.
- **Dónde aparece cada widget** se elige en Ajustes por separado, sobre el mismo dibujo de los monitores.
- **Grupos:** varios paneles se juntan arrastrando uno muy cerca de otro, y el grupo se mueve entero. Si no se acerca tanto, queda al lado, también en horizontal, sin entrar en el grupo.
- **El ancho** cambia a saltos, no libre: 280, 440, 600 y 840 px en la muestra. El alto se ajusta al contenido.
- **Descartado:** una sección fija para las estadísticas, una lista única en vertical, un widget principal con otro secundario y la sesión como pestaña fija.
- **Visto en la tercera muestra y aprobado por el usuario** (2 de enero de 2027):
  - Se agrupa por cercanía: en medio de un panel se junta, en su borde queda al lado. Las casillas de la segunda muestra no se usan.
  - Si dos widgets eligen el mismo sitio, lo conserva el primero de la lista de Ajustes y los demás van al lado, hacia donde haya más hueco.
  - La ✕ quita el widget de la pantalla sin perder nada, como ahora. Borrarlo se hace en Ajustes.
  - Una pestaña que se vacía al llevarse lo suyo desaparece, y un widget sin pestañas, también.
  - Si el widget de la sesión está quitado al empezar una, vuelve.
  - Se hace en dos entregas: la `v0.5.3`, la pizarra con paneles, grupos, pestañas y anchos en un solo widget; la `v0.5.4`, varios widgets.
- **Por comprobar antes de varios widgets:** cada uno es una ventana más. Hay que medir la memoria con dos y con tres, porque el límite con sesión activa es de 120 MB.

Plan de la `v0.5.3`, aprobado por el usuario el 2 de enero de 2027. Sin dependencias nuevas:

1. **Datos.** Migración 024: pestañas, grupos y paneles del widget, ya preparada para varios widgets. Lo que hay pasa solo a dos pestañas, «Objetivos» y «Sesión», con el mismo orden y el mismo calendario. La base de datos impide que haya dos paneles de sesión.
2. **Medir la memoria pronto,** con un widget ancho y varias estadísticas, antes de seguir. Si no cabe, se para y se decide con el usuario.
3. **La pizarra:** pestañas, columnas, grupos y paneles, ancho a saltos, y la sesión en su panel. Empezar una sesión abre su pestaña. Los datos ofuscados dejan de tapar los objetivos.
4. **Editar,** con el lápiz: arrastrar, agrupar, poner al lado, crear pestañas y ponerles nombre, y todo también con el teclado y con el menú «⋯».
5. **Estadísticas,** dibujadas a mano en pequeño: el widget no carga ECharts. Solo se vuelven a leer al guardar la sesión, cada 10 segundos, y si están a la vista.
6. **El panel al interrumpir:** una ventana pequeña que se crea en el momento y se destruye al elegir, como la de los logros. Conserva la celebración del premio y el freno del teclado.
7. **Cerrar:** pruebas, documentos, instalador y prueba del usuario en Windows.

Decidido con el plan:

- **Qué estadísticas se pueden poner:** «Cifras de hoy» y las gráficas y calendarios que el usuario ya tiene en el Panel, en pequeño. Así no se configuran dos veces. Quedan fuera las tablas y la dispersión, que no se leen en tan poco sitio.
- **Sus fechas:** cada una elige su periodo en el widget; de fábrica, los últimos 30 días. No siguen los filtros del Panel, para que no cambien al tocarlos allí.
- **En Ajustes,** la lista de objetivos del widget se cambia por un botón «Editar el widget», que lo abre en modo edición. Sobra también el ajuste de qué ventana da la noticia.

Decidido para la `v0.4.0`:

- **El widget con dos vistas y empezar con un objetivo:** como se cuenta en «Widget de escritorio». Se probó antes con un widget aparte para los objetivos, y se descartó.
- **Datos ofuscados:** tapaban también las barras y las cifras de los objetivos en los que cuenta la sesión. Desde la `v0.5.3` tapan solo la sesión.
- **En el resumen de la sesión:** una línea por cada objetivo en el que cuenta, como «Novela: quedan 120 palabras para hoy» o «Novela: cuota de hoy hecha». Sin cuota, nada.
- **Al cumplir un objetivo**, su barra pasa al color de premio. No salta nada hasta la `v0.4.2`.
- **Para otra fase:** la racha (6) y el sello (4).

Decidido para la `v0.4.1`, el calendario:

- **Un elemento más de la vista Objetivos:** se pone, se quita y se ordena como una barra, desde el lápiz o los ajustes.
- **Qué enseña y qué pasa al pulsar un día:** como se cuenta en «Los objetivos del widget». Se descartó pintar lo escrito, que es cosa de los calendarios del panel (fase 4).
- **El mes, sin huecos:** ocupa solo las semanas que tiene, aunque el widget cambie de alto al pasar de mes. Reservar siempre seis dejaba demasiado vacío debajo.
- **El silencio, en la cabecera:** antes solo estaba en la vista de la sesión. Para que quepa, la vista Objetivos ya no lleva título: lo dice su pestaña.
- **Leyenda de los iconos:** también la pidió al probarlo. Va siempre a la vista, sin plegar.
- **Abrir un día en la aplicación:** lo pidió el usuario al probar la primera versión. Lleva al calendario de «Objetivos», que es donde se cambian los días.
- **Qué datos se ven de cada objetivo:** lo pidió al probarlo. Cada uno tiene los suyos, y se eligen en la aplicación. Se descartaron un panel dentro del widget y unos datos comunes a todos.
- **Sin herramienta de diseño:** se programa directamente con `DESIGN.md`.

Decidido para la `v0.4.2`, los logros:

- **Qué son:** un elemento independiente, como el logro de un juego, que aparece y desaparece en un lado de la pantalla. Sin papelitos y con sonido opcional. Se va solo, o antes si se pulsa.
- **Cuándo saltan:** con los hitos, las metas de los objetivos y las metas de la sesión que no marcan su fin.
- **Meta principal «ninguna»:** se podrán poner palabras y tiempo sin que ninguna dé la sesión por cumplida. Entonces saltan los dos logros.
- **El widget** sigue celebrando la meta principal como ahora. Los hitos pasan al logro.
- **Se configuran** en cada plantilla o sesión a mano: si salen y si suenan. En los ajustes, cuánto duran en la pantalla.
- **Se desactivan en dos sitios.** En los ajustes, para todas las sesiones, por encima de lo que diga la plantilla. En la vista Sesión del widget y en la barra de la ventana principal, con un botón que vale solo para la sesión abierta, también si se interrumpe y se continúa. No cambia ni la plantilla ni los ajustes.
- **Se guardan siempre**, aunque estén desactivados, y se ven en la sesión finalizada, en el objetivo y en el día. El día es el de la sesión: lo logrado pasada la medianoche es del día en que empezó, como lo demás que se hace en ella.
- **En el resumen,** si estaban desactivados en los ajustes o en la sesión, se ven nada más abrirlo, debajo de lo que falta para hoy. Si salieron en la pantalla, siguen dentro del detalle. Cuenta cómo estaban al finalizar.
- **Si se corrige a qué hora acabó una sesión,** los objetivos logrados después de esa hora se quitan. Los hitos se quedan: las palabras también.
- **Un objetivo** puede avisar con hasta 10 segundos de retraso: se mira al guardar lo escrito, para no añadir nada que gaste mientras se escribe.
- **Con los objetivos** salta al completar lo de hoy y al llegar a la meta, la total o la del periodo. Si son lo mismo, como en un diario, una sola vez. Una cuota de cero no cuenta.
- **Solo por lo hecho en una sesión:** mientras se escribe, al finalizarla o al guardar su resumen. Las palabras añadidas a mano y las correcciones no crean logros ni quitan los que ya hay. Lo que ya estaba cumplido al empezar tampoco salta.
- **Dónde salen:** en la esquina que se elija en los ajustes; de fábrica, abajo a la derecha. En el monitor en el que se está escribiendo.
- **Si coinciden varios,** se apilan hasta tres y los demás esperan un hueco. Se descartó enseñarlos de uno en uno.
- **Con los datos ofuscados** salen sin cifras. Se guardan con ellas.
- **Duran** 5 segundos de fábrica, y se puede elegir de 2 a 30. De fábrica salen y suenan en todas las plantillas.
- **Suenan** con el volumen del widget, y el ajuste «Hitos» de sus sonidos pasa a ser «Logros». Callan si suena a la vez una alarma. Varios juntos suenan una vez.
- **Con la meta principal «ninguna»** no hay barra, la sesión no se interrumpe y lo ofuscado sigue así hasta enseñarlo a mano o finalizar.
- **Las metas de las sesiones antiguas** también salen en las listas. Sus hitos no se guardaron y no se pueden recuperar.
- **Al cerrar la fase:** `docs/fase-3.md` y todas las pruebas de `pruebas-app`.

Decidido para la `v0.4.3`, los logros de serie:

- **Qué son:** logros que no dependen de lo que se configura, sino de la constancia y del historial propio. Se pueden repetir.
- **Rachas:** de objetivos (cumplir todo lo que tocaba) y de escritura (escribir ese día), a los 3, 5, 10, 20, 30, 50 y 100 días seguidos y después cada 50. Semana redonda: todos los días que tocaban en una semana, y cuántas van seguidas.
- **Dentro de la sesión:** concentración, con 25, 50 o 90 minutos sin salir ni pausar. Buen ritmo, con una sesión de al menos 20 minutos un 25 % más rápida de lo habitual.
- **Superarse:** récord (mejor día en palabras, sesión con más palabras o más larga), día grande (el doble de lo normal) y semana en alza (por encima de la media de las 4 anteriores).
- **Progreso y regreso:** cifra redonda de un proyecto (10.000, 25.000, 50.000 palabras y después cada 50.000), de vuelta (escribir tras 7 días o más parado) y remontada (un objetivo con retraso vuelve a estar al día).
- **Los días libres no rompen la racha,** ni los días en que no tocaba nada. Hoy no cuenta como fallo hasta que acaba. Al romperse vuelve a empezar, sin avisar; la mejor queda como marca a batir.
- **Lo habitual** es la mediana de los últimos 30 días escritos. Los que comparan esperan a tener 10 días de historial.
- **Como mucho uno de cada tipo al día,** salvo la concentración, que va por sesión. Cada grupo se puede apagar en los ajustes.
- **Se descarta** premiar la hora a la que se escribe, abrir la aplicación o el número de sesiones: no miden avance.
- **Para otra entrega:** logros creados por el usuario.
- La racha estaba prevista para la fase 6 y se adelanta. Así lo aprobó el usuario el 1 de enero de 2027.

Plan de la `v0.4.3`, aprobado por el usuario el 1 de enero de 2027. Concreta lo que la lista de arriba deja abierto:

- **Qué palabras cuentan:** las escritas con el teclado en sesiones. Pegar un texto o añadir palabras a mano no da récords ni cambia lo habitual. La cifra redonda usa el total del proyecto.
- **Día cumplido:** se hizo lo que pedían todos los objetivos que pedían algo. Si ninguno pedía nada, el día no suma ni rompe. Un día ganado se queda ganado, aunque después se cambie el objetivo; para eso se guarda.
- **Día escrito:** se escribió algo. Un día sin escribir rompe la racha si algún objetivo pedía trabajo. Sin objetivos que repartan por días, la rompe cualquiera que no sea libre para todos. Escribir en un día libre suma.
- **Lo añadido a mano** cuenta para que el día no rompa una racha, pero no hace saltar nada.
- **Concentración:** el rato seguido empieza al arrancar el tiempo o al volver. Una salida más corta que el margen no lo corta. Hace falta haber escrito algo en él.
- **Buen ritmo:** se mira solo al finalizar, con palabras por hora.
- **Semana en alza:** una vez por semana. La media es la de las 4 anteriores, y las que están en blanco no cuentan.
- **De vuelta:** al menos 7 días enteros sin escribir, también si eran libres. La primera sesión de todas no lo es.
- **Lo que ya había al instalarla** cuenta para las rachas y las marcas, pero no crea logros atrasados.
- **Consumo:** las marcas se leen al empezar la sesión. Las rachas solo se calculan al completar algo o con las primeras palabras del día. Ningún reloj nuevo.
- **Base de datos:** la migración 019 rehace la tabla `logro` para admitir los tipos nuevos, sin perder los guardados, y añade los días cumplidos.
- **Dónde se ve la racha:** en el recuento, como pide `DESIGN.md`, y encima de la lista de «Objetivos», con la mejor al lado. Fuera del widget.
- **Si coinciden varios de «Superarse»** (récord de día, récord de sesión, día grande): sale solo el más importante y los demás se guardan.
- **Un grupo apagado en los ajustes** no sale en la pantalla ni a la vista en el resumen, pero se guarda y está en las listas.
- **Récords:** uno al día de cada clase (palabras en un día, palabras en una sesión y duración). Saltan al pasar la marca anterior, y al finalizar se guarda hasta dónde se llegó.

Concretado al programarla, sin cambiar lo aprobado:

- **En el recuento** va solo la racha de escritura, a partir de 2 días y si las rachas no están apagadas: es la que acaba de crecer. En «Objetivos» se ven las dos.
- **Pueden tardar hasta 10 segundos,** como los objetivos: se miran al guardar.
- **Arreglado de paso:** al ir a un objetivo desde el widget, su tarjeta quedaba más abajo de su sitio. Venía de la `v0.4.2`.
- **Con los logros callados,** los de los grupos apagados no salen a la vista en el resumen, pero sí dentro de su detalle.

### Cómo empezar

1. Crear la carpeta del proyecto en Windows, con este documento en `docs/requisitos.md` y las normas en `CLAUDE.md`.
2. Instalar GitHub CLI e iniciar sesión con `gh auth login`. Este paso es personal: Claude Code nunca pide la contraseña ni una clave.
3. Abrir una terminal en la carpeta y ejecutar `claude`.
4. Entrar en modo plan y pegar el mensaje de abajo, que pide solo la fase 0.
5. Revisar el plan, aprobarlo y probar el resultado antes de pedir la fase 1.

Primer mensaje sugerido:

```text
Lee CLAUDE.md y docs/requisitos.md enteros. Vamos a hacer solo la fase 0.

Primero comprueba qué herramientas me faltan en este ordenador y si tengo
la sesión de GitHub iniciada, y dime cómo resolver lo que falte. Después
propón un plan con los archivos que vas a crear, siguiendo la estructura
de carpetas del documento, y cómo comprobaré en Windows que se cumple la
condición de terminada. No escribas código hasta que lo apruebe. Si algo
del documento es ambiguo, pregúntame.

El repositorio, las ramas, los commits y las versiones los gestionas tú,
según CLAUDE.md. Ya existe, está vacío y es público:
https://github.com/m0usedev/seguimiento-escritura
Cuando apruebe el plan, conéctalo a esta carpeta, sube estos archivos como
primer commit en main y abre la rama de la fase 0.

Al terminar quiero:
- Un instalador .exe que pueda probar.
- docs/fase-0.md, con qué hace cada archivo, por qué, y los conceptos de
  Rust que aparezcan.
- Cómo medir la memoria y la CPU de todos los procesos de la aplicación
  para compararlas con la tabla de consumo.
```

## Anexo: esquema SQL

Es el punto de partida para la primera migración. `v_sesion` calcula los totales de cada sesión, y `v_sesion_dia`, el tiempo de cada una en cada día.

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE proyecto (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL,
  archivado INTEGER NOT NULL DEFAULT 0,
  palabras_iniciales INTEGER NOT NULL DEFAULT 0, -- ya escritas al crearlo
  creado_en TEXT NOT NULL,
  borrado_en TEXT                -- en la papelera desde entonces, en UTC
);

CREATE TABLE aplicacion (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,          -- p. ej. "Obsidian"
  ejecutable TEXT NOT NULL UNIQUE,
  papel TEXT NOT NULL DEFAULT 'escritura'
    CHECK (papel IN ('escritura', 'apoyo'))
);

CREATE TABLE etiqueta (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  color TEXT,
  borrado_en TEXT,
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE -- vacío: es general
);

-- El mismo nombre puede estar en dos proyectos. Que una general no se llame como la de un
-- proyecto lo comprueba el programa
CREATE UNIQUE INDEX etiqueta_general ON etiqueta (nombre) WHERE proyecto_id IS NULL;
CREATE UNIQUE INDEX etiqueta_de_proyecto ON etiqueta (proyecto_id, nombre)
  WHERE proyecto_id IS NOT NULL;

CREATE TABLE plantilla (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  proyecto_id INTEGER REFERENCES proyecto(id), -- vacío: es general
  modo TEXT NOT NULL DEFAULT 'escritura'
    CHECK (modo IN ('escritura', 'revision')),
  al_salir TEXT NOT NULL DEFAULT 'pausar'
    CHECK (al_salir IN ('pausar', 'registrar')),
  margen_salida_s INTEGER NOT NULL DEFAULT 0,
  reanudar_al_volver INTEGER NOT NULL DEFAULT 1,
  meta_minutos INTEGER,
  meta_palabras INTEGER,
  alarma_tiempo INTEGER NOT NULL DEFAULT 1,
  alarma_palabras INTEGER NOT NULL DEFAULT 1,
  sonido TEXT,                   -- el del tiempo, uno de los de Windows
  volumen INTEGER NOT NULL DEFAULT 70,
  sonido_palabras TEXT,
  borrado_en TEXT,
  meta_principal TEXT NOT NULL DEFAULT 'palabras'
    CHECK (meta_principal IN ('palabras', 'tiempo', 'ninguna')),
  interrumpir INTEGER NOT NULL DEFAULT 0,
  palabras_por_hito INTEGER,     -- vacío: el de los ajustes
  ofuscar INTEGER NOT NULL DEFAULT 0, -- empezar con los datos desenfocados
  logros INTEGER NOT NULL DEFAULT 1, -- si salen en la pantalla; se guardan siempre
  sonido_logros INTEGER NOT NULL DEFAULT 1,
  origen_id INTEGER REFERENCES plantilla(id) ON DELETE SET NULL -- la general de la que es copia
);

CREATE TABLE sesion (
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER NOT NULL REFERENCES proyecto(id),
  plantilla_id INTEGER REFERENCES plantilla(id) ON DELETE SET NULL,
  modo TEXT NOT NULL DEFAULT 'escritura'
    CHECK (modo IN ('escritura', 'revision')),
  al_salir TEXT NOT NULL DEFAULT 'pausar'
    CHECK (al_salir IN ('pausar', 'registrar')),
  margen_salida_s INTEGER NOT NULL DEFAULT 0,
  reanudar_al_volver INTEGER NOT NULL DEFAULT 1,
  estado TEXT NOT NULL CHECK (estado IN
    ('activa', 'en_pausa', 'interrumpida', 'finalizada')),
  inicio TEXT NOT NULL,          -- UTC
  fin TEXT,
  dia_inicio TEXT NOT NULL,      -- fecha local en que empezó
  dia_fin TEXT,                  -- distinta si cruzó la medianoche
  ultima_senal TEXT NOT NULL,    -- se actualiza cada 10 s
  meta_minutos INTEGER,          -- copiadas de la plantilla
  meta_palabras INTEGER,
  alarma_tiempo INTEGER NOT NULL DEFAULT 0,
  alarma_palabras INTEGER NOT NULL DEFAULT 0,
  meta_tiempo_en TEXT,           -- momento en que se alcanzó
  meta_palabras_en TEXT,
  nota TEXT,
  sonido TEXT,                   -- copiados al empezar
  volumen INTEGER NOT NULL DEFAULT 70,
  sonido_palabras TEXT,
  borrado_en TEXT,
  meta_principal TEXT NOT NULL DEFAULT 'palabras'
    CHECK (meta_principal IN ('palabras', 'tiempo', 'ninguna')),
  interrumpir INTEGER NOT NULL DEFAULT 0,
  palabras_por_hito INTEGER,     -- vacío: el de los ajustes
  ofuscar INTEGER NOT NULL DEFAULT 0, -- empezar con los datos desenfocados
  logros INTEGER NOT NULL DEFAULT 1, -- lo cambia el botón de la sesión
  sonido_logros INTEGER NOT NULL DEFAULT 1
);

-- Solo puede haber una sesión sin finalizar
CREATE UNIQUE INDEX una_sesion_abierta
  ON sesion ((1)) WHERE estado <> 'finalizada';

CREATE TABLE pausa (
  id INTEGER PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  inicio TEXT NOT NULL,
  fin TEXT,
  origen TEXT NOT NULL CHECK (origen IN
    ('manual', 'salida', 'inactividad', 'suspension', 'cierre')),
  motivo TEXT
);

-- Un tramo por cada rato seguido con el foco en un programa.
-- «programa» lleva una marca con «@» si no es un programa: '@bloqueo', '@suspension', '@propia'.
CREATE TABLE tramo_foco (
  id INTEGER PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  aplicacion_id INTEGER REFERENCES aplicacion(id) ON DELETE SET NULL,
  programa TEXT,                 -- vacío si se desactiva en ajustes
  web TEXT,                      -- solo el dominio, si se activa en ajustes
  papel TEXT NOT NULL CHECK (papel IN ('escritura', 'apoyo', 'fuera')),
  inicio TEXT NOT NULL,
  fin TEXT
);
CREATE INDEX tramo_por_sesion ON tramo_foco (sesion_id, papel);

CREATE TABLE registro_palabras ( -- por aplicación y minuto
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER NOT NULL REFERENCES proyecto(id),
  sesion_id INTEGER REFERENCES sesion(id) ON DELETE SET NULL,
  aplicacion_id INTEGER REFERENCES aplicacion(id) ON DELETE SET NULL,
  momento TEXT NOT NULL,
  dia TEXT NOT NULL,             -- fecha local de ese minuto
  escritas INTEGER NOT NULL DEFAULT 0,
  borradas INTEGER NOT NULL DEFAULT 0,
  modificadas INTEGER NOT NULL DEFAULT 0,
  pegadas INTEGER NOT NULL DEFAULT 0,
  origen TEXT NOT NULL CHECK (origen IN
    ('teclado', 'manual', 'ajuste'))
);
CREATE INDEX registro_por_dia ON registro_palabras (dia, proyecto_id);
CREATE INDEX registro_por_sesion ON registro_palabras (sesion_id);

CREATE TABLE objetivo (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  color TEXT,                    -- vacío: el de su proyecto
  medida TEXT NOT NULL CHECK (medida IN
    ('total', 'avance', 'escritas', 'tiempo', 'sesiones', 'dias', 'campo')),
  campo_id INTEGER REFERENCES campo(id) ON DELETE CASCADE, -- qué campo propio se mide
  -- Lo que se cuenta. Vacío: cualquiera
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE,
  plantilla_id INTEGER REFERENCES plantilla(id),
  aplicacion_id INTEGER REFERENCES aplicacion(id),
  periodo TEXT NOT NULL CHECK (periodo IN ('unico', 'diario', 'semanal', 'mensual')),
  desde TEXT NOT NULL,
  dias_semana TEXT NOT NULL,     -- «12345»: de lunes a viernes
  minutos_sesion INTEGER NOT NULL, -- para repartir el trabajo en sesiones
  ritmo_a_mano REAL,             -- por hora, mientras no haya sesiones para calcularlo
  formato TEXT NOT NULL CHECK (formato IN ('porcentaje', 'cantidad', 'ambos')),
  archivado INTEGER NOT NULL DEFAULT 0,
  borrado_en TEXT,
  CHECK ((medida = 'campo') = (campo_id IS NOT NULL)),
  CHECK (medida NOT IN ('total', 'campo') OR proyecto_id IS NOT NULL)
);

-- La meta desde cada día: cambiarla no toca los periodos que ya se habían cumplido
CREATE TABLE objetivo_meta (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  desde TEXT NOT NULL,
  meta REAL NOT NULL CHECK (meta > 0),
  PRIMARY KEY (objetivo_id, desde)
);

-- Basta con que la sesión tenga una. Sin ninguna, valen todas
CREATE TABLE objetivo_etiqueta (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (objetivo_id, etiqueta_id)
);

-- Un objetivo puede tener varios plazos a la vez
CREATE TABLE objetivo_plazo (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('fecha', 'horas', 'sesiones',
    'dias_escritura', 'ritmo_diario', 'ritmo_semanal')),
  fecha TEXT,                    -- solo si tipo = 'fecha'
  cantidad REAL,                 -- en los demás tipos
  PRIMARY KEY (objetivo_id, tipo),
  CHECK ((tipo = 'fecha' AND fecha IS NOT NULL AND cantidad IS NULL)
    OR (tipo <> 'fecha' AND fecha IS NULL AND cantidad > 0))
);

-- Días sin trabajo asignado
CREATE TABLE dia_libre (
  id INTEGER PRIMARY KEY,
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE, -- vacío: para todos
  dia TEXT NOT NULL
);
CREATE UNIQUE INDEX dia_libre_de_todos ON dia_libre (dia) WHERE objetivo_id IS NULL;
CREATE UNIQUE INDEX dia_libre_de_uno ON dia_libre (objetivo_id, dia)
  WHERE objetivo_id IS NOT NULL;

-- Días con el trabajo cambiado: se escribe aunque no toque, o se hace el de varios días
CREATE TABLE dia_escritura (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,
  jornadas INTEGER NOT NULL DEFAULT 1 CHECK (jornadas > 0), -- el trabajo de cuántos días
  PRIMARY KEY (objetivo_id, dia)
);

-- Lo hecho que en un objetivo se apunta a otro día, o que no cuenta. Las sesiones no cambian
CREATE TABLE objetivo_traslado (
  id INTEGER PRIMARY KEY,
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  sesion_id INTEGER REFERENCES sesion(id) ON DELETE CASCADE, -- vacío: lo añadido a mano
  dia TEXT NOT NULL,             -- el suyo de verdad
  a TEXT NOT NULL,               -- al que se apunta
  quitado INTEGER NOT NULL DEFAULT 0 -- si se ha quitado de ese día, y entonces no cuenta
);
CREATE UNIQUE INDEX objetivo_traslado_unico
  ON objetivo_traslado (objetivo_id, coalesce(sesion_id, 0), dia);

-- De qué día viene el trabajo que se ha llevado a otro, para quitárselo al devolverlo al suyo
CREATE TABLE objetivo_jornada (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  de TEXT NOT NULL,              -- el día del que era
  a TEXT NOT NULL,               -- el día en el que está
  jornadas INTEGER NOT NULL CHECK (jornadas > 0),
  PRIMARY KEY (objetivo_id, de, a),
  CHECK (de <> a)
);

-- Los hitos, los objetivos completados y los logros de serie. Las metas de la sesión no están
-- aquí: ya se guardan en ella. El día es el de la sesión, que es al que se apunta lo que se hace.
CREATE TABLE logro (
  id INTEGER PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE, -- solo los de un objetivo
  tipo TEXT NOT NULL CHECK (tipo IN ('hito', 'objetivo_hoy', 'objetivo_meta',
    'racha_objetivos', 'racha_escritura', 'semana_redonda',
    'concentracion', 'buen_ritmo',
    'record_dia', 'record_sesion', 'record_duracion', 'dia_grande', 'semana_en_alza',
    'cifra_redonda', 'de_vuelta', 'remontada')),
  valor REAL NOT NULL,           -- palabras, días, minutos... según el tipo
  momento TEXT NOT NULL,
  periodo TEXT NOT NULL DEFAULT '', -- el día, o el primero del periodo. Vacío: no tiene
  CHECK ((tipo IN ('objetivo_hoy', 'objetivo_meta', 'remontada')) = (objetivo_id IS NOT NULL))
);
CREATE UNIQUE INDEX logro_hito ON logro (sesion_id, valor) WHERE tipo = 'hito';
CREATE UNIQUE INDEX logro_hoy ON logro (objetivo_id, periodo) WHERE tipo = 'objetivo_hoy';
CREATE UNIQUE INDEX logro_meta ON logro (objetivo_id, periodo, valor)
  WHERE tipo = 'objetivo_meta';
CREATE INDEX logro_por_sesion ON logro (sesion_id);
-- La concentración va por sesión. De los demás de serie, uno de cada tipo al día, o a la semana
-- si el periodo es su lunes
CREATE UNIQUE INDEX logro_concentracion ON logro (sesion_id, valor) WHERE tipo = 'concentracion';
CREATE UNIQUE INDEX logro_de_serie ON logro (tipo, periodo)
  WHERE tipo NOT IN ('hito', 'objetivo_hoy', 'objetivo_meta', 'concentracion');

-- Todos los logros, también las metas de las sesiones.
CREATE VIEW v_logro AS
SELECT l.id, l.sesion_id, l.objetivo_id, l.tipo, l.valor, l.momento FROM logro l
UNION ALL
SELECT NULL, id, NULL, 'meta_tiempo', meta_minutos, meta_tiempo_en FROM sesion
WHERE meta_tiempo_en IS NOT NULL AND meta_minutos IS NOT NULL
UNION ALL
SELECT NULL, id, NULL, 'meta_palabras', meta_palabras, meta_palabras_en FROM sesion
WHERE meta_palabras_en IS NOT NULL AND meta_palabras IS NOT NULL;

-- Los días en los que se hizo todo lo que tocaba. Lo demás se calcula al consultar, pero esto se
-- guarda para que cambiar después un objetivo no quite un día ya ganado
CREATE TABLE dia_cumplido (
  dia TEXT PRIMARY KEY,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE, -- en la que se completó
  momento TEXT NOT NULL
);

-- Lo escrito cada día se busca por el día en que empezó la sesión
CREATE INDEX sesion_por_dia ON sesion (dia_inicio);

-- Sesiones de dos días que también cuentan para el segundo
CREATE TABLE objetivo_sesion (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,             -- día al que se añade su parte
  PRIMARY KEY (objetivo_id, sesion_id, dia)
);

CREATE TABLE proyecto_etiqueta (
  proyecto_id INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (proyecto_id, etiqueta_id)
);

CREATE TABLE sesion_etiqueta (
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (sesion_id, etiqueta_id)
);

-- Sin filas para una sesión: cuenta en cualquier programa
CREATE TABLE sesion_aplicacion (
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  aplicacion_id INTEGER NOT NULL REFERENCES aplicacion(id) ON DELETE CASCADE,
  PRIMARY KEY (sesion_id, aplicacion_id)
);

CREATE TABLE plantilla_aplicacion (
  plantilla_id INTEGER NOT NULL REFERENCES plantilla(id) ON DELETE CASCADE,
  aplicacion_id INTEGER NOT NULL REFERENCES aplicacion(id) ON DELETE CASCADE,
  PRIMARY KEY (plantilla_id, aplicacion_id)
);

CREATE TABLE plantilla_etiqueta (
  plantilla_id INTEGER NOT NULL REFERENCES plantilla(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (plantilla_id, etiqueta_id)
);

-- Campos propios: datos que se apuntan a mano en cada sesión, como las páginas
CREATE TABLE campo (
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  borrado_en TEXT,               -- en la papelera desde entonces, en UTC
  UNIQUE (proyecto_id, nombre)
);

-- Las etiquetas con las que sale. Sin ninguna, sale siempre
CREATE TABLE campo_etiqueta (
  campo_id INTEGER NOT NULL REFERENCES campo(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (campo_id, etiqueta_id)
);

-- Lo apuntado en cada sesión. Si se dejó vacío, no hay fila
CREATE TABLE sesion_campo (
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  campo_id INTEGER NOT NULL REFERENCES campo(id) ON DELETE CASCADE,
  valor INTEGER NOT NULL CHECK (valor >= 0),
  PRIMARY KEY (sesion_id, campo_id)
);

-- Los calendarios del panel
CREATE TABLE calendario (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  color TEXT,                    -- vacío: el de la aplicación
  vista TEXT NOT NULL DEFAULT 'mes' CHECK (vista IN ('semana', 'mes', 'anio')),
  combinacion TEXT NOT NULL DEFAULT 'media'
    CHECK (combinacion IN ('media', 'mas_baja', 'mas_alta')),
  -- Sus filtros, que se suman a los del panel. Vacío: cualquiera
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE,
  plantilla_id INTEGER REFERENCES plantilla(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  borrado_en TEXT,
  -- El tamaño de su tarjeta, del pequeño al grande
  ancho INTEGER NOT NULL DEFAULT 2 CHECK (ancho BETWEEN 1 AND 3),
  alto INTEGER NOT NULL DEFAULT 1 CHECK (alto BETWEEN 1 AND 3)
);

-- Lo que mide cada uno y desde dónde empieza cada nivel
CREATE TABLE calendario_medida (
  calendario_id INTEGER NOT NULL REFERENCES calendario(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  medida TEXT NOT NULL CHECK (medida IN
    ('escritas', 'avance', 'tiempo', 'sesiones', 'metas', 'objetivo')),
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE,
  nivel_1 REAL NOT NULL CHECK (nivel_1 > 0),
  nivel_2 REAL NOT NULL CHECK (nivel_2 > nivel_1),
  nivel_3 REAL NOT NULL CHECK (nivel_3 > nivel_2),
  nivel_4 REAL NOT NULL CHECK (nivel_4 > nivel_3),
  PRIMARY KEY (calendario_id, orden),
  CHECK ((medida = 'objetivo') = (objetivo_id IS NOT NULL))
);

CREATE TABLE calendario_etiqueta (
  calendario_id INTEGER NOT NULL REFERENCES calendario(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (calendario_id, etiqueta_id)
);

-- Los datos que se ven junto a los días, en su orden
CREATE TABLE calendario_dato (
  calendario_id INTEGER NOT NULL REFERENCES calendario(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  dato TEXT NOT NULL CHECK (dato IN
    ('escritas', 'avance', 'tiempo', 'dias_escritos', 'media', 'mejor', 'por_hora', 'sesiones',
     'metas', 'proyectos', 'etiquetas', 'plantillas', 'campo')),
  campo_id INTEGER REFERENCES campo(id) ON DELETE CASCADE,
  PRIMARY KEY (calendario_id, orden),
  CHECK ((dato = 'campo') = (campo_id IS NOT NULL))
);

-- Configuración de la interfaz, guardada como JSON

-- Las gráficas del panel. «ejes» son las barras, las líneas y las áreas, que se mezclan
CREATE TABLE grafica (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'ejes' CHECK (tipo IN
    ('ejes', 'dispersion', 'cifra', 'tabla', 'circular', 'mapa_calor')),
  agrupacion TEXT NOT NULL DEFAULT 'dia' CHECK (agrupacion IN
    ('hora', 'dia_semana', 'dia', 'semana', 'mes', 'proyecto', 'etiqueta', 'plantilla',
     'aplicacion')),
  -- Sus filtros, que se suman a los del panel. Desvinculada, solo cuentan los suyos
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE,
  plantilla_id INTEGER REFERENCES plantilla(id) ON DELETE CASCADE,
  desvinculada INTEGER NOT NULL DEFAULT 0 CHECK (desvinculada IN (0, 1)),
  ancho INTEGER NOT NULL DEFAULT 2 CHECK (ancho BETWEEN 1 AND 3),
  alto INTEGER NOT NULL DEFAULT 1 CHECK (alto BETWEEN 1 AND 3),
  orden INTEGER NOT NULL,        -- común con los calendarios: comparten la misma zona
  borrado_en TEXT
);

-- Lo que enseña cada una, en su orden
CREATE TABLE grafica_medida (
  grafica_id INTEGER NOT NULL REFERENCES grafica(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  medida TEXT NOT NULL CHECK (medida IN
    ('escritas', 'borradas', 'modificadas', 'pegadas', 'avance', 'tiempo', 'pausa', 'sesiones',
     'salidas', 'fuera', 'ritmo', 'metas', 'campo')),
  campo_id INTEGER REFERENCES campo(id) ON DELETE CASCADE, -- cuál, si es un campo propio
  calculo TEXT NOT NULL DEFAULT 'suma'
    CHECK (calculo IN ('suma', 'media', 'maximo', 'acumulado')),
  forma TEXT NOT NULL DEFAULT 'barras' CHECK (forma IN ('barras', 'lineas', 'area')),
  color TEXT,                    -- vacío: el que le toca por su orden
  PRIMARY KEY (grafica_id, orden),
  CHECK ((medida = 'campo') = (campo_id IS NOT NULL))
);

CREATE TABLE grafica_etiqueta (
  grafica_id INTEGER NOT NULL REFERENCES grafica(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (grafica_id, etiqueta_id)
);

CREATE TABLE exportacion (
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, config TEXT NOT NULL);
CREATE TABLE ajuste (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);

-- Dónde aparece el widget. Solo hay una fila, la 1
CREATE TABLE widget (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('sesion', 'objetivos', 'calendario')),
  cuadro TEXT NOT NULL DEFAULT 'arriba_izquierda' CHECK (cuadro IN (
    'arriba_izquierda', 'arriba', 'arriba_derecha',
    'izquierda', 'centro', 'derecha',
    'abajo_izquierda', 'abajo', 'abajo_derecha', 'donde_lo_deje')),
  monitor TEXT,                  -- el elegido. Vacío: el principal
  ultimo_monitor TEXT,           -- dónde se dejó, en píxeles desde su esquina
  ultimo_x INTEGER,
  ultimo_y INTEGER,
  fijado INTEGER NOT NULL DEFAULT 0 CHECK (fijado IN (0, 1)), -- la chincheta
  ancho INTEGER NOT NULL DEFAULT 280                           -- a saltos: 280, 440, 600 u 840
);

-- Las pestañas del widget, de izquierda a derecha
CREATE TABLE widget_pagina (
  id INTEGER PRIMARY KEY,
  widget_id INTEGER NOT NULL REFERENCES widget(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  orden INTEGER NOT NULL
);
CREATE INDEX i_widget_pagina ON widget_pagina (widget_id);

-- Uno o varios paneles que se mueven juntos. Un panel suelto es un grupo de uno
CREATE TABLE widget_grupo (
  id INTEGER PRIMARY KEY,
  pagina_id INTEGER NOT NULL REFERENCES widget_pagina(id) ON DELETE CASCADE,
  columna INTEGER NOT NULL,      -- de izquierda a derecha
  orden INTEGER NOT NULL,        -- dentro de su columna, de arriba abajo
  nombre TEXT,                   -- vacío: lo pone la interfaz
  en_fila INTEGER NOT NULL DEFAULT 0 CHECK (en_fila IN (0, 1))
);
CREATE INDEX i_widget_grupo ON widget_grupo (pagina_id);

-- «calendario» es el de los objetivos, y «calendario_panel», uno de los del panel
CREATE TABLE widget_panel (
  id INTEGER PRIMARY KEY,
  grupo_id INTEGER NOT NULL REFERENCES widget_grupo(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN
    ('sesion', 'objetivo', 'calendario', 'cifras_hoy', 'grafica', 'calendario_panel')),
  objetivo_id INTEGER REFERENCES objetivo(id) ON DELETE CASCADE,
  grafica_id INTEGER REFERENCES grafica(id) ON DELETE CASCADE,
  calendario_id INTEGER REFERENCES calendario(id) ON DELETE CASCADE,
  -- Las fechas de una gráfica, que aquí no siguen a las del panel
  periodo TEXT CHECK (periodo IN ('ultimos7', 'ultimos30', 'ultimos90', 'este_anio', 'todo')),
  CHECK ((tipo = 'objetivo') = (objetivo_id IS NOT NULL)),
  CHECK ((tipo = 'grafica') = (grafica_id IS NOT NULL)),
  CHECK ((tipo = 'grafica') = (periodo IS NOT NULL)),
  CHECK ((tipo = 'calendario_panel') = (calendario_id IS NOT NULL))
);
CREATE INDEX i_widget_panel ON widget_panel (grupo_id);
CREATE INDEX i_widget_panel_objetivo ON widget_panel (objetivo_id);
CREATE INDEX i_widget_panel_grafica ON widget_panel (grafica_id);
CREATE INDEX i_widget_panel_calendario ON widget_panel (calendario_id);
-- La sesión solo puede estar en un sitio, entre todos los widgets y todas las pestañas
CREATE UNIQUE INDEX u_widget_panel_sesion ON widget_panel (tipo) WHERE tipo = 'sesion';

-- Qué datos enseña el widget de cada objetivo. Va aparte para no perderlos al quitarlo de él
CREATE TABLE objetivo_dato_widget (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  dato TEXT NOT NULL,            -- como 'progreso', 'hoy' o 'fin'
  formato TEXT NOT NULL,         -- la forma elegida, de las que tiene ese dato
  orden INTEGER NOT NULL,
  PRIMARY KEY (objetivo_id, dato)
);

-- Las palabras que cuentan. Los totales se suman con esta vista, nunca con la tabla
CREATE VIEW v_registro AS
SELECT r.* FROM registro_palabras r
JOIN proyecto p ON p.id = r.proyecto_id AND p.borrado_en IS NULL
LEFT JOIN sesion s ON s.id = r.sesion_id
WHERE s.borrado_en IS NULL;

-- Lo apuntado que cuenta: su sesión no está en la papelera
CREATE VIEW v_valor AS
SELECT sc.* FROM sesion_campo sc
JOIN sesion s ON s.id = sc.sesion_id AND s.borrado_en IS NULL;

-- El tiempo trabajado en cada día. Una sesión que cruza la medianoche tiene una fila por día
CREATE VIEW v_sesion_dia AS
WITH RECURSIVE trozo (sesion_id, dia, desde, hasta, fin) AS (
  SELECT id, dia_inicio, desde, min(fin, max(desde, unixepoch(dia_inicio, '+1 day', 'utc'))), fin
  FROM (SELECT id, dia_inicio, unixepoch(inicio) AS desde,
      unixepoch(coalesce(fin, ultima_senal)) AS fin
    FROM sesion WHERE borrado_en IS NULL)
  UNION ALL
  SELECT sesion_id, date(dia, '+1 day'), hasta,
    min(fin, max(hasta, unixepoch(dia, '+2 days', 'utc'))), fin
  FROM trozo WHERE hasta < fin
)
SELECT t.sesion_id, t.dia,
  -- Lo que duró ese trozo, menos la parte de cada pausa que cae dentro
  t.hasta - t.desde - coalesce((SELECT sum(max(0,
      min(coalesce(unixepoch(p.fin), t.fin), t.hasta) - max(unixepoch(p.inicio), t.desde)))
    FROM pausa p WHERE p.sesion_id = t.sesion_id), 0) AS trabajado_s
FROM trozo t;

CREATE VIEW v_sesion AS
SELECT s.id, s.proyecto_id, s.modo, s.estado, s.inicio, s.fin,
  s.meta_minutos, s.meta_palabras, s.meta_tiempo_en, s.meta_palabras_en,
  t.total_s, t.pausa_s, t.total_s - t.pausa_s AS trabajado_s,
  (SELECT count(*) FROM tramo_foco f
    WHERE f.sesion_id = s.id AND f.papel = 'fuera'
      -- Solo cuenta pasar de la sesión a fuera, y sin haber pausado a mano
      AND (SELECT a.papel FROM tramo_foco a
        WHERE a.sesion_id = s.id AND a.id < f.id
        ORDER BY a.id DESC LIMIT 1) <> 'fuera'
      AND NOT EXISTS (SELECT 1 FROM pausa pa
        WHERE pa.sesion_id = s.id AND pa.origen = 'manual'
          AND pa.inicio <= f.inicio
          AND (pa.fin IS NULL OR pa.fin > f.inicio))) AS salidas,
  p.escritas, p.borradas, p.modificadas, p.pegadas, p.ajuste,
  p.escritas + p.pegadas - p.borradas + p.ajuste AS avance
FROM sesion s
JOIN proyecto pr ON pr.id = s.proyecto_id AND pr.borrado_en IS NULL
JOIN (
  SELECT s2.id,
    unixepoch(coalesce(s2.fin, s2.ultima_senal))
      - unixepoch(s2.inicio) AS total_s,
    coalesce((SELECT sum(
        unixepoch(coalesce(pa.fin, s2.fin, s2.ultima_senal))
          - unixepoch(pa.inicio))
      FROM pausa pa WHERE pa.sesion_id = s2.id), 0) AS pausa_s
  FROM sesion s2
) t ON t.id = s.id
JOIN (
  SELECT s3.id,
    coalesce(sum(r.escritas) FILTER (WHERE r.origen <> 'ajuste'), 0) AS escritas,
    coalesce(sum(r.borradas) FILTER (WHERE r.origen <> 'ajuste'), 0) AS borradas,
    coalesce(sum(r.modificadas), 0) AS modificadas,
    coalesce(sum(r.pegadas), 0) AS pegadas,
    coalesce(sum(r.escritas - r.borradas) FILTER (WHERE r.origen = 'ajuste'), 0) AS ajuste
  FROM sesion s3
  LEFT JOIN registro_palabras r ON r.sesion_id = s3.id
  GROUP BY s3.id
) p ON p.id = s.id
WHERE s.borrado_en IS NULL;
```
