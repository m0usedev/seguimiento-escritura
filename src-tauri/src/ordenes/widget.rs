//! Órdenes de la chincheta del widget.

use tauri::AppHandle;

use crate::widget;

/// Si el widget está siempre por encima de las demás ventanas.
#[tauri::command(async)]
pub fn consultar_fijado() -> bool {
    widget::fijado()
}

/// Deja el widget siempre por encima, o lo devuelve al escritorio.
#[tauri::command(async)]
pub fn fijar_widget(aplicacion: AppHandle, fijado: bool) -> Result<(), String> {
    widget::fijar(&aplicacion, fijado)
}
