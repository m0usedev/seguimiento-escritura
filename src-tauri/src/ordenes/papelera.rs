//! Órdenes de la papelera: borrar, recuperar y eliminar para siempre.

use datos::papelera::{Borrado, Tipo};
use tauri::{AppHandle, State};

use crate::estado::{ahora, Estado};
use crate::ordenes::objetivos::avisar;
use crate::sesion_en_marcha::Encargo;
use crate::textos;

/// Lo que hay en la papelera y hasta cuándo.
#[tauri::command(async)]
pub fn listar_papelera(estado: State<'_, Estado>) -> Result<Vec<Borrado>, String> {
    let dias = estado.preferencias().dias_papelera;
    estado.con_base(|base| base.papelera(dias))
}

/// Manda algo a la papelera.
#[tauri::command(async)]
pub fn borrar(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    tipo: Tipo,
    id: i64,
) -> Result<(), String> {
    match tipo {
        Tipo::Proyecto => estado.exigir_sin_sesion()?,
        // La que se está viendo en el resumen ya consta como finalizada, pero sigue en uso.
        Tipo::Sesion if estado.vista().numero == Some(id) => {
            return Err(textos::HAY_SESION.into());
        }
        _ => {}
    }
    estado.con_base(|base| base.borrar(tipo, id, ahora()))?;
    avisar(&aplicacion);
    refrescar(&estado)
}

/// Deja algo como estaba antes de borrarlo.
#[tauri::command(async)]
pub fn recuperar(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    tipo: Tipo,
    id: i64,
) -> Result<(), String> {
    estado.con_base(|base| base.recuperar(tipo, id))?;
    avisar(&aplicacion);
    refrescar(&estado)
}

/// Elimina para siempre algo que está en la papelera.
#[tauri::command(async)]
pub fn eliminar(estado: State<'_, Estado>, tipo: Tipo, id: i64) -> Result<(), String> {
    estado.con_base(|base| base.eliminar(tipo, id))
}

/// Elimina para siempre todo lo que hay en la papelera.
#[tauri::command(async)]
pub fn vaciar_papelera(estado: State<'_, Estado>) -> Result<(), String> {
    estado.con_base(|base| base.vaciar_papelera())
}

/// Lleva los cambios al widget: puede haberse ido su proyecto o su plantilla.
fn refrescar(estado: &Estado) -> Result<(), String> {
    estado.encargar(Encargo::Refrescar)?;
    Ok(())
}
