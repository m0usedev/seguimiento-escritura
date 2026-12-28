//! Todo lo que depende del sistema operativo.
//!
//! El resto del programa solo ve lo que se publica aquí. Para llevar la aplicación a
//! otro sistema se escribe otra carpeta como `windows` con las mismas funciones.

use nucleo::{ClaseTecla, Lugar, TextoPegado};

#[cfg(windows)]
mod windows;

#[cfg(windows)]
pub use self::windows::{
    arranque::{arranca_con_windows, cambiar_arranque},
    barra_de_titulo::oscurecer_barra_de_titulo,
    escritorio::{anclar_al_escritorio, enviar_al_fondo, esta_en_uso, traer_delante},
    escucha::Escucha,
    explorador::al_reiniciarse_el_explorador,
    mensaje::mostrar_error,
    programas::programas_abiertos,
    sonido::{callar, sonidos, tocar},
    teclado::teclado_conectado,
};

/// Lo que la escucha cuenta al resto del programa.
#[derive(Debug)]
pub enum Aviso {
    /// Ha cambiado el programa que está delante, o se ha bloqueado el equipo.
    Lugar(Lugar),
    /// El ordenador se va a suspender.
    Suspension,
    /// Se ha pulsado una tecla donde se cuenta. Solo llega su clase.
    Tecla(ClaseTecla),
    /// Se ha pegado un texto donde se cuenta. Solo llega la forma de sus palabras.
    Pegado(TextoPegado),
}

/// Un programa abierto, para elegirlo en la configuración.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Programa {
    /// Nombre para el usuario, como «Microsoft Word».
    pub nombre: String,
    /// Archivo del programa, como «WINWORD.EXE».
    pub ejecutable: String,
}
