# Diseño, recompensas y sonido (v0.3.1)

La aplicación hace lo mismo que en la v0.3.0, con otro aspecto y otro tacto. Cómo se debe
ver, mover y sonar está en [`DESIGN.md`](../DESIGN.md); aquí se explica cómo está hecho.

## De la palabra 100 al sonido

Estás en Obsidian y escribes la palabra número 100:

1. **El núcleo decide.** `recompensas.rs` compara el avance con el mayor que ha habido en la
   sesión. Es un hito nuevo, así que devuelve `Hito(1)`. Si borras y vuelves a escribir, el
   mayor no cambia y no hay premio.
2. **Se manda un aviso.** `sesion_en_marcha.rs` emite `"recompensa"` a las ventanas, aparte
   del aviso normal con las cifras.
3. **El widget lo celebra.** `widget.ts` lo recibe por `NucleoService.alPremiar`, toca el
   sonido y hace botar la cifra. Solo lo hace el widget: si la ventana principal está
   abierta, no suena dos veces.
4. **El audio se apaga** a los dos segundos, para no gastar.

Si a la vez se cumple una meta, el núcleo devuelve solo `Meta`. Si esa meta tiene alarma, el
aviso lleva `en_silencio` y se celebra sin sonido.

## Qué pasa al finalizar

| Paso | Qué ocurre |
| --- | --- |
| «Finalizar» | La sesión se guarda como finalizada **antes** de que empiece el recuento |
| Recuento | Las cifras suben de una en una. Un clic, Intro o Escape lo completan |
| «Guardar y cerrar» | Añade la nota, las etiquetas y el total. La cifra vuela hasta «Sesiones» |
| «Seguir escribiendo» | Reabre la misma sesión. El rato en el resumen queda como pausa a mano |
| Cerrar la ventana | Solo se pierde lo rellenado sin guardar |

Una sesión interrumpida pide antes la hora a la que terminó.

## Borrar con «Deshacer»

Al borrar una plantilla o una etiqueta desaparece de la pantalla, pero **no se borra hasta que
se cierra el aviso**, a los seis segundos. Deshacer es, por tanto, no llegar a borrar. Lo
lleva `borrado.service.ts`.

- Con el ratón encima del aviso, la cuenta se para.
- Al cerrar la ventana se borra lo que estuviera esperando. Si no da tiempo, se conserva.
- Las sesiones y las aplicaciones no se pueden recuperar, y por eso piden confirmación.

## El widget no carga lo de la ventana principal

- **Dos compilaciones.** `npm run build` compila la interfaz dos veces: una para el widget y
  otra para la ventana principal, en la carpeta `principal/`. Juntas, las partes de Angular
  que solo usa la principal acaban en el archivo que carga el widget. En la del widget,
  `cual-principal.ts` se cambia por una ventana vacía (ver `angular.json`).
- **Dos hojas de estilos.** `styles.css` la cargan las dos ventanas. `principal.css`, con
  Tailwind, solo la principal.

| Paquete inicial del widget | Sin comprimir |
| --- | --- |
| v0.3.0 | 159 kB |
| v0.3.1 | 169 kB |

Los 10 kB de más son el código propio de sonido y movimiento, no los componentes.

Con `npm run desarrollo` las dos ventanas comparten compilación, para que recargue rápido.

## Qué hace cada archivo nuevo

### Rust

| Archivo | Qué hace |
| --- | --- |
| `crates/nucleo/src/recompensas.rs` | Decide cuándo hay un hito o una meta que celebrar, una sola vez |
| `crates/datos/src/ajustes.rs` | Guarda además el sonido, el movimiento y las palabras por hito |
| `crates/datos/src/sesiones.rs` | Reabre una sesión finalizada |
| `src-tauri/src/ordenes/preferencias.rs` | Lee y cambia las preferencias, y avisa a las dos ventanas |

### Interfaz, común a las dos ventanas

| Archivo | Qué hace |
| --- | --- |
| `tema.css` | Los colores, en claro y en oscuro |
| `ventana.ts` | Pone el tema y el movimiento reducido, y carga la hoja de la principal |
| `movimiento/muelles.ts`, `animar.ts` | Los dos muelles, el bote y los papelitos |
| `movimiento/cifra.ts` | La cifra de rodillos: solo giran los dígitos que cambian |
| `sonido.service.ts` | Los sonidos, generados con código a partir de notas |
| `preferencias.service.ts` | Las preferencias, siempre al día |

### Interfaz, ventana principal

| Archivo | Qué hace |
| --- | --- |
| `ui/` | Los componentes que genera spartan/ui, adaptados. Son código nuestro |
| `principal.css` | Las piezas que se repiten: tarjetas, listas y formularios |
| `principal/barra-lateral/` | Los apartados. También se recorren con las flechas |
| `principal/barra-sesion/` | La sesión, siempre a la vista |
| `principal/resumen/` | El recuento y lo que se añade después |
| `principal/a-mano/` | Empezar una sesión eligiendo cada opción |
| `principal/sesiones/`, `ajustes/` | Reúnen lo que antes eran pestañas sueltas |
| `principal/comun/` | Aviso, fallo, carga y confirmación |
| `movimiento/indicador.ts` | El fondo que se estira hasta la pestaña elegida |
| `movimiento/recolocar.ts` | Desliza las tarjetas a su sitio cuando algo cambia |
| `movimiento/volar.ts`, `rodar.ts` | La cifra que vuela y la que sube |

## Conceptos que aparecen

| Concepto | Qué es | Dónde verlo |
| --- | --- | --- |
| `enum` con datos | Cada caso puede llevar un valor: `Hito(3)` | `recompensas.rs` |
| `Option` como resultado | «Hay premio o no hay», sin un caso especial | `Recompensas::revisar` |
| FLIP | Medir antes, cambiar, medir después y animar la diferencia | `recolocar.ts` |
| Web Audio | El navegador genera el sonido: una onda, su volumen y su final | `sonido.service.ts` |
| Directiva | Añade comportamiento a un elemento sin ser un componente | `indicador.ts` |

## Consumo

Mediciones del 25 de diciembre de 2026 en el ordenador de desarrollo, de 6 a 8 segundos cada
una y con las herramientas de depuración conectadas:

| Situación | Memoria máxima | Límite | CPU media | Límite |
| --- | --- | --- | --- | --- |
| Widget visible, recién abierto | 115,3 MB | 120 MB | 0,08 % | 1 % |
| Sesión activa, después de un hito y un premio | 117,1 MB | 120 MB | 0,12 % | 1 % |
| Con la ventana principal y 50 sesiones en el historial | 229,2 MB | 300 MB | 0,04 % | 1 % |

El widget cumple, pero con poco margen: en la v0.3.0 la sesión activa llegaba a 101,2 MB. La
diferencia es memoria gráfica y el audio, que el navegador no devuelve hasta que se cierra la
ventana. Hay que vigilarlo en la fase 3, cuando haya más de un widget.
