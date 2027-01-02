//! Todo lo que se guarda: abre la base de datos, la consulta y hace copias.
//!
//! No depende de Tauri ni de Windows. Se guardan cifras y horas, nunca textos escritos.
//!
//! Los momentos se reciben en segundos desde 1970. SQLite los pasa a UTC para guardarlos
//! y a la hora local para saber de qué día son.

pub mod ajustes;
pub mod aplicaciones;
mod base;
pub mod calendarios;
pub mod campos;
pub mod copias;
pub mod datos_widget;
mod error;
pub mod etiquetas;
pub mod graficas;
pub mod historial;
pub mod logros;
pub mod objetivos;
pub mod panel;
pub mod papelera;
pub mod pizarra;
pub mod plantillas;
pub mod procedencia;
pub mod proyectos;
pub mod registros;
pub mod series;
pub mod series_de_grafica;
pub mod sesiones;
pub mod tarjetas;
pub mod totales;
pub mod traslados;
pub mod widgets;

pub use base::Base;
pub use error::{ErrorDatos, Resultado};
