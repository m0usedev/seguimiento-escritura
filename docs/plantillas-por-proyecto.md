# Plantillas por proyecto (v0.3.4)

Aquí se explica cómo están hechas; las reglas están en [`requisitos.md`](requisitos.md).

## La idea: cada proyecto tiene su copia

Todas las plantillas están en la misma tabla. Dos columnas dicen qué es cada una:

| `proyecto_id` | `origen_id` | Qué es |
| --- | --- | --- |
| Vacío | Vacío | Una general, el modelo |
| 3 | 7 | La copia que tiene el proyecto 3 de la general 7 |
| 3 | Vacío | Una creada solo para el proyecto 3 |

Una sesión siempre empieza con la de un proyecto. Como es una copia, cambiarla no puede
afectar a nadie más. Si se borra la general, las copias se quedan.

La copia se hace al asignar la general a un proyecto (`anadir_plantilla`). Crear o cambiar una
general nunca se la da a quien no la tiene.

## De «500» a «600» en todos los proyectos

Cambias la meta de palabras de «Mañanas», una general que tienen Novela y Relatos:

1. **Se compara.** `plantillas.ts` pide a `cambiosEntre` los datos que no son iguales antes y
   después. Si no hay ninguno, o ningún proyecto la tiene, guarda sin preguntar.
2. **Se pregunta.** `aplicar-cambios.ts` enseña los proyectos y los cambios.
3. **Se manda.** La orden `guardar_general` lleva la ficha y los proyectos que la reciben. Con
   «Solo en la general», esa lista va vacía.
4. **Se reparte.** `guardar_general`, en `crates/datos/src/plantillas.rs`, lee la general como
   estaba, la guarda y llama a `llevar_cambios` con la copia de cada proyecto. Todo va en una
   transacción: si algo falla, no cambia nada.

`llevar_cambios` decide dato a dato con una regla: **si el proyecto tenía lo mismo que la
general, recibe lo nuevo; si tenía otra cosa, se queda como está.**

| Meta de palabras | General | Novela | Relatos |
| --- | --- | --- | --- |
| Antes | 500 | 500 | 800 |
| Después | 600 | 600 | 800 |

Las etiquetas van una a una, porque un proyecto puede tener además las suyas.

## Qué plantilla queda elegida

El ajuste `plantilla_actual` guarda el número de una copia, nunca el de una general.

- **Al cambiar de proyecto,** `misma_plantilla_en` busca en el nuevo la copia de la misma
  general. Si no la tiene, queda «Sin plantilla».
- **Al elegir una plantilla** se elige también su proyecto.
- **Al recibir el proyecto en uso su primera plantilla,** se elige sola, para poder iniciar.

Las dos ventanas reciben del núcleo, con el estado de la sesión, la lista ya filtrada
(`releer`, en `sesion_en_marcha.rs`). Así el desplegable de una y otra enseña lo mismo.

## Los botones de editar

Los del widget y los de la barra acaban en el mismo sitio, `EdicionService`:

1. **Desde el widget,** la orden `editar` deja apuntado en el núcleo qué se quiere editar y
   abre la ventana principal, que lo recoge. Está apuntado porque puede tardar en abrirse.
2. **Desde la barra** no hace falta el núcleo: `principal.ts` recibe el aviso directamente.
3. `principal.ts` va a Proyectos y deja lo pedido en `EdicionService`.
4. `proyectos.ts`, cuando tiene los datos, abre el formulario en la tarjeta del proyecto y la
   pone a la vista. Si es una plantilla, `plantillas-proyecto.ts` abre además la suya.

## Archivos nuevos

| Archivo | Qué hace |
| --- | --- |
| `migraciones/008_plantillas_por_proyecto.sql` | Añade `origen_id`, da a cada proyecto su copia de las generales y pasa la elegida a la copia |
| `selector-fichas/` | El buscador con fichas. Lo usan las etiquetas, que además se crean desde él, y las plantillas de un proyecto nuevo |
| `plantillas/formulario-plantilla.ts` | El formulario, que comparten las generales y las de proyecto |
| `edicion.service.ts` | Guarda lo que se ha pedido editar hasta que se abre su formulario |
| `plantillas/aplicar-cambios.ts` | La pregunta al guardar una general |
| `plantillas-proyecto/` | La lista dentro de la tarjeta del proyecto: añadir, editar, quitar y crear |

## Rust que aparece

- **`enum Edicion { Plantilla(i64), Proyecto(i64) }`** es un valor que es una cosa u otra, cada
  una con su número. Con `#[serde(tag = "tipo", content = "id")]` llega a la interfaz como
  `{ tipo: 'proyecto', id: 3 }`.
- **`impl FnOnce(&mut Base) -> Resultado<()>`** es un parámetro que recibe una función para
  llamarla una vez. `cambiar`, en `ordenes/plantillas.rs`, la usa para hacer lo mismo antes y
  después de tres órdenes distintas.
- **`fn llevar<T: PartialEq + Clone>`** vale para cualquier tipo `T` que se pueda comparar y
  copiar: un número, un texto o una lista.
- **`let Opciones { aplicaciones, etiquetas, … } = &mut opciones;`** saca todos los campos a la
  vez para cambiarlos. Si se añade uno a `Opciones` y se olvida ahí, no compila.
- **`etiquetas.retain(|id| …)`** deja en la lista solo lo que cumple la condición.
