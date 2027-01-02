//! Lo que la interfaz puede pedir al núcleo, un archivo por apartado.
//!
//! Las órdenes llevan `async` para que no se ejecuten en el hilo que pinta las ventanas.
//! Solo traducen: las reglas están en `nucleo` y `datos`.

pub mod aplicaciones;
pub mod arranque;
pub mod campos;
pub mod copias;
pub mod etiquetas;
pub mod graficas;
pub mod logros;
pub mod objetivos;
pub mod panel;
pub mod papelera;
pub mod plantillas;
pub mod preferencias;
pub mod proyectos;
pub mod sesion;
pub mod widget;
