# Fase 3: objetivos, widget y logros

La fase se ha entregado por partes. Cada una tiene su documento, y aquí se cuentan los logros
(`v0.4.2`) y los de serie (`v0.4.3`). Las reglas están en [`requisitos.md`](requisitos.md).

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

## Los logros de serie

No hay que configurarlos: salen de la constancia y de las marcas propias. Ejemplo: llevas dos días
cumpliendo tu objetivo de 500 palabras y hoy llegas a ellas.

1. `guardar` llama a `con_logros`, que hace una **foto** antes y otra después de guardar: cómo van los
   objetivos y cuánto se lleva en la sesión, el día, la semana y el proyecto.
2. `de_racha` ve que antes el día no estaba hecho y ahora sí. Lo apunta en `dia_cumplido`, para que siga
   ganado aunque después cambies el objetivo.
3. Solo entonces se recorre el historial. `dias_de_racha`, en `series.rs`, dice de cada día si suma, si no
   cuenta o si rompe. `racha`, en el núcleo, cuenta hacia atrás: tres.
4. Tres es uno de los números que se celebran (`es_escalon`), así que se guarda y vuelve al hilo.
5. `ensenar_logros` quita los de los grupos apagados. El resto del camino es el de cualquier logro.

| Cuándo se mira | Qué puede saltar |
| --- | --- |
| Al guardar, cada 10 segundos | Récords, día grande, semana en alza, cifra redonda, remontada y concentración |
| Al guardar las primeras palabras del día | Racha de escritura y de vuelta |
| Al completar todo lo de hoy | Racha de objetivos y semana redonda |
| Al finalizar | Buen ritmo |

**Las marcas** (lo habitual, los récords y las semanas anteriores) se leen una vez por sesión y se quedan
en la memoria, en `Base`: no cambian mientras escribes.

**La concentración** la lleva la propia `Sesion`, con la hora en que empezó el rato. No hay ningún reloj.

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
| `crates/nucleo/src/rachas.rs` | Qué hace cada día con las rachas y cuántos van seguidos |
| `crates/nucleo/src/superarse.rs` | Las marcas propias y cuándo se baten |
| `crates/datos/migraciones/019_logros_de_serie.sql` | Los tipos nuevos y los días cumplidos |
| `crates/datos/src/series.rs` | Lee del historial las rachas, las marcas y lo que se lleva |
| `src-tauri/src/ventana_logros.rs` | La cola y la ventana: abrirla, colocarla y cerrarla |
| `src-tauri/src/ordenes/logros.rs` | Lo que puede pedir la interfaz |
| `src-tauri/capabilities/logros.json` | El único permiso de la ventana: recibir avisos |
| `interfaz/src/app/logros/logros.ts` | Las tarjetas: cuáles se ven, cuánto duran y cuándo suenan |
| `interfaz/src/app/logros/frases-logro.ts` | Qué dice cada una, con cifras o sin ellas |
| `interfaz/src/app/logros/tipos.ts` | Qué icono y qué grupo de ajustes tiene cada tipo |
| `interfaz/src/app/principal/objetivos/rachas.ts` | Las rachas, encima de los objetivos |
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

- **Las rachas se calculan y no se guardan.** Así, borrar una sesión o recuperarla las corrige solas. Lo
  único que se guarda son los días cumplidos. Con dos años de sesiones y seis objetivos, 41 ms.
- **Lo habitual es la mediana,** el valor de en medio. Un día suelto muy bueno no la mueve.

## Conceptos de Rust que aparecen

| Concepto | Qué es | Dónde verlo |
| --- | --- | --- |
| `impl FnOnce` | Recibir un trozo de código que se va a ejecutar una sola vez | `con_logros` y `con_cola` |
| `std::mem::take` | Llevarse una lista y dejar otra vacía en su sitio | `recoger` y `ensenar_logros` |
| `#[serde(flatten)]` | Poner los campos de una pieza al nivel de la que la contiene | `Tarjeta` |
| `#[serde(tag, content)]` | Leer `{ "tipo": "dia", "id": "2026-12-24" }` como una variante | `DeLogros` |
| Iterador con `chain` | Recorrer dos listas seguidas como si fueran una | `poner_al_dia` |
| `BTreeSet` | Un conjunto ordenado: `range(..dia).next_back()` da el último día anterior a otro | `series.rs` |
| `retain` | Dejar en una lista solo lo que cumple algo | `ensenar_logros` |
| `static` y `Mutex` | Un dato único para todo el programa, que se usa por turnos | `COLA` |

## Consumo

Medido el 1 de enero de 2027 en el ordenador de desarrollo, con `pruebas-app/real/memoria.mjs`:

| Situación, con una sesión en marcha | Memoria media | Memoria máxima | CPU |
| --- | --- | --- | --- |
| Widget en la sesión | 72,0 MB | 72,2 MB | 0,04 % |
| Widget en los objetivos | 81,6 MB | 81,9 MB | 0,04 % |
| Widget con el calendario | 83,7 MB | 90,7 MB | 0,29 % |
| Lo mismo, con tres logros a la vista | 82,1 MB | 82,2 MB | 0,08 % |

Son las medidas de la `v0.4.3`. Los logros de serie no gastan más que la `v0.4.2`. El límite es de 120 MB y 1 %.
