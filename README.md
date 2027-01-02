# Seguimiento de escritura

Aplicación de escritorio para Windows 11 que mide cuánto escribes y cuánto tiempo le
dedicas. Funciona sin internet y guarda los datos solo en tu ordenador.

**Estado:** fase 3 terminada: objetivos, widget y logros. Cada sesión mide tiempo y palabras, se
pausa sola al salir de la aplicación de escritura y puede tener metas con alarma. Un widget
pegado al escritorio la maneja y enseña los objetivos, y una ventana reúne objetivos, sesiones,
plantillas, proyectos, papelera y ajustes. Los objetivos dicen cuánto te toca cada día y si
llegas a tiempo.

## Privacidad

El teclado solo está conectado con una sesión activa y con una de las aplicaciones elegidas
delante; si no se elige ninguna, con cualquier programa. De cada tecla se conserva
únicamente su clase (letra, signo, separador, borrado o movimiento), nunca cuál era. Al
pegar se cuentan las palabras del portapapeles y su texto se olvida.

## Arrancar el proyecto

Hacen falta Node.js 26, Rust estable y las herramientas de C++ de Microsoft con la opción
«Desarrollo para el escritorio con C++».

```text
npm run preparar      instala las dependencias
npm run desarrollo    abre la aplicación
npm run pruebas       pasa las pruebas
npm run estilo        revisa el estilo
npm run instalador    genera el .exe en target/release/bundle/nsis/
```

`npm run desarrollo` guarda sus datos en otra carpeta, para no tocar los de la aplicación
instalada.

## Documentación

- [Requisitos](docs/requisitos.md)
- [Fase 0: cómo está hecha](docs/fase-0.md)
- [Fase 1: conteo y datos](docs/fase-1.md)
- [Fase 2: sesiones](docs/fase-2.md)
- [Fase 3: objetivos, widget y logros](docs/fase-3.md)
- [Diseño, recompensas y sonido](docs/diseno.md)
- [Papelera, metas y aspecto](docs/papelera-metas-y-aspecto.md)
- [Campos propios y ofuscación](docs/campos-y-ofuscacion.md)
- [Plantillas por proyecto](docs/plantillas-por-proyecto.md)
- [Posición del widget, webs y arranque](docs/posicion-webs-y-arranque.md)
- [Objetivos](docs/objetivos.md)
- [Panel](docs/panel.md)
- [Cambios de cada versión](CHANGELOG.md)
