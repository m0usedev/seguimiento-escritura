//! Órdenes de los logros: los que salen en una esquina de la pantalla y los ya guardados.

use datos::logros::{DeLogros, Logro};
use datos::series::Rachas;
use tauri::{AppHandle, State};

use crate::estado::{ahora, Estado};
use crate::ventana_logros::{self, Tarjeta};

/// Los de una sesión, un objetivo o un día.
#[tauri::command(async)]
pub fn listar_logros(estado: State<'_, Estado>, de: DeLogros) -> Result<Vec<Logro>, String> {
    estado.con_base(|base| base.logros(de))
}

/// Las rachas de hoy y las mejores. Con una sesión, las del día de esa sesión.
#[tauri::command(async)]
pub fn consultar_rachas(estado: State<'_, Estado>, sesion: Option<i64>) -> Result<Rachas, String> {
    estado.con_base(|base| match sesion {
        Some(sesion) => base.rachas_de_sesion(sesion),
        None => base.rachas(ahora()),
    })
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
