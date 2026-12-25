//! Órdenes del sonido, el movimiento y los hitos.

use datos::ajustes::Preferencias;
use tauri::{AppHandle, Emitter, State};

use crate::estado::Estado;

/// Nombre del aviso que reciben las dos ventanas cuando cambian.
const AVISO_PREFERENCIAS: &str = "preferencias";

#[tauri::command(async)]
pub fn consultar_preferencias(estado: State<'_, Estado>) -> Preferencias {
    estado.preferencias()
}

/// Las guarda y avisa a las ventanas, para que el widget cambie al momento.
#[tauri::command(async)]
pub fn guardar_preferencias(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    preferencias: Preferencias,
) -> Result<(), String> {
    estado.cambiar_preferencias(preferencias.clone())?;
    // Falla si no hay ninguna ventana abierta, que no es un problema.
    let _ = aplicacion.emit(AVISO_PREFERENCIAS, preferencias);
    Ok(())
}
