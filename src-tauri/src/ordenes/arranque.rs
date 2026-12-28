//! Órdenes para abrir la aplicación al encender el equipo.
//!
//! No se guarda en la base de datos: quien manda es Windows, y se puede cambiar desde él.

use tauri::AppHandle;

/// Si se abre con Windows.
#[tauri::command(async)]
pub fn consultar_arranque(aplicacion: AppHandle) -> Result<bool, String> {
    sistema::arranca_con_windows(&aplicacion.package_info().name)
}

/// Hace que se abra con Windows, o que deje de abrirse.
#[tauri::command(async)]
pub fn cambiar_arranque(aplicacion: AppHandle, arrancar: bool) -> Result<(), String> {
    sistema::cambiar_arranque(&aplicacion.package_info().name, arrancar)
}
