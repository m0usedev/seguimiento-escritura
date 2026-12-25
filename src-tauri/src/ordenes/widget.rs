//! Órdenes de la ventana del widget: la chincheta, mostrarlo, quitarlo y avisar de que se usa.

use tauri::{AppHandle, State};

use crate::estado::Estado;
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

/// Si el widget está abierto.
#[tauri::command(async)]
pub fn consultar_widget(aplicacion: AppHandle) -> bool {
    widget::abierto(&aplicacion)
}

/// Abre el widget y lo pone delante, para que se vea aunque la ventana principal lo tape.
#[tauri::command(async)]
pub fn mostrar_widget(aplicacion: AppHandle) {
    widget::traer(&aplicacion);
}

/// Quita el widget. La aplicación y la sesión siguen en marcha.
#[tauri::command(async)]
pub fn quitar_widget(aplicacion: AppHandle) {
    widget::quitar(&aplicacion);
}

/// El widget avisa de que se ha pulsado. Ver `Estado::widget_delante`.
#[tauri::command]
pub fn usar_widget(estado: State<'_, Estado>) {
    estado.widget_delante();
}
