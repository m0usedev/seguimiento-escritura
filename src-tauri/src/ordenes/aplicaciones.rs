//! Órdenes de las aplicaciones en las que se escribe.
//!
//! Se bloquean durante una sesión porque sus palabras van unidas a esta lista.

use datos::aplicaciones::{Aplicacion, Papel};
use serde::Serialize;
use tauri::State;

use crate::estado::Estado;

/// Un programa abierto que se puede añadir.
#[derive(Debug, Serialize)]
pub struct ProgramaAbierto {
    nombre: String,
    ejecutable: String,
}

/// Las aplicaciones configuradas.
#[tauri::command(async)]
pub fn listar_aplicaciones(estado: State<'_, Estado>) -> Result<Vec<Aplicacion>, String> {
    estado.con_base(|base| base.aplicaciones())
}

/// Los programas abiertos ahora mismo.
#[tauri::command(async)]
pub fn listar_programas_abiertos() -> Vec<ProgramaAbierto> {
    sistema::programas_abiertos()
        .into_iter()
        .map(|programa| ProgramaAbierto {
            nombre: programa.nombre,
            ejecutable: programa.ejecutable,
        })
        .collect()
}

/// Añade una aplicación a la lista.
#[tauri::command(async)]
pub fn anadir_aplicacion(
    estado: State<'_, Estado>,
    nombre: String,
    ejecutable: String,
    papel: Papel,
) -> Result<(), String> {
    estado.exigir_sin_sesion()?;
    estado.con_base(|base| base.anadir_aplicacion(&nombre, &ejecutable, papel))?;
    Ok(())
}

/// Cambia el papel de una aplicación.
#[tauri::command(async)]
pub fn cambiar_papel(estado: State<'_, Estado>, id: i64, papel: Papel) -> Result<(), String> {
    estado.exigir_sin_sesion()?;
    estado.con_base(|base| base.cambiar_papel(id, papel))
}

/// Quita una aplicación de la lista.
#[tauri::command(async)]
pub fn quitar_aplicacion(estado: State<'_, Estado>, id: i64) -> Result<(), String> {
    estado.exigir_sin_sesion()?;
    estado.con_base(|base| base.quitar_aplicacion(id))
}

/// Si se guarda a qué programa se sale.
#[tauri::command(async)]
pub fn consultar_guardar_programas(estado: State<'_, Estado>) -> bool {
    estado.guarda_programas()
}

/// Activa o desactiva guardar a qué programa se sale.
#[tauri::command(async)]
pub fn cambiar_guardar_programas(estado: State<'_, Estado>, guardar: bool) -> Result<(), String> {
    estado.cambiar_guardar_programas(guardar)
}

/// Si de los navegadores se guarda en qué web se está. Vale «no» si no se guardan programas.
#[tauri::command(async)]
pub fn consultar_guardar_webs(estado: State<'_, Estado>) -> bool {
    estado.guarda_webs()
}

/// Activa o desactiva guardar en qué web se está.
#[tauri::command(async)]
pub fn cambiar_guardar_webs(estado: State<'_, Estado>, guardar: bool) -> Result<(), String> {
    estado.cambiar_guardar_webs(guardar)
}
