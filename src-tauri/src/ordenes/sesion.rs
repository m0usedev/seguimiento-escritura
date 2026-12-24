//! Órdenes de la sesión.

use tauri::{AppHandle, State};

use crate::estado::{Estado, Vista};
use crate::principal;

/// Devuelve cómo está la sesión. La interfaz lo pide al abrirse.
#[tauri::command(async)]
pub fn consultar_sesion(estado: State<'_, Estado>) -> Vista {
    estado.vista()
}

/// Inicia una sesión. Si no hay proyecto elegido, abre la ventana para elegirlo.
#[tauri::command(async)]
pub fn iniciar_sesion(aplicacion: AppHandle, estado: State<'_, Estado>) -> Result<(), String> {
    if !estado.iniciar(&aplicacion)? {
        principal::abrir(&aplicacion);
    }
    Ok(())
}

/// Finaliza la sesión.
#[tauri::command(async)]
pub fn finalizar_sesion(aplicacion: AppHandle, estado: State<'_, Estado>) -> Result<(), String> {
    estado.finalizar(&aplicacion)
}

/// Abre la ventana principal.
#[tauri::command(async)]
pub fn abrir_principal(aplicacion: AppHandle) {
    principal::abrir(&aplicacion);
}
