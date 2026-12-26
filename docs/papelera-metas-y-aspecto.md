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
2. `noticia.rs` decide qué ventana la da y la trae delante. Es el widget, salvo que esté
   quitado y en Ajustes se haya elegido la aplicación.
3. Si esa ventana está cerrada, el aviso del premio llegaría antes de que cargue y se
   perdería. Por eso se deja apuntado en `Estado`, y la ventana lo recoge al abrirse
   (`recoger_recompensa`).
4. La ventana ignora el teclado un segundo y medio, y algo más con cada tecla que siga
   llegando: `freno-teclado.service.ts`.
5. El widget se queda por encima hasta que pierde el foco. Si Windows no se lo ha dado,
   `llamar`, en `widget.rs`, lo baja a los 10 segundos.
6. Si estaba quitado, se vuelve a quitar al pulsar «Seguir» o «Finalizar»:
   `terminar_noticia`.

## Editar la plantilla desde el widget

Funciona igual que el premio: la orden `editar_plantilla` apunta cuál es en `Estado`, avisa y
abre la ventana principal. Si estaba abierta, oye el aviso; si no, la recoge al cargar.

## Qué proyecto toca

El ajuste `proyecto_actual` es el único que lo dice. Lo cambian «Usar este», el desplegable del
widget y elegir una plantilla que tenga el suyo (`elegir_plantilla`, en `plantillas.rs`). Antes
la plantilla mandaba siempre, y elegir otro proyecto no se notaba.

## Sonido y movimiento por ventana

Cada preferencia lleva el nombre de su ventana: `volumen_principal`, `volumen_widget`. La
interfaz sabe en cuál está con `VENTANA`, en `ventana.ts`, y lee la suya. La migración 005
copia lo que ya se había elegido a las dos.

El botón de silencio es una preferencia más, `silencio`, común a las dos. Por eso, al pulsarlo
en una ventana, la otra se entera sola. `sonido.service.ts` la mira antes de cada sonido, y el
núcleo, antes de cada alarma. Al activarlo se corta también la que esté sonando.

`palabras_por_hito` está en los ajustes y en cada plantilla. En la plantilla puede ir vacía, y
entonces manda la de los ajustes.

## Mostrar y quitar el widget

Una ventana de Windows aparece y desaparece de golpe. Para animarla, la del widget es
transparente y el fondo lo pinta la página:

1. `quitar`, en `widget.rs`, avisa con `widget: false`. La página pone la clase `fuera` y se
   desmonta en 270 ms.
2. A los 300 ms se oculta la ventana y poco después se destruye, para liberar su memoria.
3. Si entre medias se pide otra vez, `mostrar` avisa con `widget: true` y vuelve a aparecer.

Al aparecer, `main` lleva la clase `montando` y cada pieza tiene en `widget.css` de dónde viene
y en qué orden. Cuando acaban las animaciones, `widget.ts` quita la clase: así lo que cambie
después, como un botón al iniciar, no se vuelve a montar.

El mismo aviso le sirve a la ventana principal para saber qué debe decir su botón.

## Tema y zoom

- **Tema.** `ventana.ts` pone o quita la clase `dark` según las preferencias de cada ventana.
  La barra de título la pinta Windows, y se cambia desde `barra_de_titulo.rs`. No se usa la
  función de Tauri porque cambia el tema de todas las ventanas a la vez.
- **Zoom.** Es el del navegador. El widget cambia además de tamaño, y la ventana principal, su
  tamaño mínimo, para que todo siga cabiendo. Cambiar ese mínimo la sacaba de la pantalla
  completa. Ahora solo se toca si el zoom es otro, y si ocupa toda la pantalla se espera a que
  deje de ocuparla: `ajustar_minimo`, en `principal.rs`.

## Archivos nuevos

| Archivo | Qué hace |
| --- | --- |
| `crates/datos/migraciones/004_papelera_y_meta_principal.sql` | Las columnas nuevas y las vistas |
| `crates/datos/migraciones/005_efectos_por_ventana.sql` | Sonido y movimiento por ventana, y los hitos de cada plantilla |
| `src-tauri/src/noticia.rs` | Qué ventana dice que se ha cumplido la meta |
| `interfaz/src/desplegable.css` | El aspecto de las opciones de los desplegables |
| `freno-teclado.service.ts` | Ignora las teclas que ya venían de camino |
| `movimiento/celebrar.ts` | El hito y el premio, comunes a las dos ventanas |
| `crates/datos/src/papelera.rs` | Borrar, recuperar, eliminar y lo que caduca |
| `crates/sistema/src/windows/barra_de_titulo.rs` | Oscurece la barra de título de una ventana |
| `src-tauri/src/ordenes/papelera.rs` | Las órdenes de la papelera |
| `principal/papelera/` | El apartado de la papelera |
| `principal/ajustes/aspecto.ts`, `dias-papelera.ts`, `hitos-y-metas.ts` | Los ajustes nuevos |
| `zoom.ts` | Los tamaños posibles y las teclas que los cambian |
| `sonido-controles.ts` | El sonido de los botones, las casillas, los desplegables y las barras, común a las dos ventanas |

## Conceptos que aparecen

| Concepto | Qué es | Dónde verlo |
| --- | --- | --- |
| Borrado lógico | Marcar en lugar de borrar, para poder volver atrás | `papelera.rs` |
| Vista SQL | Una consulta con nombre que se usa como una tabla | Migración 004 |
| `Default` | El valor de fábrica de un tipo: `Meta::Palabras` | `metas.rs` |
| `AtomicBool` | Un sí o no que varios hilos pueden mirar a la vez | `widget.rs`, `LLAMANDO` |
| `Option::take_if` | Saca un valor solo si cumple algo, y deja el hueco vacío | `estado.rs`, `recoger_recompensa` |

## Consumo

Mediciones del 25 de diciembre de 2026 en el ordenador de desarrollo, de pocos segundos cada
una y con las herramientas de depuración conectadas:

| Situación | Memoria máxima | Límite |
| --- | --- | --- |
| Widget quitado y ventana cerrada | 4,3 MB | 20 MB |
| Sesión activa, tras un hito y un premio | 113,8 a 117,5 MB | 120 MB |
| Lo mismo, con el widget al 125 % | 119,5 MB | 120 MB |
| Lo mismo, con el widget al 150 % | **125,4 MB, se pasa** | 120 MB |
| Con la ventana principal, tras recorrerla | 255,8 MB | 300 MB |

El 26 de diciembre, con la pantalla de Windows al 175 %, tres mediciones de cada versión en una
sesión activa tras un hito y un premio:

| Versión | Memoria media | Máxima |
| --- | --- | --- |
| Sin el montaje ni el desplegable de proyecto | 115,2 a 117,3 MB | 120,6 MB |
| Con ellos | 119,3 a 120,7 MB | 122,3 MB, se pasa |

La CPU se queda por debajo del 0,25 % en todas.

- Al **cambiar** el zoom con el widget abierto se llega a unos 135 MB. Baja al volver a abrir
  la aplicación.
- El widget se crea ya con su tamaño, y no pequeño para agrandarlo después: ahorra unos 10 MB.
- Los primeros papelitos de esta versión, 36 y con las esquinas redondeadas, gastaban unos
  10 MB. Los de ahora, unos 3.
- El paquete inicial del widget pasa de 169 a 189 kB.
