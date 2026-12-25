//! La ventana principal: la sesión, el historial, los proyectos y los ajustes.

use std::thread;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::estado::Estado;
use crate::sesion_en_marcha::Encargo;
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
        // La interfaz mira lo que hay tras «#» para saber qué ventana es. Ya compilada, esta
        // ventana va en su propia carpeta, para que el widget no cargue nada suyo.
        let direccion = if tauri::is_dev() {
            "index.html#principal"
        } else {
            "principal/index.html#principal"
        };
        let pagina = WebviewUrl::App(direccion.into());
        let resultado = WebviewWindowBuilder::new(&aplicacion, NOMBRE, pagina)
            .title(textos::APLICACION)
            .inner_size(960.0, 680.0)
            .min_inner_size(600.0, 440.0)
            .center()
            .build();
        match resultado {
            Ok(ventana) => ventana.on_window_event(move |suceso| {
                if let WindowEvent::Destroyed = suceso {
                    cerrar_resumen(&aplicacion);
                }
            }),
            Err(error) => eprintln!("no se pudo abrir la ventana principal: {error}"),
        }
    });
}

/// Al cerrar la ventana se cierra también el resumen. Su sesión ya estaba guardada.
///
/// Lo hace en otro hilo porque el de la sesión puede necesitar este para terminar.
fn cerrar_resumen(aplicacion: &AppHandle) {
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        let cerrado = aplicacion
            .state::<Estado>()
            .encargar(Encargo::CerrarResumen(None));
        if let Err(error) = cerrado {
            eprintln!("no se pudo cerrar el resumen: {error}");
        }
    });
}
