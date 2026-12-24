//! El icono junto al reloj y su menú.

use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{App, AppHandle};

use crate::{textos, widget};

const BANDEJA: &str = "bandeja";
const MOSTRAR_U_OCULTAR: &str = "mostrar_u_ocultar";
const SALIR: &str = "salir";

/// Crea el icono con su menú.
pub fn crear(aplicacion: &App) -> tauri::Result<()> {
    let mostrar = MenuItem::with_id(
        aplicacion,
        MOSTRAR_U_OCULTAR,
        textos::MOSTRAR_U_OCULTAR,
        true,
        None::<&str>,
    )?;
    let salir = MenuItem::with_id(aplicacion, SALIR, textos::SALIR, true, None::<&str>)?;
    let menu = Menu::with_items(aplicacion, &[&mostrar, &salir])?;

    let mut icono = TrayIconBuilder::with_id(BANDEJA)
        .tooltip(textos::NO_CONTANDO)
        .menu(&menu)
        .on_menu_event(|aplicacion, suceso| match suceso.id().as_ref() {
            MOSTRAR_U_OCULTAR => widget::mostrar_u_ocultar(aplicacion),
            SALIR => aplicacion.exit(0),
            _ => {}
        });
    if let Some(imagen) = aplicacion.default_window_icon() {
        icono = icono.icon(imagen.clone());
    }
    icono.build(aplicacion)?;
    Ok(())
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
