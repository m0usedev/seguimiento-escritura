//! Órdenes de las etiquetas.

use datos::etiquetas::Etiqueta;
use tauri::State;

use crate::estado::Estado;

#[tauri::command(async)]
pub fn listar_etiquetas(estado: State<'_, Estado>) -> Result<Vec<Etiqueta>, String> {
    estado.con_base(|base| base.etiquetas())
}

/// Crea una etiqueta y devuelve su número.
#[tauri::command(async)]
pub fn crear_etiqueta(estado: State<'_, Estado>, nombre: String) -> Result<i64, String> {
    estado.con_base(|base| base.crear_etiqueta(&nombre))
}

#[tauri::command(async)]
pub fn renombrar_etiqueta(
    estado: State<'_, Estado>,
    id: i64,
    nombre: String,
) -> Result<(), String> {
    estado.con_base(|base| base.renombrar_etiqueta(id, &nombre))
}

#[tauri::command(async)]
pub fn borrar_etiqueta(estado: State<'_, Estado>, id: i64) -> Result<(), String> {
    estado.con_base(|base| base.borrar_etiqueta(id))
}
