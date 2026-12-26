//! Órdenes de las preferencias: sonido, movimiento, hitos, tema, zoom y papelera.

use datos::ajustes::Preferencias;
use tauri::{AppHandle, Emitter, State};

use crate::estado::Estado;
use crate::{principal, widget};

/// Nombre del aviso que reciben las dos ventanas cuando cambian.
const AVISO_PREFERENCIAS: &str = "preferencias";

#[tauri::command(async)]
pub fn consultar_preferencias(estado: State<'_, Estado>) -> Preferencias {
    estado.preferencias()
}

/// Las guarda, avisa a las ventanas, corta la alarma que suene si se ha pedido silencio y les cambia el tamaño si ha cambiado el zoom.
#[tauri::command(async)]
pub fn guardar_preferencias(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    preferencias: Preferencias,
) -> Result<(), String> {
    let silencio = preferencias.silencio;
    estado.cambiar_preferencias(preferencias.clone())?;
    // Falla si no hay ninguna ventana abierta, que no es un problema.
    let _ = aplicacion.emit(AVISO_PREFERENCIAS, preferencias);
    if silencio {
        sistema::callar();
    }
    principal::aplicar_aspecto(&aplicacion)?;
    widget::aplicar_zoom(&aplicacion)
}
