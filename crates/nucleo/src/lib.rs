//! Las reglas de la aplicación: qué es una palabra, cuándo se cuenta y cuándo corre el
//! tiempo.
//!
//! Aquí no hay nada de Tauri ni de Windows, así que todo se puede probar sin abrir
//! ninguna ventana. Las horas llegan siempre desde fuera, en segundos desde 1970: así las
//! pruebas pueden simular una sesión de una hora en un instante.

mod cifras;
mod colocar;
mod conteo;
mod cronometro;
mod lugar;
mod metas;
mod recompensas;
mod reparto;
mod sesion;
mod tecla;
mod texto;
mod web;

pub use cifras::Cifras;
pub use colocar::{Lado, Rectangulo};
pub use conteo::Contador;
pub use cronometro::{Cronometro, OrigenPausa, Pausa};
pub use lugar::{Foco, Lugar, Papel, Reglas};
pub use metas::{Meta, Metas};
pub use recompensas::{Recompensa, Recompensas};
pub use reparto::{
    bloques, partes, Bloque, Parte, PausaPasada, Tramo, BLOQUEO, ESTA_APLICACION, SUSPENSION,
};
pub use sesion::{AlSalir, Anterior, Condiciones, Hecho, Lote, Sesion};
pub use tecla::ClaseTecla;
pub use texto::TextoPegado;
pub use web::{dominio, es_ventana_normal};
