//! Órdenes de las plantillas y de los sonidos de sus alarmas.

use datos::plantillas::{FichaPlantilla, Plantilla};
use datos::Base;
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

/// Crea la plantilla de un proyecto o cambia la que se indique, sin tocar las demás.
#[tauri::command(async)]
pub fn guardar_plantilla(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaPlantilla,
) -> Result<(), String> {
    cambiar(&estado, |base| {
        base.guardar_plantilla(id, &ficha)?;
        Ok(())
    })
}

/// Crea o cambia una plantilla general y lleva los cambios a unos proyectos que ya la tienen.
#[tauri::command(async)]
pub fn guardar_general(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaPlantilla,
    proyectos: Vec<i64>,
) -> Result<(), String> {
    cambiar(&estado, |base| {
        base.guardar_general(id, &ficha, &proyectos)?;
        Ok(())
    })
}

/// Da a un proyecto su copia de una plantilla general.
#[tauri::command(async)]
pub fn anadir_plantilla(
    estado: State<'_, Estado>,
    proyecto: i64,
    general: i64,
) -> Result<(), String> {
    cambiar(&estado, |base| {
        base.anadir_plantilla(proyecto, general)?;
        Ok(())
    })
}

/// Hace un cambio en las plantillas y lo lleva al widget. Si el proyecto elegido no tenía
/// ninguna y ahora sí, queda elegida la primera.
fn cambiar(
    estado: &Estado,
    cambio: impl FnOnce(&mut Base) -> datos::Resultado<()>,
) -> Result<(), String> {
    estado.con_base(|base| {
        let estrena = del_elegido(base)?.is_empty();
        cambio(base)?;
        if let (true, Some(primera)) = (estrena, del_elegido(base)?.first()) {
            base.elegir_plantilla(Some(*primera))?;
        }
        Ok(())
    })?;
    refrescar(estado)
}

/// Los números de las plantillas del proyecto elegido.
fn del_elegido(base: &Base) -> datos::Resultado<Vec<i64>> {
    let Some(proyecto) = base.proyecto_actual()? else {
        return Ok(Vec::new());
    };
    let plantillas = base.plantillas()?.into_iter();
    Ok(plantillas
        .filter(|plantilla| plantilla.ficha.proyecto_id == Some(proyecto))
        .map(|plantilla| plantilla.id)
        .collect())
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
