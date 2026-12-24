//! La ventana principal: sesión, historial, plantillas, proyectos, aplicaciones y copias.

use std::thread;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::textos;

/// Nombre interno de la ventana. Los permisos de `capabilities/principal.json` lo usan.
const NOMBRE: &str = "principal";

/// Abre la ventana o, si ya está abierta, la trae delante.
///
/// Al cerrarla se destruye, y con ella la memoria que usaba.
pub fn abrir(aplicacion: &AppHandle) {
    if let Some(ventana) = aplicacion.get_webview_window(NOMBRE) {
        let _ = ventana.unminimize();
        let _ = ventana.set_focus();
        return;
    }
    // En otro hilo: crear una ventana desde el menú de la bandeja bloquearía Tauri.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        // La interfaz mira lo que hay tras «#» para saber qué ventana es.
        let pagina = WebviewUrl::App("index.html#principal".into());
        let resultado = WebviewWindowBuilder::new(&aplicacion, NOMBRE, pagina)
            .title(textos::APLICACION)
            .inner_size(820.0, 620.0)
            .min_inner_size(600.0, 440.0)
            .center()
            .build();
        if let Err(error) = resultado {
            eprintln!("no se pudo abrir la ventana principal: {error}");
        }
    });
}
