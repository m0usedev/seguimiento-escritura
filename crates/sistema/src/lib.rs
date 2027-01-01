//! Todo lo que depende del sistema operativo.
//!
//! El resto del programa solo ve lo que se publica aquí. Para llevar la aplicación a
//! otro sistema se escribe otra carpeta como `windows` con las mismas funciones.

use nucleo::{ClaseTecla, Lugar, Rectangulo, TextoPegado};

#[cfg(windows)]
mod windows;

#[cfg(windows)]
pub use self::windows::{
    arranque::{arranca_con_windows, cambiar_arranque},
    barra_de_titulo::oscurecer_barra_de_titulo,
    cambios::al_cambiar_el_escritorio,
    escritorio::{
        anclar_al_escritorio, enviar_al_fondo, esta_en_uso, poner_delante_en, traer_delante,
    },
    escucha::Escucha,
    mensaje::mostrar_error,
    monitores::{monitor_en_uso, monitores},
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

/// Algo que obliga a volver a colocar el widget, o a recordar dónde se ha dejado.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Cambio {
    /// El Explorador de Windows se ha reiniciado.
    Explorador,
    /// Hay otros monitores, o ha cambiado su tamaño o la barra de tareas.
    Monitores,
    /// El usuario ha terminado de mover esta ventana.
    VentanaMovida(isize),
}

/// Un monitor conectado. Todo en píxeles.
#[derive(Debug, Clone, PartialEq)]
pub struct Monitor {
    /// Un nombre que no cambia al reiniciar el equipo.
    pub id: String,
    pub principal: bool,
    /// Todo lo que ocupa, respecto a los demás.
    pub area: Rectangulo,
    /// Lo que deja libre la barra de tareas.
    pub libre: Rectangulo,
    /// Donde 1 es el tamaño normal de Windows.
    pub escala: f64,
}

/// Un programa abierto, para elegirlo en la configuración.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Programa {
    /// Nombre para el usuario, como «Microsoft Word».
    pub nombre: String,
    /// Archivo del programa, como «WINWORD.EXE».
    pub ejecutable: String,
}
