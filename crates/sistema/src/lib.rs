//! Todo lo que depende del sistema operativo.
//!
//! El resto del programa solo ve lo que se publica aquí. Para llevar la aplicación a
//! otro sistema se escribe otra carpeta como `windows` con las mismas funciones.

use nucleo::ClaseTecla;

#[cfg(windows)]
mod windows;

#[cfg(windows)]
pub use self::windows::{
    escritorio::{anclar_al_escritorio, enviar_al_fondo},
    escucha::Escucha,
    explorador::al_reiniciarse_el_explorador,
    teclado::teclado_conectado,
};

/// Lo que la escucha cuenta al resto del programa.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Aviso {
    /// Ha cambiado el programa que está delante: `true` si es uno de los elegidos.
    Foco(bool),
    /// Se ha pulsado una tecla en un programa elegido. Solo llega su clase.
    Tecla(ClaseTecla),
}
