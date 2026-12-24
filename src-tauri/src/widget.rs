//! La ventana del widget: pequeña, sin marco y pegada al escritorio.

use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

/// Nombre interno de la ventana. Los permisos de `capabilities/widget.json` lo usan.
pub const NOMBRE: &str = "widget";

/// Crea el widget oculto, lo ancla al escritorio y después lo muestra.
pub fn crear(aplicacion: &AppHandle) -> Result<(), String> {
    let ventana = WebviewWindowBuilder::new(aplicacion, NOMBRE, WebviewUrl::default())
        .title("Seguimiento de escritura")
        .inner_size(260.0, 120.0)
        .position(40.0, 40.0)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .skip_taskbar(true)
        // Sin foco: al pulsar en el widget no se sale del programa en el que se escribe.
        .focusable(false)
        .visible(false)
        .build()
        .map_err(|error| error.to_string())?;

    // «as isize» convierte el identificador de la ventana en un número corriente.
    let identificador = ventana.hwnd().map_err(|error| error.to_string())?.0 as isize;
    sistema::anclar_al_escritorio(identificador)?;
    ventana.show().map_err(|error| error.to_string())?;
    sistema::enviar_al_fondo(identificador)
}
