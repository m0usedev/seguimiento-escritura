# Objetivos (v0.3.6)

Segunda entrega de la fase 3. Aquí se explica cómo están hechos; las reglas están en
[`requisitos.md`](requisitos.md).

## Quién hace qué

| Dónde | Qué hace |
| --- | --- |
| `crates/nucleo/src/fecha.rs` | `Dia`: un día sin hora, con sus semanas y sus meses |
| `crates/nucleo/src/objetivo.rs` | Qué es un objetivo y qué cuenta en cada periodo |
| `crates/nucleo/src/plan.rs` | El plan, el estado y la previsión |
| `crates/nucleo/src/marca.rs` | Qué pasa al cambiar un día por otro o juntar el trabajo de dos |
| `crates/datos/migraciones/010_objetivos.sql` | Las tablas y la vista `v_sesion_dia` |
| `crates/datos/migraciones/011_dias_de_escritura.sql` | Los días sueltos en los que sí se escribe |
| `crates/datos/migraciones/012_dias_movidos.sql` | El trabajo de varios días en uno, y a qué día se apunta lo hecho |
| `crates/datos/src/objetivos.rs` | Lee y guarda. No hace cuentas |
| `crates/datos/src/traslados.rs` | Mover días, mover un objetivo, quitarlo de un día, devolverlo y deshacerlo |
| `crates/datos/src/procedencia.rs` | De qué día viene el trabajo que se ha juntado en otro |
| `src-tauri/src/ordenes/objetivos.rs` | Lo que puede pedir la interfaz |
| `interfaz/src/app/principal/objetivos/` | El apartado: tarjetas, formulario, plan y calendarios |
| `interfaz/src/app/principal/comun/` | El mes (`mes`), arrastrar (`arrastre`), llevar con el teclado (`viaje-con-teclas`), el aviso con «Deshacer» (`deshacer`), el campo de fecha (`campo-fecha`) y la «i» (`info`) |
| `interfaz/src/app/numeros.ts` | La rueda y el sonido de los campos de número |

Las cuentas están en `nucleo`, que no sabe nada de la base de datos. Por eso los ejemplos de los
requisitos son pruebas que se leen seguidas, en `plan.rs`: 428 palabras al día, 193 sesiones,
11 de agosto de 2027.

## De la tecla a la barra

1. La sesión cuenta las palabras en memoria y cada 10 segundos las guarda en
   `registro_palabras`, como hasta ahora.
2. Después de guardar, `sesion_en_marcha.rs` envía el aviso `guardado`. No lleva ningún dato.
3. `objetivos.ts` lo oye, solo si el apartado está abierto, y pide `listar_objetivos`.
4. `leer_aportes`, en `datos`, busca lo que pasa los filtros de cada objetivo. Cada fila es un
   **aporte**: lo que hizo una sesión en un día.
5. `situacion`, en `nucleo`, convierte los aportes en lo que se ve: lo hecho, la marca, la cuota
   de hoy, el estado y el plan de cada plazo.
6. `frases.ts` lo escribe: «Hoy te quedan 308 de 428 palabras».

No se guarda ningún total. Si corriges una sesión antigua o borras otra, los objetivos cambian
solos, porque se calculan cada vez.

## Los aportes

Un aporte dice de qué sesión es, qué día **empezó** la sesión y qué día se hizo esa parte. Con
los dos días se resuelve la medianoche. La sesión de 23:30 a 00:30 da dos:

| Empezó | Se hizo | Palabras |
| --- | --- | --- |
| 24 | 24 | 600 |
| 24 | 25 | 200 |

En un objetivo diario, `lo_que_cuenta` mira cuándo empezó: 800 el 24 y 0 el 25. Si la marcas, hay
una fila en `objetivo_sesion`, y el 25 suma además lo que se hizo ese día: 200.

El tiempo sale de `v_sesion_dia`, una vista que parte cada sesión por las medianoches y quita de
cada trozo la parte de las pausas que cae en él. Es una consulta **recursiva**: el primer trozo
va del inicio a la medianoche, y cada uno crea el siguiente mientras quede sesión.

## El plan

Todo parte de lo que faltaba **al empezar el día**. Así la cuota de hoy no se mueve mientras
escribes, y hoy no cuenta como retraso hasta que acaba.

Cada plazo se gasta en su unidad (días de escritura, horas o sesiones), pero la cuenta es la
misma:

- **Necesario:** lo que falta entre lo que queda del plazo. 57.700 palabras entre 135 días son 427,4.
- **Marca:** la parte de la meta que corresponde a la parte del plazo ya gastada.
- **Exigencia:** lo necesario entre lo que sueles hacer. Con varios plazos, manda el que tenga más.

El núcleo devuelve los decimales y la interfaz redondea hacia arriba lo que hay que hacer: con
427 al día no se llegaría.

## La meta tiene fecha

`objetivo_meta` guarda la meta desde cada día. En uno diario, pasar de 500 a 700 añade una fila
que empieza hoy: ayer se sigue comparando con 500. En uno que no se repite solo hay una.

## El formulario

Con cada cambio se vuelve a leer entero, con `leerObjetivo`. De ahí salen qué campos se ven y la
ficha que se envía a `probar_objetivo`, que hace lo mismo que al guardar pero sin escribir nada.
Se espera 150 ms sin cambios para no pedir un plan por cada tecla.

Mientras tanto puede haber una sesión en marcha, y la lista se relee cada 10 segundos. Por eso el
formulario se queda con la ficha con la que se abrió, y lo que llega después no pisa lo que estás
rellenando.

## Los calendarios

`app-mes` pinta un mes con CSS Grid y se ocupa de las flechas, de pasar de mes y de arrastrar.
No sabe nada de objetivos: recibe una **casilla** por día, con su texto y su clase, y avisa de lo
que se hace con `pulsar`, `mover` y `pasar`. Lo usan `calendario-objetivos` y los
campos de fecha.

Hay un solo calendario de objetivos. El desplegable elige qué se ve y en qué se marca: todos o uno.
«Calendario», en una tarjeta, elige el suyo. Si se ve o no se guarda en la preferencia
`calendario_objetivos`.

- `calendario-objetivos` lee el mes y sabe qué días están elegidos: el que pulsas y, con Mayús, todos
  hasta otro.
- `detalle-dias` enseña qué hay en ellos y tiene el botón de los días libres, que se guardan en
  `dia_libre`: con el número del objetivo o vacío, si es para todos.
- `objetivos/lineas.ts`, que usa también el calendario del widget, tiene los cálculos de los dos: qué se dice de un objetivo en un día y cuánto suma en
  varios.

Leer un mes obliga a recorrer todo el historial. Por eso, mientras escribes, el calendario se pone al
día como mucho cada 15 segundos, y la lista cada vez que se guarda. Lo que cambias tú se ve al
momento.

Las dos columnas dependen del sitio que hay para el contenido, no del tamaño de la ventana. Por eso
usan `@container pagina`, que es el `main` de la ventana principal.

**Lo que toca cada día** lo calcula `agenda`, en `plan.rs`. En los objetivos que se repiten,
reparte lo que falta entre los días de escritura del periodo. En los de una vez usa el plazo que
más aprieta de los que van por días. Unas horas o unas sesiones no dicen en qué días se gastan:
si no hay otro plazo, el calendario avisa de que no hay nada repartido.

**Mover un día a otro** intercambia sus marcas. Cada día se escribe o es libre; `intercambiar`
dice qué marca hay que poner en cada uno para que hagan lo que hacía el otro. Si un martes pasa a
un sábado en el que no se escribía, el martes queda en `dia_libre` y el sábado en
`dia_escritura`. Los libres de todos los objetivos solo se mueven viendo todos.

**El trabajo de varios días** se guarda como **jornadas**: cuántos días de trabajo se hacen en uno.
Lo normal es 1; en un día libre, 0. `juntar` suma las de dos días y deja el primero a 0. Todo el plan
cuenta jornadas en vez de días, así que juntar dos no cambia lo que toca en los demás: el total es
el mismo.

**De qué día viene cada jornada** se guarda en `objetivo_jornada`, solo si no está en el suyo. Al
devolverla se busca dónde está, aunque haya pasado por varios días, y se le quita a ese. La ✕ marca
el día libre sin borrar su trabajo, y por eso vuelve entero.

**Lo hecho no se mueve de verdad.** `objetivo_traslado` dice que, en ese objetivo, una sesión se
apunta a otro día. `leer_historia` lee los aportes y `recolocar` les cambia el día antes de hacer
ninguna cuenta. Por eso el historial y los demás objetivos no se enteran.

**Deshacer** funciona con lo que devuelve cada cambio: una `Vuelta`, con las marcas y los sitios que
había antes, solo de lo que ha cambiado. La interfaz la guarda mientras se ve el aviso y, si pulsas
«Deshacer», la envía a `deshacer_dias`, que la repone.

## Conceptos de Rust que aparecen

- **Tipo con un solo dato** (`struct Dia(i64)`): por dentro es un número de días, pero el
  compilador no deja mezclarlo con otro número, como el de una sesión.
- **Enumeración con datos** (`Plazo::Horas(100.0)`): cada plazo lleva lo suyo. El `match` obliga a
  atenderlos todos: si se añade uno, el programa no compila hasta decidir qué pasa con él.
- **Referencias con vida** (`Cuentas<'a>`): las cuentas miran el objetivo y la historia sin
  copiarlos. `'a` promete que no durarán más que ellos.
- **`BTreeSet`** y **`BTreeMap`**: un conjunto y un diccionario ordenados. El primero dice deprisa
  si un día es libre; el segundo, qué toca cada día.
- **Cadenas de iteradores** (`filter`, `map`, `max_by`): se leen de arriba abajo, como en Python
  `(f(x) for x in lista if ...)`. No calculan nada hasta que alguien pide el resultado.
- **`#[serde(tag, content)]`**: escribe un plazo como `{ "tipo": "horas", "valor": 100 }`, que en
  TypeScript es una unión.
- **`#[serde(flatten)]`**: pone los campos de la ficha junto a los del objetivo, sin anidarlos.

## Cómo se ha comprobado

`crates/datos/src/objetivos.rs` prueba cada filtro, la medianoche, los días libres y la papelera
con una base en memoria, y `traslados.rs`, los días movidos y su vuelta. `objetivos.spec.ts` prueba el apartado; `frases.spec.ts`, los textos;
`calendario.spec.ts`, el mes, el campo de fecha y arrastrar; `numeros.spec.ts`, la rueda.
