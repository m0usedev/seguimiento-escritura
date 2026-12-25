# Fase 2: sesiones

Una sesión mide ahora tiempo y palabras a la vez. Se pausa al salir de la aplicación de
escritura, se reanuda al volver, avisa al alcanzar una meta y sobrevive a un cierre
inesperado.

## De la tecla a la pantalla

Ejemplo: has iniciado una sesión con una meta de 500 palabras y escribes la número 500 en
Obsidian.

1. **La tecla se reduce a su clase.** `teclado.rs` devuelve `Separador` y olvida cuál era.
   Antes de leerla, `escucha.rs` comprueba que sigue delante la misma ventana.
2. **Viaja al hilo de la sesión** como `Aviso::Tecla`, por un canal: una cola en la que unos
   dejan mensajes y otro los recoge en orden.
3. **Se cuenta.** `sesion.rs`, del núcleo, suma la palabra y ve que se ha llegado a la meta.
   Apunta el hecho `MetaAlcanzada`, cierra el lote de palabras en ese segundo y deja lista
   la alarma.
4. **Se guarda y suena.** `sesion_en_marcha.rs` toca el sonido y guarda la meta al momento.
   Las palabras siguientes van en otra fila, para poder separar el antes y el después.
5. **Se pinta.** La `Vista` nueva llega a la interfaz y el widget pone «meta cumplida».

## Qué pasa al salir y al volver

Pasas a WhatsApp y vuelves dos minutos después:

1. `foco.rs` recibe el aviso de Windows y `escucha.rs` desconecta el teclado.
2. La sesión no se pausa todavía. Dice que quiere que la despierten en 5 segundos, y el
   hilo duerme justo ese tiempo.
3. Como sigues fuera, se anota la pausa **desde el momento en que saliste**, y el tiempo
   retrocede hasta entonces.
4. Al volver llega otro aviso. La pausa termina y el teclado se conecta de nuevo.

| Situación | Tiempo | Teclado | Programa delante |
| --- | --- | --- | --- |
| Escribiendo | Corre | Conectado | Se atiende |
| En una aplicación de apoyo o dentro del margen | Corre | Desconectado | Se atiende |
| Pausa por salida, bloqueo o suspensión | Parado | Desconectado | Se atiende, para reanudar |
| Pausa a mano, o esperando un clic | Parado | Desconectado, aunque vuelvas | Se atiende, para el reparto |
| Resumen, interrumpida o sin sesión | Parado | Desconectado | No se atiende |

## En qué se va el tiempo

Cada programa que pasa delante abre un «tramo» y cierra el anterior, también en pausa.
`reparto.rs` cruza los tramos con las pausas y saca bloques seguidos, sin huecos. Al sumar los
del mismo programa sale la lista del resumen. En la fase 4, esos mismos bloques en orden
serán la línea de tiempo.

Lo que no es un programa lleva una marca, como `@bloqueo`, y la interfaz la cambia por su
texto. Una salida es pasar de la sesión a otro programa: si vas a WhatsApp y de ahí a Chrome,
son dos tramos y una sola salida.

## El widget, delante y detrás

Windows avisa cuando el widget gana o pierde el foco, y `widget.rs` lo coloca: delante si se
está usando o tiene la chincheta, y si no, detrás de todo. El dueño de la ventana sigue siendo
el escritorio, por eso se conserva al pulsar Win + D. No hace falta vigilar nada más.

## Corregir una sesión ya hecha

El total que se escribe es el que marcaba el editor al acabar esa sesión, y la diferencia se
guarda como ajuste. Si una sesión posterior tiene su propio total, se le descuenta el cambio:
ese total lo dio el editor y sigue siendo cierto. Borrar una sesión sí resta sus palabras.

## Si la aplicación se cierra de golpe

- Las pausas, las salidas y las metas se guardan en cuanto ocurren. Las palabras y la señal
  de vida, cada 10 segundos. Eso es lo máximo que se puede perder.
- Al abrir, la sesión aparece como «Interrumpida».
- **Continuar** convierte en pausa el tiempo desde la última señal.
- **Finalizar** propone la hora de la última señal, y se puede corregir.

«Salir» en la bandeja hace lo mismo, pero sin perder nada.

## Qué hace cada archivo nuevo o cambiado

### `crates/nucleo`: las reglas

| Archivo | Qué hace |
| --- | --- |
| `cronometro.rs` | Calcula el tiempo trabajado con las horas de inicio y las pausas |
| `lugar.rs` | Dice si un programa es de escritura, de apoyo o de fuera |
| `metas.rs` | Decide cuándo se alcanza cada meta |
| `reparto.rs` | Divide una sesión en bloques y suma cuánto se ha llevado cada programa |
| `sesion.rs` | Rehecho: une lo anterior con el contador y apunta los hechos que hay que guardar |

### `crates/datos`: la base de datos

| Archivo | Qué hace |
| --- | --- |
| `migraciones/002_sesiones.sql` | Añade la alarma a cada sesión y separa los ajustes en `v_sesion` |
| `migraciones/003_sonido_por_meta.sql` | Un sonido por meta, y qué cuenta como salida |
| `sesiones.rs` | Rehecho: guarda los hechos, continúa, finaliza, corrige y borra |
| `plantillas.rs` | Las plantillas y las opciones con las que empieza una sesión |
| `etiquetas.rs` | Las etiquetas y a qué están puestas |
| `historial.rs` | Las sesiones hechas, con sus pausas, salidas y reparto del tiempo |

### `crates/sistema`: lo propio de Windows

| Archivo | Qué hace |
| --- | --- |
| `equipo.rs` | Ventana invisible que recibe los avisos de bloqueo y suspensión |
| `foco.rs`, `escucha.rs` | Dicen el papel del programa y conectan el teclado solo si hace falta |
| `sonido.rs` | Toca un sonido de Windows con el volumen elegido y corta el anterior |
| `escritorio.rs` | Además de anclar el widget, lo trae delante |

### `src-tauri`: la aplicación

| Archivo | Qué hace |
| --- | --- |
| `sesion_en_marcha.rs` | El hilo dueño de la sesión: recibe avisos y encargos, guarda y publica |
| `vista.rs` | Lo que la interfaz necesita para pintar la sesión |
| `estado.rs` | Se queda con la base de datos, las copias y la última vista |
| `widget.rs`, `ordenes/widget.rs` | Cuándo está delante el widget, y la chincheta |
| `bandeja.rs` | Un clic trae el widget; el botón derecho abre el menú |
| `ordenes/plantillas.rs`, `ordenes/etiquetas.rs` | Lo que puede pedir la interfaz sobre ellas |

### `interfaz`: Angular

| Archivo | Qué hace |
| --- | --- |
| `reloj.ts` | Avanza el tiempo una vez por segundo, solo mientras corre |
| `marcador.ts` | Prepara los textos que comparten el widget y la ventana principal |
| `principal/sesion/` | Empezar, pausar, resumen y recuperación |
| `principal/plantillas/`, `historial/`, `etiquetas/` | Sus apartados |
| `principal/campos/` | Piezas repetidas: casillas, opciones, cifras, reparto y campos del resumen |
| `principal/formularios.ts` | Convierte lo rellenado en un formulario en datos |

## Por qué se ha hecho así

- **Un solo hilo dueño de la sesión.** En la fase 1 varios hilos la compartían por turnos.
  Ahora, con pausas, márgenes y alarmas, es más fácil de seguir si todo llega en orden a un
  mismo sitio.
- **El núcleo no sabe qué hora es.** Se la dan en cada llamada. Así las pruebas simulan una
  tarde entera en milisegundos.
- **La interfaz recibe «cuenta desde esta hora»** y no un aviso por segundo.
- **La suspensión se detecta de dos formas:** con el aviso de Windows y, por si no llega,
  viendo que han pasado más de 30 segundos sin revisar la sesión.
- **Cada sesión copia las opciones de su plantilla.** Cambiarla o borrarla no altera lo
  hecho.

## Conceptos de Rust que aparecen

| Concepto | Qué es | Dónde verlo |
| --- | --- | --- |
| Canal (`Sender`, `Receiver`) | Cola para pasar mensajes de un hilo a otro | `sesion_en_marcha.rs` |
| `recv_timeout` | Dormir hasta que llegue un mensaje o pase un tiempo | `atender` |
| `Box<dyn Fn>` | Guardar una función sin saber de antemano cuál | `escucha.rs` |
| `..Vista::default()` | Rellenar el resto de campos con otro valor, como `...objeto` en TypeScript | `vista` |
| `Option::take` | Llevarse lo que hay dentro y dejar el hueco vacío | `dejar_de_escuchar` |
| `#[serde(flatten)]` | Poner los campos de una pieza al nivel de la que la contiene | `plantillas.rs` |
| `static` y `Mutex` | Un dato único para todo el programa, que se usa por turnos | `sonido.rs` |
| `matches!` | Preguntar si un valor tiene cierta forma | `sesion.rs`, `escucha.rs` |

## Tus datos al actualizar

Es la primera versión que cambia el esquema. Al abrirla se guarda antes una copia,
`antes-de-actualizar-esquema-1.sqlite` (o `-2` si ya tenías una 0.3.0 de prueba), en la carpeta `copias` que está junto a los datos.
Después el cambio se aplica entero o no se aplica. Para volver atrás, sigue los pasos de la
[fase 1](fase-1.md#tus-datos-y-cómo-restaurar-una-copia).

## Consumo

Mediciones en el ordenador de desarrollo, de 6 a 15 segundos cada una y con
`docs/medir-consumo.ps1`. La de la bandeja es del 24 de diciembre de 2026 y las demás, del 25,
con la versión definitiva:

| Situación | Memoria máxima | Límite | CPU | Límite |
| --- | --- | --- | --- | --- |
| En la bandeja, sin ventanas ni sesión | 4,3 MB | 20 MB | 0,00 % | 0 % |
| Widget visible, sin sesión | 98,4 MB | 120 MB | 0,00 % | 1 % |
| Sesión activa con el widget visible, con teclas simuladas | 101,2 MB | 120 MB | 0,13 % | 1 % |
| En pausa por salida, con el widget visible | 100,9 MB | 120 MB | 0,09 % | 1 % |
| Widget y ventana principal, con el historial abierto | 134,0 MB | 300 MB | 0,01 % | 1 % |

De un día a otro la memoria del widget ha variado unos 12 MB: casi toda es del navegador que lo
dibuja. Habrá que vigilarla en la fase 3, que añade más widgets.

## Lo que aún no hace

- Barras de progreso y objetivos, recordar dónde está el widget y arrancar con Windows.
  Llegan en la fase 3.
- Las gráficas, también la línea de tiempo y el reparto de cada sesión. Llegan en la fase 4.
- Aviso de inactividad, modo revisión y atajo de teclado global. Llegan en la fase 6.
- Si un programa colgado pasa delante, Windows puede no avisar. Lo que se teclee en él no se
  cuenta, pero la sesión puede tardar en pausarse hasta que se pulse una tecla.
