//! Órdenes de los campos propios de los proyectos.

use datos::campos::{Campo, FichaCampo};
use tauri::State;

use crate::estado::Estado;

/// Los campos de todos los proyectos, con sus totales.
#[tauri::command(async)]
pub fn listar_campos(estado: State<'_, Estado>) -> Result<Vec<Campo>, String> {
    estado.con_base(|base| base.campos())
}

#[tauri::command(async)]
pub fn crear_campo(
    estado: State<'_, Estado>,
    proyecto: i64,
    ficha: FichaCampo,
) -> Result<(), String> {
    estado.con_base(|base| base.crear_campo(proyecto, &ficha))?;
    Ok(())
}

/// Cambia el nombre de un campo o las etiquetas con las que sale.
#[tauri::command(async)]
pub fn editar_campo(estado: State<'_, Estado>, id: i64, ficha: FichaCampo) -> Result<(), String> {
    estado.con_base(|base| base.editar_campo(id, &ficha))
}
