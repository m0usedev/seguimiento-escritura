# Seguimiento de escritura

Aplicación de escritorio para Windows 11 que mide cuánto escribes y cuánto tiempo le
dedicas. Funciona sin internet y guarda los datos solo en tu ordenador.

**Estado:** fase 1, conteo y datos. Un widget pegado al escritorio enseña el avance de la
sesión, y una ventana permite gestionar proyectos, aplicaciones y copias de seguridad.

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
- [Cambios de cada versión](CHANGELOG.md)
