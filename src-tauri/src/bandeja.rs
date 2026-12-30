//! El icono junto al reloj y su menú.

use std::thread;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Manager};

use crate::estado::Estado;
use crate::sesion_en_marcha::Encargo;
use crate::{principal, textos, widget};

const BANDEJA: &str = "bandeja";
const ABRIR: &str = "abrir";
const MOSTRAR_U_OCULTAR: &str = "mostrar_u_ocultar";
const SALIR: &str = "salir";

/// Crea el icono. Un clic trae un widget o, si están todos quitados, abre la ventana principal.
/// Con el botón derecho sale el menú.
pub fn crear(aplicacion: &App) -> tauri::Result<()> {
    let abrir = MenuItem::with_id(aplicacion, ABRIR, textos::ABRIR, true, None::<&str>)?;
    let mostrar = MenuItem::with_id(
        aplicacion,
        MOSTRAR_U_OCULTAR,
        textos::MOSTRAR_U_OCULTAR,
        true,
        None::<&str>,
    )?;
    let salir = MenuItem::with_id(aplicacion, SALIR, textos::SALIR, true, None::<&str>)?;
    let menu = Menu::with_items(aplicacion, &[&abrir, &mostrar, &salir])?;

    let mut icono = TrayIconBuilder::with_id(BANDEJA)
        .tooltip(textos::NO_CONTANDO)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|icono, suceso| {
            // Hay un aviso al pulsar y otro al soltar: basta con el segundo.
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = suceso
            {
                traer(icono.app_handle());
            }
        })
        .on_menu_event(|aplicacion, suceso| match suceso.id().as_ref() {
            ABRIR => principal::abrir(aplicacion),
            MOSTRAR_U_OCULTAR => widget::mostrar_u_ocultar(aplicacion),
            SALIR => salir_guardando(aplicacion),
            _ => {}
        });
    if let Some(imagen) = aplicacion.default_window_icon() {
        icono = icono.icon(imagen.clone());
    }
    icono.build(aplicacion)?;
    Ok(())
}

/// Deja guardada la sesión, si la hay, y cierra la aplicación.
///
/// Lo hace en otro hilo porque el de la sesión puede necesitar este para terminar.
fn salir_guardando(aplicacion: &AppHandle) {
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        if let Err(error) = aplicacion.state::<Estado>().encargar(Encargo::Cerrar) {
            eprintln!("no se pudo guardar la sesión al salir: {error}");
        }
        aplicacion.exit(0);
    });
}

/// Cambia el texto que sale al pasar el ratón por el icono.
pub fn mostrar_si_cuenta(aplicacion: &AppHandle, contando: bool) {
    let texto = if contando {
        textos::CONTANDO
    } else {
        textos::NO_CONTANDO
    };
    if let Some(icono) = aplicacion.tray_by_id(BANDEJA) {
        let _ = icono.set_tooltip(Some(texto));
    }
}

/// Trae delante el widget de la sesión, otro que esté abierto o, si no hay, la ventana
/// principal.
fn traer(aplicacion: &AppHandle) {
    if !widget::traer_uno(aplicacion) {
        principal::abrir(aplicacion);
    }
}
