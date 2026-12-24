//! Las reglas de la aplicación: qué es una palabra y cuándo se cuenta.
//!
//! Aquí no hay nada de Tauri ni de Windows, así que todo se puede probar sin abrir
//! ninguna ventana.

mod cifras;
mod conteo;
mod sesion;
mod tecla;
mod texto;

pub use cifras::Cifras;
pub use conteo::Contador;
pub use sesion::{Foco, Lote, Reglas, Sesion};
pub use tecla::ClaseTecla;
pub use texto::TextoPegado;
