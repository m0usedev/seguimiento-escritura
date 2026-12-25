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

/// Crea una plantilla o cambia la que se indique. Si es la primera, queda elegida.
#[tauri::command(async)]
pub fn guardar_plantilla(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaPlantilla,
) -> Result<(), String> {
    estado.con_base(|base| {
        let primera = base.plantillas()?.is_empty();
        let numero = base.guardar_plantilla(id, &ficha)?;
        if primera {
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

/// Pasa a la plantilla siguiente o a la anterior. Antes de la primera está «sin plantilla».
#[tauri::command(async)]
pub fn pasar_plantilla(estado: State<'_, Estado>, adelante: bool) -> Result<(), String> {
    estado.con_base(|base| {
        let mut opciones = vec![None];
        opciones.extend(
            base.plantillas()?
                .iter()
                .map(|plantilla| Some(plantilla.id)),
        );
        let actual = base.plantilla_actual()?;
        let posicion = opciones
            .iter()
            .position(|opcion| *opcion == actual)
            .unwrap_or(0);
        // Sumar el total menos uno equivale a retroceder uno; el resto da la vuelta.
        let paso = if adelante { 1 } else { opciones.len() - 1 };
        base.elegir_plantilla(opciones[(posicion + paso) % opciones.len()])
    })?;
    refrescar(&estado)
}

#[tauri::command(async)]
pub fn listar_sonidos() -> Vec<Sonido> {
    sistema::sonidos()
        .into_iter()
        .map(|(archivo, nombre)| Sonido { archivo, nombre })
        .collect()
}

/// Toca un sonido para oír cómo queda.
#[tauri::command(async)]
pub fn probar_sonido(sonido: Option<String>, volumen: u8) {
    sistema::tocar(sonido.as_deref(), volumen);
}

/// Lleva los cambios al widget.
fn refrescar(estado: &Estado) -> Result<(), String> {
    estado.encargar(Encargo::Refrescar)?;
    Ok(())
}
