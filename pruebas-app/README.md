# Pruebas de la aplicación

Comprueban lo que las pruebas de Rust y de Angular no pueden: la aplicación abierta de verdad, con
ventanas, teclado y ratón. No se pasan en GitHub.

**Quitan el teclado y el ratón mientras duran.** En cada entrega se lanzan las de lo nuevo, y las de lo
que ya estaba solo si el cambio puede afectarle. Todas juntas, al acabar la fase completa y antes de
publicar la versión que la cierra.

## Con la aplicación real

Usan la aplicación de **desarrollo** y su base, y se niegan a abrir la instalada. No cambian los datos
de la instalada.

1. Compila la de desarrollo: `npx tauri build --no-bundle --config src-tauri/tauri.desarrollo.conf.json`
2. Abre la de desarrollo una vez y crea un proyecto, si su base está vacía.
3. Lanza las que quieras: `npm run pruebas-app -- objetivos objetivos-dias`

Si una se corta a medias, su sesión se queda en la base de desarrollo y suma palabras a los objetivos de
hoy: `widget-objetivos` falla hasta que se borra esa sesión desde la aplicación.

Sin nombres, dice cuáles hay. Con `todas`, las lanza una detrás de otra. `npm run instalador` deja en
el mismo sitio la aplicación normal: después hay que volver al paso 1.

La ventana de los logros y la del widget se distinguen en que la primera no se puede activar, porque
tienen el mismo título y casi el mismo tamaño. Si una prueba nueva busca el widget, tiene que hacer lo
mismo: está en `DeLogros`, en `ventanas/widget.cs`.

`webs` necesita Chrome y Edge. `memoria` no dice si va bien o mal: enseña las cifras. Mide el
widget, los logros (salen en la pantalla) y el panel; con `SOLO_PANEL=1`, solo el panel.

## Solo la interfaz

Abren la interfaz ya compilada en Edge, sin ventana y con un núcleo de mentira. No molestan.

1. `npm --prefix interfaz run build`. Con `ng build` a secas falta la ventana principal
2. `node pruebas-app/vista/usar.mjs`, `llevar-a-otro-dia.mjs`, `devolver-a-su-dia.mjs`,
   `ir-al-objetivo.mjs`, `calendario-del-widget.mjs`, `datos-del-widget.mjs` o `logros-de-serie.mjs`

`pizarra.mjs` comprueba la pizarra del widget: que quepa en cada ancho, también al editar, y arrastrar con el
ratón. Deja sus capturas en `salida/`. Con `simulado({ pizarra })` se elige qué enseña el widget.

`linea-de-tiempo.mjs` comprueba la línea de una sesión y su reparto en barras.

`panel.mjs` también, para los calendarios del panel, y `graficas.mjs`, para las gráficas: los tipos,
varias medidas, pulsar un elemento y el formulario. Las dos clases van en la misma cuadrícula, y cada tarjeta
se busca por su clave: `[data-tarjeta="grafica-1"]` o `[data-tarjeta="calendario-1"]`. Los dibujos de
ECharts solo se comprueban aquí y en la aplicación real: las pruebas de Angular no lo cargan.

`graficas.mjs` se puede pasar por partes, diciendo cuál: `usar`, `tipos`, `varias`, `circular` o `pequena`.
Cada una tarda unos 8 segundos.

Edge se abre sin sincronizar ni extensiones. Aunque el perfil sea nuevo, entra con la cuenta de Windows y se
traía las del usuario: una abría una pestaña que tapaba la prueba y la paraba a los pocos segundos.

No las lances mientras se compila: leen la misma carpeta que se está rehaciendo.
Lánzalas de una en una: cada una abre varios navegadores y, todas juntas, se cuelgan o fallan sin motivo.

Las que miran días concretos fijan el suyo con `simulado({ fecha })`, para no depender de cuándo se
pasen. Haz lo mismo en una nueva.

## Qué hay en cada sitio

| Sitio                                 | Qué hace                                                               |
| ------------------------------------- | ---------------------------------------------------------------------- |
| `lanzar.mjs`                          | Lanza las de `real/` y dice cuáles han ido mal                         |
| `preparar.mjs`                        | Compila las ventanas de ayuda, con el compilador que trae Windows      |
| `real/comun.mjs`                      | Abre la aplicación, le habla por el puerto de depuración y lee su base |
| `real/*.mjs`                          | Una prueba por tema; la primera línea dice cuál                        |
| `ventanas/*.cs`                       | Programas pequeños que escriben, tapan el widget o mueven el ratón     |
| `vista/nav.mjs`, `vista/simulado.mjs` | El navegador sin ventana y el núcleo de mentira                        |
| `salida/`                             | Capturas, copias de la base y ejecutables. **No se sube a GitHub**     |

Los datos de las pruebas son inventados. El repositorio es público: no pongas aquí textos, nombres ni
capturas de verdad.
