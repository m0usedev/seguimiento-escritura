//! Órdenes de la sesión en marcha.

use datos::historial::{DetalleSesion, FichaSesion};
use datos::plantillas::Opciones;
use datos::sesiones::Cierre;
use tauri::{AppHandle, State, WebviewWindow};

use crate::estado::{Edicion, Estado};
use crate::ordenes::objetivos::avisar;
use crate::sesion_en_marcha::{Encargo, Respuesta};
use crate::vista::{Vista, VistaRecompensa};
use crate::{principal, widget};

/// Sesiones que se enseñan en el historial.
const EN_EL_HISTORIAL: i64 = 50;

/// Devuelve cómo está la sesión. La interfaz lo pide al abrirse.
#[tauri::command(async)]
pub fn consultar_sesion(estado: State<'_, Estado>) -> Vista {
    estado.vista()
}

/// Inicia con la plantilla elegida. Si no hay proyecto, abre la ventana para elegirlo.
#[tauri::command(async)]
pub fn iniciar_sesion(aplicacion: AppHandle, estado: State<'_, Estado>) -> Result<(), String> {
    let respuesta = estado.encargar(Encargo::Iniciar)?;
    tras_iniciar(&aplicacion, respuesta)
}

/// Inicia con lo que queda hoy de un objetivo. Si no hay proyecto, abre la ventana para
/// elegirlo.
#[tauri::command(async)]
pub fn iniciar_objetivo(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    id: i64,
) -> Result<(), String> {
    let respuesta = estado.encargar(Encargo::IniciarObjetivo(id))?;
    tras_iniciar(&aplicacion, respuesta)
}

/// Inicia con lo que se ha rellenado a mano.
#[tauri::command(async)]
pub fn iniciar_a_mano(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    proyecto: i64,
    opciones: Opciones,
) -> Result<(), String> {
    let respuesta = estado.encargar(Encargo::IniciarAMano { proyecto, opciones })?;
    tras_iniciar(&aplicacion, respuesta)
}

/// Abre lo que haga falta: la ventana principal para elegir el proyecto o, si la sesión ya ha
/// empezado, el sitio en el que se lleva. Un fallo al enseñarla no la detiene.
fn tras_iniciar(aplicacion: &AppHandle, respuesta: Respuesta) -> Result<(), String> {
    if respuesta == Respuesta::FaltaProyecto {
        principal::abrir(aplicacion);
    } else if let Err(error) = widget::ensenar_sesion(aplicacion) {
        eprintln!("no se pudo enseñar la sesión: {error}");
    }
    Ok(())
}

#[tauri::command(async)]
pub fn pausar_sesion(estado: State<'_, Estado>) -> Result<(), String> {
    estado.encargar(Encargo::Pausar)?;
    Ok(())
}

/// Reanuda, continúa una interrumpida o reabre la que se acaba de finalizar.
#[tauri::command(async)]
pub fn seguir_sesion(estado: State<'_, Estado>) -> Result<(), String> {
    estado.encargar(Encargo::Seguir)?;
    Ok(())
}

/// Desenfoca los datos de la sesión en las dos ventanas, o los vuelve a enseñar.
#[tauri::command(async)]
pub fn ofuscar_sesion(estado: State<'_, Estado>, ofuscar: bool) -> Result<(), String> {
    estado.encargar(Encargo::Ofuscar(ofuscar))?;
    Ok(())
}

/// Enseña o no los logros de la sesión abierta. Se guardan igual.
#[tauri::command(async)]
pub fn mostrar_logros(estado: State<'_, Estado>, mostrar: bool) -> Result<(), String> {
    estado.encargar(Encargo::MostrarLogros(mostrar))?;
    Ok(())
}

/// Finaliza la sesión y abre su resumen en la ventana principal.
#[tauri::command(async)]
pub fn abrir_resumen(aplicacion: AppHandle, estado: State<'_, Estado>) -> Result<(), String> {
    let resultado = estado.encargar(Encargo::AbrirResumen);
    principal::abrir(&aplicacion);
    resultado.map(|_| ())
}

/// Finaliza una sesión interrumpida a la hora elegida.
#[tauri::command(async)]
pub fn confirmar_fin(estado: State<'_, Estado>, fin: i64) -> Result<(), String> {
    estado.encargar(Encargo::ConfirmarFin(fin))?;
    Ok(())
}

/// Añade a la sesión lo que se ha rellenado en el resumen y lo cierra.
#[tauri::command(async)]
pub fn cerrar_resumen(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    cierre: Cierre,
) -> Result<(), String> {
    estado.encargar(Encargo::CerrarResumen(Some(cierre)))?;
    avisar(&aplicacion);
    Ok(())
}

/// Anota por qué se ha hecho la última pausa.
#[tauri::command(async)]
pub fn anotar_motivo(estado: State<'_, Estado>, motivo: String) -> Result<(), String> {
    let Some(sesion) = estado.vista().numero else {
        return Ok(());
    };
    estado.con_base(|base| base.anotar_motivo(sesion, &motivo))
}

/// La recompensa que se dio mientras se abría la ventana que lo pregunta, si hay alguna.
#[tauri::command(async)]
pub fn recoger_recompensa(
    ventana: WebviewWindow,
    estado: State<'_, Estado>,
) -> Option<VistaRecompensa> {
    estado.recoger_recompensa(ventana.label())
}

/// Los totales de una sesión.
#[tauri::command(async)]
pub fn consultar_ficha(estado: State<'_, Estado>, id: i64) -> Result<FichaSesion, String> {
    estado.con_base(|base| base.ficha_sesion(id))
}

/// Las pausas, las salidas y las palabras por aplicación de una sesión.
#[tauri::command(async)]
pub fn consultar_detalle(estado: State<'_, Estado>, id: i64) -> Result<DetalleSesion, String> {
    estado.con_base(|base| base.detalle_sesion(id))
}

/// Las últimas sesiones finalizadas.
#[tauri::command(async)]
pub fn listar_historial(estado: State<'_, Estado>) -> Result<Vec<FichaSesion>, String> {
    estado.con_base(|base| base.historial(EN_EL_HISTORIAL))
}

/// Corrige una sesión finalizada.
#[tauri::command(async)]
pub fn editar_sesion(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    id: i64,
    proyecto: i64,
    cierre: Cierre,
) -> Result<(), String> {
    estado.con_base(|base| base.editar_sesion(id, proyecto, &cierre))?;
    avisar(&aplicacion);
    Ok(())
}

/// Abre la ventana principal. Si ya estaba abierta, sigue en el apartado en el que estaba.
#[tauri::command(async)]
pub fn abrir_principal(aplicacion: AppHandle) {
    principal::abrir(&aplicacion);
}

/// Abre la ventana principal por el inicio, aunque estuviera en otro apartado.
#[tauri::command(async)]
pub fn abrir_inicio(aplicacion: AppHandle) {
    principal::abrir_por_el_inicio(&aplicacion);
}

/// Abre la ventana principal para editar un proyecto o una plantilla, o para ver un objetivo o un día. Lo pide el widget.
#[tauri::command(async)]
pub fn editar(aplicacion: AppHandle, estado: State<'_, Estado>, edicion: Edicion) {
    estado.pedir_edicion(edicion);
    principal::abrir_para_editar(&aplicacion);
}

/// Lo que se ha pedido editar, si la ventana principal aún no lo ha recogido.
#[tauri::command(async)]
pub fn recoger_edicion(estado: State<'_, Estado>) -> Option<Edicion> {
    estado.recoger_edicion()
}
