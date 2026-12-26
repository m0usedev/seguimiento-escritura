//! Órdenes de las plantillas y de los sonidos de sus alarmas.

use datos::plantillas::{FichaPlantilla, Plantilla};
use serde::Serialize;
use tauri::{AppHandle, State};

use crate::estado::Estado;
use crate::principal;
use crate::sesion_en_marcha::Encargo;

/// Un sonido de Windows que se puede elegir.
#[derive(Debug, Serialize)]
pub struct Sonido {
    archivo: &'static str,
    nombre: &'static str,
}

#[tauri::command(async)]
pub fn listar_plantillas(estado: State<'_, Estado>) -> Result<Vec<Plantilla>, String> {
    estado.con_base(|base| base.plantillas())
}

/// Crea una plantilla o cambia la que se indique. Si es la primera, queda elegida. Si ya lo
/// estaba y se le cambia el proyecto, se elige también ese.
#[tauri::command(async)]
pub fn guardar_plantilla(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaPlantilla,
) -> Result<(), String> {
    estado.con_base(|base| {
        let primera = base.plantillas()?.is_empty();
        let antes = match id {
            Some(id) => base.proyecto_de_plantilla(id)?,
            None => None,
        };
        let numero = base.guardar_plantilla(id, &ficha)?;
        let otro_proyecto = base.proyecto_de_plantilla(numero)? != antes;
        if primera || (otro_proyecto && base.plantilla_actual()? == Some(numero)) {
            base.elegir_plantilla(Some(numero))?;
        }
        Ok(())
    })?;
    refrescar(&estado)
}

/// Abre la ventana principal con el formulario de una plantilla. Lo pide el widget.
#[tauri::command(async)]
pub fn editar_plantilla(aplicacion: AppHandle, estado: State<'_, Estado>, id: i64) {
    estado.pedir_edicion(id);
    principal::abrir_para_editar(&aplicacion);
}

/// La plantilla que se ha pedido editar, si la ventana principal aún no la ha recogido.
#[tauri::command(async)]
pub fn recoger_edicion(estado: State<'_, Estado>) -> Option<i64> {
    estado.recoger_edicion()
}

/// Elige la plantilla de la próxima sesión, o ninguna.
#[tauri::command(async)]
pub fn elegir_plantilla(estado: State<'_, Estado>, id: Option<i64>) -> Result<(), String> {
    estado.con_base(|base| base.elegir_plantilla(id))?;
    refrescar(&estado)
}

#[tauri::command(async)]
pub fn listar_sonidos() -> Vec<Sonido> {
    sistema::sonidos()
        .into_iter()
        .map(|(archivo, nombre)| Sonido { archivo, nombre })
        .collect()
}

/// Toca un sonido para oír cómo queda, salvo que esté todo silenciado.
#[tauri::command(async)]
pub fn probar_sonido(estado: State<'_, Estado>, sonido: Option<String>, volumen: u8) {
    if !estado.preferencias().silencio {
        sistema::tocar(sonido.as_deref(), volumen);
    }
}

/// Lleva los cambios al widget.
fn refrescar(estado: &Estado) -> Result<(), String> {
    estado.encargar(Encargo::Refrescar)?;
    Ok(())
}
