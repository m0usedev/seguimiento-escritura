# Fase 1: conteo y datos

La aplicación cuenta palabras escritas, borradas, modificadas y pegadas en los programas que
elijas, y lo guarda en una base de datos SQLite por proyecto, aplicación y minuto.

## De la tecla a la pantalla y al disco

Ejemplo: con una sesión iniciada en el proyecto «Novela», escribes «casa » en Obsidian.

1. **Al iniciar** se fijan las reglas: `estado.rs` lee de la base las aplicaciones de
   escritura y se las da a la escucha, junto con el número de cada una.
2. **Obsidian pasa delante.** `foco.rs` averigua su nombre, y `escucha.rs` conecta el teclado
   y envía `Aviso::Foco(Dentro(Some(3)))`: se está escribiendo en la aplicación 3.
3. **La tecla se reduce a su clase.** `teclado.rs` devuelve `Letra` y olvida cuál era.
4. **Se cuenta.** `conteo.rs` suma la palabra al llegar el espacio, y `sesion.rs` la apunta
   en el lote de ese minuto y esa aplicación.
5. **Se pinta.** `estado.rs` envía las cifras a la interfaz, una vez por segundo como mucho.
6. **Se guarda.** Cada 10 segundos, al cambiar de programa y al finalizar, `registros.rs`
   escribe los lotes pendientes. En la misma operación actualiza la señal de vida de la
   sesión. Solo entonces se vacían los lotes: si falla, siguen en memoria.

Al pegar, `portapapeles.rs` abre el portapapeles, cuenta sus palabras y olvida el texto. Por
el canal viaja cuántas eran y su longitud.

## Cómo se decide cada cifra

El contador guarda la forma de las últimas palabras: cuántos caracteres tienen y si eran
letras o signos.

| Qué haces | Qué pasa |
| --- | --- |
| Borrar con Retroceso una palabra terminada | Borradas +1 |
| Volver con Retroceso a una palabra y cambiarla | Modificadas +1, sin contarla otra vez |
| Borrar solo el espacio y volver a ponerlo | Nada |
| Borrar una palabra sin terminar | Nada |
| Mover el cursor y borrar, o usar Supr | Borradas +1 por cada seis letras |
| Ctrl + Supr | Borradas +1 |
| Mover el cursor, teclear letras y mover otra vez | Modificadas +1 |

Los clics de ratón no se ven, así que corregir en otro punto tras un clic puede desviar algo
la cuenta. Las reglas completas están en `requisitos.md`.

## Qué hace cada archivo nuevo o cambiado

### `crates/nucleo`: las reglas

| Archivo | Qué hace |
| --- | --- |
| `cifras.rs` | Las cuatro cifras que se guardan. El avance se calcula a partir de ellas |
| `tecla.rs` | Añade Suprimir, borrar palabra y mover el cursor |
| `texto.rs` | Cuenta las palabras de un texto pegado y se queda solo con su forma |
| `conteo.rs` | Rehecho: recuerda las palabras recientes para saber qué se borra o modifica |
| `sesion.rs` | Reparte lo contado en lotes por minuto y aplicación, listos para guardar |

### `crates/datos`: la base de datos

Paquete nuevo. No depende de Tauri ni de Windows, y sus pruebas usan bases temporales.

| Archivo | Qué hace |
| --- | --- |
| `migraciones/001_inicial.sql` | El esquema completo del anexo de requisitos |
| `base.rs` | Abre el archivo y aplica las migraciones que falten, con una copia previa |
| `proyectos.rs`, `aplicaciones.rs` | Crear, cambiar y listar |
| `sesiones.rs` | Iniciar, finalizar y cerrar las que quedaron a medias |
| `registros.rs` | Guarda las palabras, contadas o escritas a mano |
| `ajustes.rs` | Preferencias, como el último proyecto o la carpeta de copias |
| `copias.rs` | La copia diaria y el límite de 30 |
| `error.rs` | Los errores, con un texto que se pueda enseñar |

### `crates/sistema`: lo propio de Windows

| Archivo | Qué hace |
| --- | --- |
| `escucha.rs` | Ahora dice en qué aplicación se escribe, no solo si cuenta |
| `teclado.rs` | Reconoce también Supr, los movimientos y las tres formas de pegar |
| `portapapeles.rs` | Mide el texto del portapapeles, solo al pegar |
| `programas.rs` | Lista los programas abiertos. No lee los títulos de las ventanas |
| `mensaje.rs` | El aviso de Windows si la aplicación no puede arrancar |

### `src-tauri`: la aplicación

| Archivo | Qué hace |
| --- | --- |
| `estado.rs` | Une sesión, escucha y base de datos. Aquí está el guardado cada 10 segundos |
| `ordenes/` | Lo que puede pedir la interfaz, un archivo por apartado |
| `principal.rs` | Abre la ventana principal |
| `capabilities/principal.json` | Sus permisos: recibir avisos y elegir una carpeta |
| `tauri.desarrollo.conf.json` | Otro identificador para desarrollar sin tocar tus datos |

### `interfaz`: Angular

| Archivo | Qué hace |
| --- | --- |
| `app.ts` | Elige qué pintar según la ventana. La principal va en un archivo aparte que el widget no carga |
| `principal/` | Los tres apartados y `datos.service.ts`, que habla con Rust |
| `peticion.ts` | Lanza una petición y lleva si está en curso o ha fallado |
| `formato.ts` | Números con punto de millares y fechas |

## Por qué se ha hecho así

- **Se guardan hechos, no totales.** El avance y el total del proyecto se calculan al
  consultar, así que no pueden contradecirse.
- **Una fila por minuto y aplicación.** La medianoche separa los días sin nada especial,
  porque cada fila lleva su fecha local.
- **Las aplicaciones y el proyecto se bloquean durante la sesión.** Sus palabras van unidas
  a ellos.
- **Dos turnos distintos en `estado.rs`,** uno para la sesión y otro para la base. Se piden
  siempre en el mismo orden para que dos hilos no se esperen el uno al otro.
- **Las copias usan la función de SQLite,** no copian el archivo: copiarlo mientras se
  escribe podría dejarlo a medias.
- **Sin temporizadores fuera de la sesión.** La copia diaria se comprueba al abrir la
  aplicación y al iniciar o finalizar.

## Conceptos de Rust que aparecen

| Concepto | Qué es | Dónde verlo |
| --- | --- | --- |
| Transacción | Varias escrituras que se guardan todas o ninguna | `registros.rs` |
| `enum` con datos | Cada opción puede llevar un valor dentro, como `Foco::Dentro(Some(3))` | `sesion.rs` |
| `impl FnOnce` | Recibir una función como argumento, igual que un callback | `con_base` en `estado.rs` |
| `drop` y ámbitos | Un turno se devuelve al salir de su bloque o al soltarlo a mano | `iniciar` en `estado.rs` |
| `#[derive(Serialize)]` | Genera la conversión a JSON para la interfaz | `proyectos.rs` |
| `impl From` | Convierte un error en otro, para poder usar `?` | `error.rs` |
| `include_str!` | Mete un archivo de texto dentro del programa al compilar | `base.rs` |
| `-> !` | Una función que no vuelve, porque cierra el programa | `main.rs` |

## Tus datos y cómo restaurar una copia

Todo está en `%APPDATA%\com.m0usedev.seguimiento-escritura`: la base es `datos.sqlite` y las
copias van en `copias`, salvo que elijas otra carpeta. Para volver a una copia:

1. Sal de la aplicación desde el icono junto al reloj.
2. Mueve a otra carpeta todos los archivos que empiezan por `datos.sqlite`: puede haber
   también un `-wal` y un `-shm`. Van juntos, porque los últimos cambios pueden estar en el
   `-wal`. No los borres hasta comprobar la copia.
3. Copia allí `seguimiento-AAAA-MM-DD.sqlite` y ponle de nombre `datos.sqlite`.
4. Abre la aplicación.

### Qué pasa con tus datos al actualizar

Instalar una versión nueva solo cambia el programa. Si el esquema de la base ha cambiado, se
actualiza al abrir la aplicación, con una copia previa.

El desinstalador tiene una casilla para eliminar los datos de la aplicación, sin marcar. Si
la marcas, borra esa carpeta entera, **incluidas las copias que estén dentro**. Para que se
salven, elige en «Copias» una carpeta de otro sitio.

## Consumo

Se mide como en la [fase 0](fase-0.md#medir-el-consumo). Hay una situación más,
`-Situacion principal`, para cuando la ventana principal está abierta.

Mediciones del 24 de diciembre de 2026 en el ordenador de desarrollo:

| Situación | Memoria máxima | Límite | CPU | Límite |
| --- | --- | --- | --- | --- |
| En la bandeja, sin ventanas ni sesión | 4,0 MB | 20 MB | 0,00 % | 0 % |
| Widget visible, sin sesión | 106,7 MB | 120 MB | 0,01 % | 1 % |
| Sesión activa con el widget visible, con teclas simuladas | 107,8 MB | 120 MB | 0,11 % | 1 % |
| Widget y ventana principal, sin sesión | 131,8 MB | 300 MB | 0,08 % | 1 % |

Son mediciones cortas, de 6 a 25 segundos.

## Lo que aún no hace

- Plantillas, cronómetro, pausas y salidas. Llegan en la fase 2.
- Elegir entre continuar o finalizar una sesión interrumpida. De momento se finaliza sola
  con la hora del último guardado.
- Etiquetas: sus tablas existen, pero no su pantalla.
- El widget no recuerda dónde lo dejas. Llega en la fase 3.
