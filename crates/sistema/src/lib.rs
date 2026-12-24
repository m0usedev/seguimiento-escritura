//! Todo lo que depende del sistema operativo.
//!
//! El resto del programa solo ve las funciones que se publican aquí. Para llevar la
//! aplicación a otro sistema se escribe otra carpeta como `windows` con las mismas
//! funciones.

#[cfg(windows)]
mod windows;

#[cfg(windows)]
pub use self::windows::escritorio::{anclar_al_escritorio, enviar_al_fondo};
