# Papelera, metas y aspecto (v0.3.2)

Cambios pedidos tras probar la v0.3.1. Aquí se explica cómo están hechos; las reglas están en
[`requisitos.md`](requisitos.md).

## Del botón «Borrar» a la papelera

Pulsas «Borrar» en una sesión del historial:

1. **La interfaz lo pide.** `borrado.service.ts` llama a la orden `borrar` con el tipo y el
   número, vuelve a leer la lista y enseña el aviso con «Deshacer».
2. **El núcleo pone una fecha.** `crates/datos/src/papelera.rs` rellena la columna
   `borrado_en`. No se borra ninguna fila.
3. **Deja de sumar.** Los totales salen de dos vistas, `v_registro` y `v_sesion`, que se
   saltan lo que tiene fecha de borrado. Ninguna consulta tiene que acordarse.
4. **«Deshacer» y «Recuperar» son lo mismo:** vacían esa columna.
5. **A los 5 días se elimina.** `mantenimiento()`, en `estado.rs`, lo revisa al abrir la
   aplicación y al empezar o acabar una sesión. Antes hace la copia diaria, si toca.

Un proyecto borrado no marca sus sesiones: desaparecen porque las vistas miran también el
proyecto. Por eso, al recuperarlo, una sesión que ya estaba en la papelera sigue en ella.

## Estar en la propia aplicación

Antes no contaba como salida, y el tiempo seguía sin fin. Ahora `Foco::Propio` se trata como
cualquier programa de fuera, con su margen. Eso trae dos casos especiales:

- **Pulsar «Iniciar» o «Reanudar»** se hace desde la aplicación. El campo `por_entrar`, en
  `sesion.rs`, recuerda que se espera a entrar en una aplicación de la sesión, y entonces el
  tiempo arranca solo.
- **El primer clic en el widget.** El widget cuelga del escritorio y, la primera vez que se
  pulsa, Windows cree que ya estaba activo y no avisa. Por eso el propio widget dice que lo han
  pulsado (orden `usar_widget`) y la escucha mira qué hay delante.

## Cumplir la meta

`Metas::principal`, en `metas.rs`, dice cuál manda: la elegida o, si está sin rellenar, la
otra. Al cumplirla, `sesion_en_marcha.rs` avisa del premio. Con «Interrumpir» activado, además:

1. Pausa la sesión como si se hubiera pulsado «Pausar» y marca `cumplida`.
2. `widget::llamar` trae el widget, aunque se hubiera quitado, y lo deja por encima.
3. El widget ignora el teclado un segundo y medio, y algo más con cada tecla que siga
   llegando: `frenar`, en `widget.ts`.

## Tema y zoom

- **Tema.** `ventana.ts` pone o quita la clase `dark` según las preferencias de cada ventana.
  La barra de título la pinta Windows, y se cambia desde `barra_de_titulo.rs`. No se usa la
  función de Tauri porque cambia el tema de todas las ventanas a la vez.
- **Zoom.** Es el del navegador. El widget cambia además de tamaño, y la ventana principal, su
  tamaño mínimo, para que todo siga cabiendo.

## Archivos nuevos

| Archivo | Qué hace |
| --- | --- |
| `crates/datos/migraciones/004_papelera_y_meta_principal.sql` | Las columnas nuevas y las vistas |
| `crates/datos/src/papelera.rs` | Borrar, recuperar, eliminar y lo que caduca |
| `crates/sistema/src/windows/barra_de_titulo.rs` | Oscurece la barra de título de una ventana |
| `src-tauri/src/ordenes/papelera.rs` | Las órdenes de la papelera |
| `principal/papelera/` | El apartado de la papelera |
| `principal/ajustes/aspecto.ts`, `dias-papelera.ts` | Los ajustes nuevos |
| `zoom.ts` | Los tamaños posibles y las teclas que los cambian |
| `sonido-botones.ts` | El sonido de los botones, común a las dos ventanas |

## Conceptos que aparecen

| Concepto | Qué es | Dónde verlo |
| --- | --- | --- |
| Borrado lógico | Marcar en lugar de borrar, para poder volver atrás | `papelera.rs` |
| Vista SQL | Una consulta con nombre que se usa como una tabla | Migración 004 |
| `Default` | El valor de fábrica de un tipo: `Meta::Palabras` | `metas.rs` |
| `AtomicBool` | Un sí o no que varios hilos pueden mirar a la vez | `widget.rs`, `LLAMANDO` |

## Consumo

Mediciones del 25 de diciembre de 2026 en el ordenador de desarrollo, de pocos segundos cada
una y con las herramientas de depuración conectadas:

| Situación | Memoria máxima | Límite |
| --- | --- | --- |
| Widget quitado y ventana cerrada | 4,3 MB | 20 MB |
| Sesión activa, tras un hito y un premio | 117,5 MB | 120 MB |
| Lo mismo, con el widget al 125 % | 119,5 MB | 120 MB |
| Lo mismo, con el widget al 150 % | **125,4 MB, se pasa** | 120 MB |
| Con la ventana principal, tras recorrerla | 255,8 MB | 300 MB |

La CPU se queda por debajo del 0,25 % en todas.

- Al **cambiar** el zoom con el widget abierto se llega a unos 135 MB. Baja al volver a abrir
  la aplicación.
- El widget se crea ya con su tamaño, y no pequeño para agrandarlo después: ahorra unos 10 MB.
- Los primeros papelitos de esta versión, 36 y con las esquinas redondeadas, gastaban unos
  10 MB. Los de ahora, unos 3.
- El paquete inicial del widget pasa de 169 a 173 kB.
