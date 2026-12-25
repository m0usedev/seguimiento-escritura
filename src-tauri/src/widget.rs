//! La ventana del widget: pequeña, sin marco y pegada al escritorio.
//!
//! Al usarla pasa delante de las demás y vuelve al escritorio cuando se pulsa otra ventana.
//! Con la chincheta puesta se queda siempre delante.

use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

use crate::estado::Estado;
use crate::textos;

/// Nombre interno de la ventana. Los permisos de `capabilities/widget.json` lo usan.
const NOMBRE: &str = "widget";

/// Si el usuario quiere ver el widget. Hace falta para saber si hay que recuperarlo
/// cuando Windows lo destruye al reiniciarse el Explorador.
static SE_QUIERE_VER: AtomicBool = AtomicBool::new(true);

/// El ajuste en el que se guarda la chincheta.
const AJUSTE_FIJADO: &str = "widget_fijado";

/// Si la chincheta está puesta.
static FIJADO: AtomicBool = AtomicBool::new(false);

/// Crea el widget oculto, lo ancla al escritorio y después lo muestra.
pub fn crear(aplicacion: &AppHandle) -> Result<(), String> {
    let guardado = aplicacion
        .state::<Estado>()
        .con_base(|base| base.ajuste(AJUSTE_FIJADO))?;
    FIJADO.store(guardado.as_deref() == Some("1"), Ordering::Relaxed);

    let ventana = WebviewWindowBuilder::new(aplicacion, NOMBRE, WebviewUrl::default())
        .title(textos::APLICACION)
        .inner_size(280.0, 216.0)
        .position(40.0, 40.0)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .skip_taskbar(true)
        // Sin foco hasta que esté en su sitio: al aparecer no debe quitárselo a nadie.
        .focusable(false)
        .visible(false)
        .build()
        .map_err(|error| error.to_string())?;
    colocar(&ventana)?;

    let copia = ventana.clone();
    ventana.on_window_event(move |suceso| {
        if let WindowEvent::Focused(_) = suceso {
            if let Err(error) = ordenar(&copia) {
                eprintln!("{error}");
            }
        }
    });
    Ok(())
}

/// Ancla la ventana al escritorio, la muestra y la deja a la altura que le toca.
fn colocar(ventana: &WebviewWindow) -> Result<(), String> {
    sistema::anclar_al_escritorio(identificador(ventana)?)?;
    ventana.show().map_err(|error| error.to_string())?;
    ordenar(ventana)?;
    // Desde ahora, pulsar en el widget le da el foco, como a cualquier ventana.
    ventana
        .set_focusable(true)
        .map_err(|error| error.to_string())
}

/// Pone la ventana delante si se está usando o tiene la chincheta; si no, detrás.
fn ordenar(ventana: &WebviewWindow) -> Result<(), String> {
    let identificador = identificador(ventana)?;
    if fijado() || sistema::esta_en_uso(identificador) {
        sistema::traer_delante(identificador)
    } else {
        sistema::enviar_al_fondo(identificador)
    }
}

/// El número con el que Windows conoce la ventana.
fn identificador(ventana: &WebviewWindow) -> Result<isize, String> {
    let ventana = ventana.hwnd().map_err(|error| error.to_string())?;
    // «as isize» lo convierte en un número corriente.
    Ok(ventana.0 as isize)
}

/// Si la chincheta está puesta.
pub fn fijado() -> bool {
    FIJADO.load(Ordering::Relaxed)
}

/// Pone o quita la chincheta y lo recuerda para la próxima vez.
pub fn fijar(aplicacion: &AppHandle, fijado: bool) -> Result<(), String> {
    let valor = if fijado { "1" } else { "0" };
    aplicacion
        .state::<Estado>()
        .con_base(|base| base.guardar_ajuste(AJUSTE_FIJADO, valor))?;
    FIJADO.store(fijado, Ordering::Relaxed);
    match aplicacion.get_webview_window(NOMBRE) {
        Some(ventana) => ordenar(&ventana),
        None => Ok(()),
    }
}

/// Trae el widget delante y le da el foco. Si estaba oculto, lo muestra.
pub fn traer(aplicacion: &AppHandle) {
    SE_QUIERE_VER.store(true, Ordering::Relaxed);
    // En otro hilo: crear una ventana desde la bandeja bloquearía Tauri.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        let resultado = match aplicacion.get_webview_window(NOMBRE) {
            Some(_) => Ok(()),
            None => crear(&aplicacion),
        };
        let resultado = resultado.and_then(|()| {
            let Some(ventana) = aplicacion.get_webview_window(NOMBRE) else {
                return Ok(());
            };
            // Al recibir el foco, `ordenar` la pone delante.
            ventana.set_focus().map_err(|error| error.to_string())
        });
        if let Err(error) = resultado {
            eprintln!("no se pudo traer el widget: {error}");
        }
    });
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
