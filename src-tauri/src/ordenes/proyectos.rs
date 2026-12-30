//! Órdenes de los proyectos.

use datos::proyectos::{FichaProyecto, Proyecto};
use tauri::{AppHandle, State};

use crate::estado::{ahora, Estado};
use crate::ordenes::objetivos::avisar;
use crate::sesion_en_marcha::Encargo;

/// Todos los proyectos, con sus totales.
#[tauri::command(async)]
pub fn listar_proyectos(estado: State<'_, Estado>) -> Result<Vec<Proyecto>, String> {
    estado.con_base(|base| base.proyectos())
}

/// Crea un proyecto con sus copias de unas plantillas generales. Si no había ninguno
/// elegido, elige este.
#[tauri::command(async)]
pub fn crear_proyecto(
    estado: State<'_, Estado>,
    ficha: FichaProyecto,
    plantillas: Vec<i64>,
) -> Result<(), String> {
    estado.con_base(|base| {
        let nuevo = base.crear_proyecto(&ficha, ahora())?;
        for general in plantillas {
            base.anadir_plantilla(nuevo, general)?;
        }
        if base.proyecto_actual()?.is_none() {
            base.elegir_proyecto(nuevo)?;
        }
        Ok(())
    })?;
    actualizar(&estado)
}

/// Cambia el nombre, el color o las palabras iniciales.
#[tauri::command(async)]
pub fn editar_proyecto(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    id: i64,
    ficha: FichaProyecto,
) -> Result<(), String> {
    estado.con_base(|base| base.editar_proyecto(id, &ficha))?;
    avisar(&aplicacion);
    actualizar(&estado)
}

/// Archiva o recupera un proyecto.
#[tauri::command(async)]
pub fn archivar_proyecto(
    estado: State<'_, Estado>,
    id: i64,
    archivado: bool,
) -> Result<(), String> {
    estado.exigir_sin_sesion()?;
    estado.con_base(|base| base.archivar_proyecto(id, archivado))?;
    actualizar(&estado)
}

/// Elige el proyecto de las próximas sesiones.
#[tauri::command(async)]
pub fn elegir_proyecto(estado: State<'_, Estado>, id: i64) -> Result<(), String> {
    estado.exigir_sin_sesion()?;
    estado.con_base(|base| base.elegir_proyecto(id))?;
    actualizar(&estado)
}

/// Suma o resta palabras a mano en un día.
#[tauri::command(async)]
pub fn anadir_a_mano(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    proyecto: i64,
    dia: String,
    palabras: i64,
) -> Result<(), String> {
    estado.con_base(|base| base.anadir_a_mano(proyecto, &dia, palabras, ahora()))?;
    avisar(&aplicacion);
    Ok(())
}

/// Lleva al widget los cambios del proyecto elegido.
fn actualizar(estado: &Estado) -> Result<(), String> {
    estado.encargar(Encargo::Refrescar)?;
    Ok(())
}
