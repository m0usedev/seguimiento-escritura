//! Órdenes de las etiquetas.

use datos::etiquetas::Etiqueta;
use tauri::State;

use crate::estado::Estado;

#[tauri::command(async)]
pub fn listar_etiquetas(estado: State<'_, Estado>) -> Result<Vec<Etiqueta>, String> {
    estado.con_base(|base| base.etiquetas())
}

/// Crea una etiqueta, general o de un proyecto, y devuelve su número.
#[tauri::command(async)]
pub fn crear_etiqueta(
    estado: State<'_, Estado>,
    nombre: String,
    proyecto: Option<i64>,
) -> Result<i64, String> {
    estado.con_base(|base| base.crear_etiqueta(&nombre, proyecto))
}

/// Cambia el nombre de una etiqueta y dónde sale.
#[tauri::command(async)]
pub fn editar_etiqueta(
    estado: State<'_, Estado>,
    id: i64,
    nombre: String,
    proyecto: Option<i64>,
) -> Result<(), String> {
    estado.con_base(|base| base.editar_etiqueta(id, &nombre, proyecto))
}
