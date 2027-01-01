//! Órdenes de los logros: los que salen en una esquina de la pantalla y los ya guardados.

use datos::logros::{DeLogros, Logro};
use tauri::{AppHandle, State};

use crate::estado::Estado;
use crate::ventana_logros::{self, Tarjeta};

/// Los de una sesión, un objetivo o un día.
#[tauri::command(async)]
pub fn listar_logros(estado: State<'_, Estado>, de: DeLogros) -> Result<Vec<Logro>, String> {
    estado.con_base(|base| base.logros(de))
}

/// Los que hay que enseñar y nadie ha recogido todavía.
#[tauri::command(async)]
pub fn recoger_logros() -> Vec<Tarjeta> {
    ventana_logros::recoger()
}

/// Ajusta su ventana a lo que ocupan las tarjetas y la enseña.
#[tauri::command(async)]
pub fn medir_logros(aplicacion: AppHandle, alto: f64) -> Result<(), String> {
    ventana_logros::medir(&aplicacion, alto)
}

/// Ya no queda ninguno a la vista: se cierra su ventana. Dice que no si han llegado más.
#[tauri::command(async)]
pub fn cerrar_logros(aplicacion: AppHandle) -> Result<bool, String> {
    ventana_logros::cerrar(&aplicacion)
}
