//! Cuenta las palabras del portapapeles en el momento de pegar.
//!
//! PRIVACIDAD: el texto solo existe dentro de `medir`. Al salir se borra y queda cuántas
//! palabras tenía y su longitud.

use std::slice;
use std::thread;
use std::time::Duration;

use nucleo::TextoPegado;
use windows::Win32::Foundation::{HGLOBAL, HWND};
use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};

/// Número con el que Windows identifica el texto normal.
const TEXTO: u32 = 13;

/// Mide el texto del portapapeles. `None` si no hay texto, por ejemplo si es una imagen.
pub fn medir(ventana: HWND) -> Option<TextoPegado> {
    if !abrir(ventana) {
        return None;
    }
    let medido = leer();
    // SAFETY: lo acaba de abrir este mismo hilo.
    unsafe {
        let _ = CloseClipboard();
    }
    medido
}

/// Abre el portapapeles. Solo puede tenerlo abierto un programa, y justo ahora lo está
/// usando aquel en el que se pega, así que se intenta varias veces.
fn abrir(ventana: HWND) -> bool {
    for _ in 0..10 {
        // SAFETY: la ventana es de este hilo.
        if unsafe { OpenClipboard(Some(ventana)) }.is_ok() {
            return true;
        }
        thread::sleep(Duration::from_millis(5));
    }
    false
}

/// Lee el texto del portapapeles, ya abierto, y devuelve solo su medida.
fn leer() -> Option<TextoPegado> {
    // SAFETY: la memoria es de Windows y no cambia mientras el portapapeles está abierto.
    // `GlobalSize` da su tamaño real, así que no se lee más allá, y se libera al acabar.
    unsafe {
        let memoria = HGLOBAL(GetClipboardData(TEXTO).ok()?.0);
        let inicio = GlobalLock(memoria) as *const u16;
        if inicio.is_null() {
            return None;
        }
        let unidades = slice::from_raw_parts(inicio, GlobalSize(memoria) / 2);
        // El texto termina en el primer cero.
        let fin = unidades
            .iter()
            .position(|unidad| *unidad == 0)
            .unwrap_or(unidades.len());
        let medido = TextoPegado::medir(&String::from_utf16_lossy(&unidades[..fin]));
        let _ = GlobalUnlock(memoria);
        Some(medido)
    }
}
