//! Lo que la interfaz puede pedir al núcleo.
//!
//! Llevan `async` para que no se ejecuten en el hilo que pinta las ventanas.

use tauri::{AppHandle, State};

use crate::estado::{Estado, Vista};

/// Devuelve cómo está la sesión. La interfaz lo pide al abrirse.
#[tauri::command(async)]
pub fn consultar_sesion(estado: State<'_, Estado>) -> Vista {
    estado.vista()
}

/// Inicia una sesión.
#[tauri::command(async)]
pub fn iniciar_sesion(aplicacion: AppHandle, estado: State<'_, Estado>) -> Result<(), String> {
    estado.iniciar(&aplicacion)
}

/// Finaliza la sesión.
#[tauri::command(async)]
pub fn finalizar_sesion(aplicacion: AppHandle, estado: State<'_, Estado>) -> Result<(), String> {
    estado.finalizar(&aplicacion)
}
