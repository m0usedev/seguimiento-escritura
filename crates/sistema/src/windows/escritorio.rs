//! Mantiene una ventana pegada al escritorio, también al pulsar Win + D, y la trae delante
//! cuando hace falta.
//!
//! Win + D no minimiza las ventanas: sube el escritorio por encima de todas. Windows
//! coloca siempre una ventana por encima de su dueña, así que, si la dueña del widget
//! es la ventana del escritorio, el widget sube con ella. No hace falta escuchar nada.

use nucleo::Rectangulo;
use windows::core::w;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, GetForegroundWindow, SetWindowLongPtrW, SetWindowPos, GWLP_HWNDPARENT,
    HWND_BOTTOM, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
};

/// Hace que el escritorio sea el dueño de la ventana indicada.
///
/// `ventana` es el identificador que Windows da a cada ventana. Se recibe como número
/// para que quien llama no necesite la biblioteca de Windows.
pub fn anclar_al_escritorio(ventana: isize) -> Result<(), String> {
    // «Progman» es el nombre interno de la ventana del escritorio.
    // SAFETY: solo se pasan dos textos fijos; Windows no guarda ninguna referencia.
    let escritorio = unsafe { FindWindowW(w!("Progman"), None) }
        .map_err(|error| format!("no se encuentra el escritorio: {error}"))?;

    // SAFETY: si alguno de los dos identificadores ya no existe, Windows devuelve un
    // error; no se accede a memoria propia. Pese a su nombre, GWLP_HWNDPARENT cambia
    // la ventana dueña, no la ventana madre.
    unsafe {
        SetWindowLongPtrW(
            HWND(ventana as *mut _),
            GWLP_HWNDPARENT,
            escritorio.0 as isize,
        );
    }
    Ok(())
}

/// Coloca la ventana detrás de todas las demás, justo por encima del escritorio.
///
/// Se llama después de mostrarla, porque Windows pone delante las ventanas nuevas.
///
/// También deja de estar siempre por encima, si lo estaba.
pub fn enviar_al_fondo(ventana: isize) -> Result<(), String> {
    cambiar_orden(ventana, HWND_BOTTOM)
}

/// Coloca la ventana por encima de todas, sin quitarle el foco a la que lo tenga.
///
/// El escritorio, que es su dueño, se queda donde estaba.
pub fn traer_delante(ventana: isize) -> Result<(), String> {
    cambiar_orden(ventana, HWND_TOPMOST)
}

/// Pone la ventana por encima de todas y en ese sitio, de una sola vez para que no dé tirones.
/// No le quita el foco a la que lo tenga.
pub fn poner_delante_en(ventana: isize, zona: Rectangulo) -> Result<(), String> {
    // SAFETY: solo mueve una ventana. Si ya no existe, Windows devuelve un error.
    unsafe {
        SetWindowPos(
            HWND(ventana as *mut _),
            Some(HWND_TOPMOST),
            zona.x,
            zona.y,
            zona.ancho,
            zona.alto,
            SWP_NOACTIVATE | SWP_NOOWNERZORDER,
        )
    }
    .map_err(|error| format!("no se pudo colocar la ventana: {error}"))
}

/// Si la ventana es la que se está usando.
pub fn esta_en_uso(ventana: isize) -> bool {
    // SAFETY: función sin parámetros que solo consulta.
    unsafe { GetForegroundWindow() }.0 as isize == ventana
}

/// Cambia la posición de la ventana respecto a las demás.
fn cambiar_orden(ventana: isize, orden: HWND) -> Result<(), String> {
    // SAFETY: solo cambia el orden de una ventana. Las opciones indican que no se mueva,
    // no cambie de tamaño, no reciba el foco y no arrastre al escritorio con ella.
    unsafe {
        SetWindowPos(
            HWND(ventana as *mut _),
            Some(orden),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
        )
    }
    .map_err(|error| format!("no se pudo cambiar el orden de la ventana: {error}"))
}
