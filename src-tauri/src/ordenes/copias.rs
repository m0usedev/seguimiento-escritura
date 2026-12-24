//! Órdenes de las copias de seguridad.

use std::path::PathBuf;

use serde::Serialize;
use tauri::State;

use crate::estado::Estado;

/// Lo que se enseña en el apartado de copias.
#[derive(Debug, Serialize)]
pub struct VistaCopias {
    carpeta: String,
    /// Día de la última copia, como «2026-12-24».
    ultima: Option<String>,
    fallo: Option<String>,
}

/// Dónde están las copias y cuándo se hizo la última.
#[tauri::command(async)]
pub fn consultar_copias(estado: State<'_, Estado>) -> Result<VistaCopias, String> {
    let carpeta = estado.carpeta_copias()?;
    // Si la carpeta ya no está, por ejemplo en un disco desconectado, se dice en `fallo`.
    let (ultima, fallo) = match datos::copias::ultima(&carpeta) {
        Ok(ultima) => (ultima, estado.fallo_de_copia()),
        Err(error) => (None, Some(error.to_string())),
    };
    Ok(VistaCopias {
        carpeta: carpeta.to_string_lossy().into_owned(),
        ultima,
        fallo,
    })
}

/// Hace la copia de hoy, aunque ya exista.
#[tauri::command(async)]
pub fn copiar_ahora(estado: State<'_, Estado>) -> Result<(), String> {
    estado.copiar_ahora()
}

/// Cambia la carpeta y hace en ella la primera copia.
#[tauri::command(async)]
pub fn cambiar_carpeta_copias(estado: State<'_, Estado>, carpeta: PathBuf) -> Result<(), String> {
    estado.cambiar_carpeta_copias(&carpeta)
}
