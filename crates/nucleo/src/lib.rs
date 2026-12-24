//! Las reglas de la aplicación: qué es una palabra y cuándo se cuenta.
//!
//! Aquí no hay nada de Tauri ni de Windows, así que todo se puede probar sin abrir
//! ninguna ventana.

mod conteo;
mod sesion;
mod tecla;

pub use conteo::Contador;
pub use sesion::Sesion;
pub use tecla::ClaseTecla;
