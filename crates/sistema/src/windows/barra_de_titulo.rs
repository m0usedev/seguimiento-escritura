//! El color de la barra de título, que dibuja Windows y no la interfaz.

use windows::core::BOOL;
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE};

/// Pone la barra de título de una ventana oscura o clara.
///
/// Tauri sabe hacerlo, pero cambia a la vez el tema que ven las páginas de todas las
/// ventanas, y aquí cada una tiene el suyo.
pub fn oscurecer_barra_de_titulo(ventana: isize, oscura: bool) -> Result<(), String> {
    let valor = BOOL::from(oscura);
    // SAFETY: Windows lee de `valor` los bytes indicados antes de volver. Si la ventana ya
    // no existe, devuelve un error.
    unsafe {
        DwmSetWindowAttribute(
            HWND(ventana as *mut _),
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &raw const valor as *const _,
            size_of::<BOOL>() as u32,
        )
    }
    .map_err(|error| format!("no se pudo cambiar el color de la barra de título: {error}"))
}
