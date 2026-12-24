//! Punto de entrada de la aplicación.

// En la versión instalada no se abre una consola junto al programa.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod widget;

use tauri::DeviceEventFilter;

fn main() {
    tauri::Builder::default()
        // Tauri registra el teclado y el ratón al arrancar. «Always» significa «descarta
        // siempre esos avisos»: los desconecta. El teclado solo se escucha en sesión.
        .device_event_filter(DeviceEventFilter::Always)
        .setup(|aplicacion| {
            widget::crear(aplicacion.handle())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar la aplicación");
}
