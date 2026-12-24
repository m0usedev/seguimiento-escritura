//! La ventana del widget: pequeña, sin marco y pegada al escritorio.

use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::textos;

/// Nombre interno de la ventana. Los permisos de `capabilities/widget.json` lo usan.
const NOMBRE: &str = "widget";

/// Si el usuario quiere ver el widget. Hace falta para saber si hay que recuperarlo
/// cuando Windows lo destruye al reiniciarse el Explorador.
static SE_QUIERE_VER: AtomicBool = AtomicBool::new(true);

/// Crea el widget oculto, lo ancla al escritorio y después lo muestra.
pub fn crear(aplicacion: &AppHandle) -> Result<(), String> {
    let ventana = WebviewWindowBuilder::new(aplicacion, NOMBRE, WebviewUrl::default())
        .title(textos::APLICACION)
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
    colocar(&ventana)
}

/// Ancla la ventana al escritorio, la muestra y la deja detrás de las demás.
fn colocar(ventana: &WebviewWindow) -> Result<(), String> {
    // «as isize» convierte el identificador de la ventana en un número corriente.
    let identificador = ventana.hwnd().map_err(|error| error.to_string())?.0 as isize;
    sistema::anclar_al_escritorio(identificador)?;
    ventana.show().map_err(|error| error.to_string())?;
    sistema::enviar_al_fondo(identificador)
}

/// Destruye el widget si está abierto, para liberar su memoria, o lo crea si no.
pub fn mostrar_u_ocultar(aplicacion: &AppHandle) {
    if let Some(ventana) = aplicacion.get_webview_window(NOMBRE) {
        SE_QUIERE_VER.store(false, Ordering::Relaxed);
        let _ = ventana.destroy();
    } else {
        SE_QUIERE_VER.store(true, Ordering::Relaxed);
        // En otro hilo: crear una ventana desde el menú de la bandeja bloquearía Tauri.
        let aplicacion = aplicacion.clone();
        thread::spawn(move || {
            if let Err(error) = crear(&aplicacion) {
                eprintln!("no se pudo mostrar el widget: {error}");
            }
        });
    }
}

/// Devuelve el widget a su sitio cuando el Explorador se ha reiniciado.
pub fn recuperar(aplicacion: &AppHandle) {
    if !SE_QUIERE_VER.load(Ordering::Relaxed) {
        return;
    }
    let resultado = match aplicacion.get_webview_window(NOMBRE) {
        Some(ventana) => colocar(&ventana),
        None => crear(aplicacion),
    };
    if let Err(error) = resultado {
        eprintln!("no se pudo recuperar el widget: {error}");
    }
}
