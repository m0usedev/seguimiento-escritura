# Seguimiento de escritura

Aplicación de escritorio para Windows que mide palabras y tiempo de escritura.
Local, sin internet y para un solo usuario. Tauri 2 estable, núcleo en Rust,
interfaz en Angular y datos en SQLite.

**`docs/requisitos.md` es la fuente de verdad.** Léelo antes de planificar. Si algo
es ambiguo o se contradice, pregunta. Si una decisión cambia, actualiza ese documento
en el mismo cambio.

**`DESIGN.md` manda sobre cómo se ve, se mueve y suena.** Léelo antes de tocar la interfaz.

## Al empezar una sesión

Hazlo siempre, sin que te lo pida, antes de responder a un encargo o a un simple «sigue»:

1. Lee «Por dónde vamos», en `docs/requisitos.md`. Dice en qué paso estamos, qué falta y qué
   documentos hacen falta para ese paso. Lee también esos.
2. Mira la rama, los últimos commits y si hay algo sin guardar. Si no cuadra con lo apuntado,
   manda lo que haya en el repositorio: corrige el documento y dímelo.
3. Dime en pocas líneas dónde estamos y qué toca. Si el siguiente paso es tuyo y ya está aprobado,
   sigue. Si espera algo de mí, pídemelo.

## Forma de trabajar

- Una sola fase cada vez. No empieces la siguiente sin mi visto bueno.
- Propón primero un plan y espera a que lo apruebe.
- Una fase está terminada cuando se cumple su condición de la tabla de fases. Dime qué
  has comprobado tú y qué tengo que probar yo en Windows.
- Quiero poder entender todo el código. Trabajo con Angular, Python y SQL; el Rust
  escríbelo sencillo y con comentarios, aunque quede más largo.
- Al cerrar cada fase, escribe `docs/fase-N.md`: qué hace cada archivo nuevo, por qué,
  qué conceptos de Rust aparecen y cómo se sigue un dato de la tecla a la pantalla.
- Pide permiso antes de añadir una dependencia que no esté en el documento.
- Las pruebas en la aplicación real me quitan el teclado y el ratón, así que avísame antes:
  - En cada entrega de una fase (`v0.5.0`, `v0.5.1`...), solo las de lo nuevo.
  - Las de algo que ya estaba, solo si el cambio toca código que usa o puede afectarle. Al pedirme
    permiso, di por qué hace falta cada una. De una prueba con varias partes, solo la que toque.
  - Todas, una vez: al acabar la fase completa, antes de publicar la versión que la cierra.
  - Las que no abren ventanas (Rust, Angular y estilo) se pasan siempre.
- **El proyecto se tiene que poder retomar sin la conversación.** Una sesión o un agente nuevos
  trabajan solo con lo que hay en el repositorio, así que mantenlo al día sin que te lo pida:
  - «Por dónde vamos», en `docs/requisitos.md`: qué está hecho, qué falta y en qué orden, qué ha
    fallado o está a medias y qué espera una respuesta mía. Actualízalo cada vez que cambie el
    paso, no solo al final, y antes de parar o de esperar a que yo pruebe algo.
  - Lo que yo decida o corrija, en el documento que toque y en el mismo cambio. También lo que
    se descarta, con el porqué.
  - Lo que descubras y haga falta para trabajar (un paso previo, un fallo conocido), donde se
    vaya a buscar: este archivo, `pruebas-app/README.md` o el documento de esa parte.
  - El trabajo, en commits. Si algo queda a medias, dilo en «Por dónde vamos».
- Al acabar un sprint se renueva el contexto, para gastar menos tokens. Tú no puedes lanzar esas
  órdenes: déjalo todo en commits y en «Por dónde vamos», y avísame. Al cerrar una entrega,
  `/clear`; a mitad de una, `/compact`. No me des un texto para retomar: si hiciera falta, es que
  falta algo en los documentos.

## Git, GitHub y versiones: los gestionas tú

No me preguntes por cada rama, commit o subida: hazlo y resume lo hecho en una línea.
Solo necesitas mi visto bueno una vez por fase, después de que la pruebe en Windows.

Repositorio: https://github.com/m0usedev/seguimiento-escritura. Es **público**: ni datos
personales, ni claves, ni textos míos, tampoco en capturas o datos de prueba.

**Ramas**
- `main` siempre funciona. No trabajes nunca directamente en ella, salvo el primer
  commit del repositorio.
- Una rama por fase (`fase-1-conteo`) y una por arreglo suelto (`arreglo-pausa-al-salir`).
- Sube la rama a GitHub al menos al acabar cada bloque de trabajo.

**Commits**
- Pequeños, uno por cambio con sentido, y con las pruebas pasadas.
- Mensaje en español: `tipo: qué cambia`. Tipos: `nuevo`, `arreglo`, `mejora`, `pruebas`,
  `docs`, `config`. Si el porqué no es evidente, explícalo en el cuerpo.
- Antes de cada commit revisa qué archivos entran. Nada de claves, bases de datos ni
  archivos compilados.

**Cerrar una fase**
1. Abre una pull request con qué cambia, qué has comprobado y qué tengo que probar yo.
2. Genera el instalador desde esa rama y dime dónde está.
3. Espera a que lo pruebe. Si algo falla, arréglalo en la misma rama.
4. Con mi visto bueno: integra en `main`, sube el número de versión en todos los archivos
   donde aparezca, actualiza `CHANGELOG.md`, crea la etiqueta y borra la rama ya integrada.
   La versión va en `package.json`, `interfaz/package.json`, `src-tauri/tauri.conf.json` y
   `Cargo.toml`, y en los archivos de bloqueo (`package-lock.json`, `Cargo.lock`) que la repitan.
5. Comprueba que GitHub Actions termina bien y publica la versión con sus `.exe`. Si
   falla, arréglalo antes de seguir.

**Versiones**
- Fase 0: `v0.1.0`. Fases 1 a 5: `v0.2.0` a `v0.6.0`. Fase 6: `v1.0.0`.
- Un arreglo o un cambio de diseño entre fases sube el último número: `v0.2.1`. También espera a que lo pruebe.
- No muevas ni reutilices una etiqueta ya publicada: saca una versión nueva.

**Pregúntame antes de**
- Cambiar la visibilidad, los accesos o la configuración del repositorio, o añadir licencia.
- Reescribir el historial ya subido, forzar una subida o borrar trabajo sin integrar.
- Borrar una versión publicada.

**Lo que hago yo.** Avísame con los pasos exactos cuando haga falta: iniciar sesión con
`gh auth login`, instalar programas que pidan permisos de administrador, probar en
Windows y dar el visto bueno. No me pidas nunca contraseñas ni claves.

## Reglas que no se pueden romper

- **Privacidad:** las teclas se clasifican al llegar y se descartan. Nunca se guardan ni
  se escriben en registros, tampoco en modo de depuración.
- **Escucha:** el teclado solo está conectado con una sesión activa y una aplicación de
  escritura delante. El foco, además, en las pausas, para reanudar y para repartir el tiempo.
- **Sin archivos del usuario:** la aplicación no pide ni abre los documentos en los que
  se escribe.
- **Consumo:** cumple los límites de la tabla de consumo. Nada de bucles que pregunten
  cada poco; usa los avisos del sistema.
- **Portabilidad:** el código propio de Windows va solo en `crates/sistema`.
  `crates/nucleo` no depende de Tauri ni de Windows.
- **Datos:** la base de datos y las copias van en la carpeta de datos del usuario, nunca
  en el repositorio.

## Código

- Nombres de dominio en español, como en el documento: `sesion`, `pausa`, `objetivo`.
- Las reglas de conteo, sesiones, plazos y medianoche llevan pruebas con los ejemplos
  numéricos del documento.
- Los cambios de esquema se hacen con migraciones numeradas.
- Textos de la interfaz en español y separados del código.

## Comandos

Desde la carpeta del proyecto:

| Orden | Qué hace |
| --- | --- |
| `npm run preparar` | Instala las dependencias de la raíz y de `interfaz/` |
| `npm run desarrollo` | Abre la aplicación y recarga la interfaz al guardar |
| `npm run pruebas` | Pruebas de Rust y Angular, incluida la de privacidad |
| `npm run pruebas-app -- <nombre>` | Pruebas en la aplicación real; quitan el teclado y el ratón. Están en `pruebas-app/README.md` |
| `npm run estilo` | `rustfmt`, `clippy`, ESLint y Prettier |
| `npm run instalador` | Genera el `.exe` en `target/release/bundle/nsis/` |

La prueba de privacidad necesita un escritorio con alguna ventana delante; en GitHub
Actions se omite. El consumo se mide con `docs/medir-consumo.ps1`.
