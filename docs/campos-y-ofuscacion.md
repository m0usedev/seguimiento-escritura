# Campos propios, etiquetas por proyecto y datos ofuscados (v0.3.3)

Aquí se explica cómo están hechos; las reglas están en [`requisitos.md`](requisitos.md).

## De «6 páginas» al total del proyecto

Acabas una sesión, marcas `borrador-1`, aparece «Páginas» y escribes 6:

1. **Sale el campo.** `campos/cierre.ts` guarda qué etiquetas están marcadas en ese momento y
   filtra con ellas los campos del proyecto. Uno que ya tenía algo apuntado sale siempre: si
   no, al quitar la etiqueta se perdería sin que lo vieras.
2. **Se lee el formulario.** Cada campo es un `<input>` que se llama `campo_` y su número.
   `leerCierre`, en `formularios.ts`, recoge los que no están vacíos.
3. **Se guarda.** `cambiar_valores`, en `crates/datos/src/campos.rs`, sustituye lo apuntado en
   la sesión por lo nuevo, dentro de la misma transacción que la nota y las etiquetas. Si algo
   falla, no cambia nada.
4. **Se suma al consultar.** No se guarda ningún total. `campos()` los calcula con la vista
   `v_valor`, que se salta las sesiones de la papelera.

## Los tres totales de un campo

| Cifra | Qué suma |
| --- | --- |
| `total` | Todas las sesiones, cada una una vez |
| `por_etiqueta` | Las sesiones con esa etiqueta. Una con dos etiquetas está en las dos filas |
| `resto` | Las que no tienen ninguna de las etiquetas del campo |

Por eso las partes pueden sumar más que el total. La interfaz enseña el total solo si hay más
de una parte.

## Lo que se quita y lo que no

- **Campo en la papelera:** lo apuntado se queda en `sesion_campo`, pero no se lee. Corregir
  la sesión mientras tanto no lo toca, y al recuperar el campo vuelve.
- **Sesión que cambia de proyecto:** lo apuntado se elimina, porque los campos son del
  proyecto anterior. El historial lo avisa antes de guardar.
- **«Seguir escribiendo»:** se conserva. Al volver a finalizar, `finalizar` parte de lo que ya
  tenía la sesión.

## Etiquetas de un proyecto

La columna `proyecto_id` de `etiqueta` dice de quién es; vacía, es general.

- **La migración 007 rehace la tabla.** Antes el nombre era único en toda ella, y SQLite no
  deja quitar eso sin crearla de nuevo. Con la vigilancia de relaciones activada, borrar la
  tabla antigua quitaría en cadena todas las etiquetas puestas. Por eso `Base::preparar` la
  apaga mientras migra y después comprueba con `foreign_key_check` que nada quedó suelto.
- **Nombres.** Dos índices impiden repetir entre las generales y dentro de un proyecto. El
  choque entre una general y una de un proyecto lo mira `comprobar_libre`.
- **Nadie se queda con una ajena.** Cada vez que se guardan las etiquetas de algo,
  `quitar_ajenas` retira las de otro proyecto. Así vale igual al cambiar una sesión de
  proyecto o al quitar el proyecto fijo de una plantilla.
- **Cambiar de sitio.** `comprobar_sin_usar_fuera` busca en las cuatro tablas dónde se usa y
  lo dice en el aviso.

### De lo que escribes en el buscador a la etiqueta puesta

1. `selector-etiquetas.ts` filtra las de `EtiquetasService` con lo escrito, sin tildes.
2. Al elegir «Solo para este proyecto», manda `crear_etiqueta` con el número del proyecto.
3. El núcleo la guarda y devuelve su número; el servicio lee la lista otra vez.
4. El selector la añade como ficha, con un `<input type="hidden" name="etiquetas">` dentro.
   Para el formulario es lo mismo que una casilla marcada, así que `marcadas` no cambia.

## Ofuscar

El estado vive en el núcleo, en `Abierta.ofuscada` (`sesion_en_marcha.rs`), y no en cada
ventana. El botón del ojo manda la orden `ofuscar_sesion`; el hilo de la sesión lo apunta y
envía la vista a las dos ventanas, como hace con las palabras. Así nunca dicen cosas distintas.

Al cumplir la meta principal, `poner_al_dia` lo quita antes de celebrar el premio, para que se
vea la cifra. Es una sola vez: si lo vuelves a poner, se queda.

Como pertenece a la sesión abierta, al finalizar desaparece con ella. No se guarda: si la
aplicación se cierra a medias, al continuar vuelve a valer lo que decía la plantilla, que se
copia a la sesión al empezar (columna `ofuscar`).

En la pantalla es un desenfoque de CSS, `.ofuscado`, sobre el texto muy tenue y dos gotas que
se mueven y cambian de forma. La clase `fluye` las pone en marcha solo mientras se cuenta. Las cifras llevan además `aria-hidden`,
para que un lector de pantalla tampoco las lea.

## Rust que aparece

- **`matches!(tipo, Tipo::Sesion | Tipo::Campo)`** pregunta si un valor es uno de esos casos.
  Es un `match` que devuelve sí o no.
- **`for Valor { campo, valor } in valores`** saca los dos datos de cada elemento al recorrer
  la lista. `valores` está prestada, así que son referencias y se leen con `*valor`.
- **`borrado.proyecto.as_deref()`** convierte un `Option<String>` en `Option<&str>`, para
  compararlo con un texto fijo sin copiarlo.

- **`conexion.prepare(…)?.exists(())?`** prepara la consulta y dice solo si devuelve algo.
- **`let Some((a, b)) = repetida else { return Ok(()) };`** saca los datos si los hay y, si
  no, termina ahí. Ahorra anidar todo lo demás dentro de un `if`.

## Consumo

Medido con una sesión en marcha y la pantalla al 175 %, la guía es 120 MB:

| Situación | Memoria media | CPU media |
| --- | --- | --- |
| Datos a la vista | 118 a 121 MB, como la v0.3.2 | Menos del 0,1 % |
| Datos ofuscados | 115 a 132 MB | 0,15 a 0,5 % |

El desenfoque necesita pintar aparte lo que cubre, y la tinta, repintarlo al moverse. Por eso
va a unas 12 imágenes por segundo: a 20 gastaba de 0,8 a 1,1 %, y a 60, un 2,5 %. Solo gasta
mientras está puesta y la sesión cuenta.
