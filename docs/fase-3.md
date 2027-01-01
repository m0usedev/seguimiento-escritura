# Fase 3: objetivos, widget y logros

La fase se ha entregado por partes. Cada una tiene su documento, y aquí se cuentan los logros
(`v0.4.2`). Falta la última, la `v0.4.3`, con los logros de serie. Las reglas están en [`requisitos.md`](requisitos.md).

| Parte | Documento |
| --- | --- |
| Dónde aparece el widget, las webs y arrancar con Windows | [`posicion-webs-y-arranque.md`](posicion-webs-y-arranque.md) |
| Los objetivos, su plan y sus calendarios | [`objetivos.md`](objetivos.md) |
| El widget con dos vistas, su calendario y sus datos | [`widget-de-objetivos.md`](widget-de-objetivos.md) |
| Los logros | Este |

## De la tecla a la tarjeta

Ejemplo: escribes la palabra 500 en Obsidian. Tienes un hito cada 100 palabras y un objetivo diario
de 500.

1. **Se ve el hito.** `sesion_en_marcha.rs` pone al día la sesión y `recompensas.rs`, del núcleo, dice
   que se ha llegado al quinto. Se apunta en la memoria con su hora y se enseña en ese momento.
2. **Se guarda.** Como mucho 10 segundos después, `guardar` lleva a la base lo escrito. Antes y después
   mira cómo van los objetivos de la sesión; eso es `con_logros`, en `datos`.
3. **Se ve el objetivo.** `nuevos`, en el núcleo, compara las dos listas. Lo que no estaba cumplido y
   ahora sí es un logro. Se guarda en la tabla `logro` y vuelve al hilo de la sesión.
4. **Se decide si sale.** `ensenar_logros` mira los ajustes, la sesión, si está ofuscada y si ya suena
   una alarma o el premio de la meta principal.
5. **Espera en la cola.** `ventana_logros.rs` lo deja en `COLA` y, si no hay ventana, la abre.
6. **Se pinta.** La página lo recoge con `recoger_logros`, dice cuánto mide y la ventana aparece en su
   esquina. A los 5 segundos la tarjeta se va; con la última se cierra la ventana.

Por eso un objetivo puede tardar unos segundos en avisar: no se mira nada más mientras escribes.

## La ventana

Es una tercera ventana web, que solo existe mientras hay algo que enseñar.

- **No quita el foco.** Se crea con `focusable(false)`, y Windows no la activa ni al pulsarla. Si lo
  hiciera, pulsar un logro pausaría la sesión.
- **No tapa más de lo que ocupa.** Mide lo mismo que sus tarjetas, para que se pueda pulsar lo de
  alrededor. Crece antes de que entre una y se encoge cuando ya se ha movido todo.
- **No se pierde ninguno.** Si llega uno mientras se cierra, se queda en la cola. Al destruirse la
  ventana se mira si hay algo y, si es así, se abre otra.
- **No pesa.** Comparte proceso con el widget, porque usa el mismo `MOTOR`. Su código va aparte, con
  `@defer`, y el widget no lo carga.

Para la interfaz es como el widget (`VENTANA`): tiene su tema, su tamaño, su volumen y su movimiento
reducido. `SON_LOGROS` dice que hay que pintar las tarjetas.

## Qué se guarda

En `logro` están los hitos y los objetivos. Las metas de la sesión ya tenían su hora en `sesion`, así que
no se repiten: la vista `v_logro` lo junta todo. De ahí salen las tres listas, la de una sesión, la de un
objetivo y la de un día, con una sola orden (`listar_logros`) y un solo componente (`app-lista-logros`).

Unos índices únicos impiden apuntar dos veces lo mismo, aunque se reintente o se continúe una sesión.

## Qué hace cada archivo nuevo

| Archivo | Qué hace |
| --- | --- |
| `crates/nucleo/src/logros.rs` | Qué objetivos están completados y cuáles son nuevos |
| `crates/nucleo/src/recompensas.rs` | A qué hito se acaba de llegar |
| `crates/datos/migraciones/018_logros.sql` | La tabla, la vista, las dos opciones y la meta principal «ninguna» |
| `crates/datos/src/logros.rs` | Los guarda y los lee |
| `src-tauri/src/ventana_logros.rs` | La cola y la ventana: abrirla, colocarla y cerrarla |
| `src-tauri/src/ordenes/logros.rs` | Lo que puede pedir la interfaz |
| `src-tauri/capabilities/logros.json` | El único permiso de la ventana: recibir avisos |
| `interfaz/src/app/logros/logros.ts` | Las tarjetas: cuáles se ven, cuánto duran y cuándo suenan |
| `interfaz/src/app/logros/frases-logro.ts` | Qué dice cada una, con cifras o sin ellas |
| `interfaz/src/app/principal/comun/lista-logros.ts` | La lista de la sesión, del objetivo y del día |

## Por qué se ha hecho así

- **Una ventana y no un aviso de Windows.** Los de Windows tienen su aspecto y su sitio, y se quedan en
  el centro de notificaciones.
- **La página decide cuándo se va cada tarjeta.** Rust solo abre, coloca y cierra. Así no hay relojes
  en los dos lados.
- **Las tarjetas miden siempre lo mismo.** Para apilarlas basta con moverlas `72 px` por puesto, sin
  medir nada, y la animación solo cambia `transform`.
- **El botón de la sesión se guarda en la copia de las opciones que tiene cada sesión.** Por eso sigue
  igual si se interrumpe y se continúa, y no cambia la plantilla.

## Conceptos de Rust que aparecen

| Concepto | Qué es | Dónde verlo |
| --- | --- | --- |
| `impl FnOnce` | Recibir un trozo de código que se va a ejecutar una sola vez | `con_logros` y `con_cola` |
| `std::mem::take` | Llevarse una lista y dejar otra vacía en su sitio | `recoger` y `ensenar_logros` |
| `#[serde(flatten)]` | Poner los campos de una pieza al nivel de la que la contiene | `Tarjeta` |
| `#[serde(tag, content)]` | Leer `{ "tipo": "dia", "id": "2026-12-24" }` como una variante | `DeLogros` |
| Iterador con `chain` | Recorrer dos listas seguidas como si fueran una | `poner_al_dia` |
| `static` y `Mutex` | Un dato único para todo el programa, que se usa por turnos | `COLA` |

## Consumo

Medido el 1 de enero de 2027 en el ordenador de desarrollo, con `pruebas-app/real/memoria.mjs`:

| Situación, con una sesión en marcha | Memoria media | Memoria máxima | CPU |
| --- | --- | --- | --- |
| Widget en la sesión | 72,7 MB | 72,7 MB | 0,10 % |
| Widget en los objetivos | 81,5 MB | 81,9 MB | 0,06 % |
| Widget con el calendario | 84,6 MB | 91,7 MB | 0,19 % |
| Lo mismo, con tres logros a la vista | 82,8 MB | 84,5 MB | 0,06 % |

El límite es de 120 MB y 1 %.
