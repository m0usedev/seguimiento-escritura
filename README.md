# Seguimiento de escritura

Aplicación de escritorio para Windows 11 que mide cuánto escribes y cuánto tiempo le
dedicas. Funciona sin internet y guarda los datos solo en tu ordenador.

**Estado:** fase 0, prueba técnica. Un widget pegado al escritorio cuenta las palabras
que se teclean en Obsidian. Todavía no guarda nada.

## Privacidad

El teclado solo está conectado con una sesión activa y con Obsidian delante. De cada
tecla se conserva únicamente su clase (letra, signo, separador o borrado), nunca cuál era.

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

## Documentación

- [Requisitos](docs/requisitos.md)
- [Fase 0: cómo está hecha](docs/fase-0.md)
- [Cambios de cada versión](CHANGELOG.md)
