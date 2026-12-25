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

/// Las guarda, avisa a las ventanas y les cambia el tamaño si ha cambiado el zoom.
#[tauri::command(async)]
pub fn guardar_preferencias(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    preferencias: Preferencias,
) -> Result<(), String> {
    estado.cambiar_preferencias(preferencias.clone())?;
    // Falla si no hay ninguna ventana abierta, que no es un problema.
    let _ = aplicacion.emit(AVISO_PREFERENCIAS, preferencias);
    principal::aplicar_aspecto(&aplicacion)?;
    widget::aplicar_zoom(&aplicacion)
}
