//! Un aviso de Windows, para los errores que impiden abrir la aplicación.

use windows::core::HSTRING;
use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};

/// Muestra un error y espera a que se pulse Aceptar.
pub fn mostrar_error(titulo: &str, texto: &str) {
    // SAFETY: los dos textos siguen vivos hasta que se cierra el aviso.
    unsafe {
        MessageBoxW(
            None,
            &HSTRING::from(texto),
            &HSTRING::from(titulo),
            MB_OK | MB_ICONERROR,
        );
    }
}
