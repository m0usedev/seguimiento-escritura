//! Órdenes de los widgets: crearlos, la chincheta, mostrarlos, quitarlos, dónde aparece cada
//! uno y avisar de que se usan.
//!
//! Las que pide un widget valen solo para él: se sabe cuál es por el nombre de su ventana.

use datos::objetivos::VistaObjetivo;
use datos::widgets::{Cuadro, Widget, DE_SESION};
use serde::Serialize;
use tauri::{AppHandle, State, WebviewWindow};

use crate::estado::{ahora, Estado};
use crate::ordenes::objetivos::avisar;
use crate::widget;

/// El widget que lo pide. Desde la ventana principal, el de la sesión.
fn el_suyo(ventana: &WebviewWindow) -> i64 {
    widget::numero(ventana.label()).unwrap_or(DE_SESION)
}

/// Los widgets que hay, primero el de la sesión.
#[tauri::command(async)]
pub fn listar_widgets(estado: State<'_, Estado>) -> Result<Vec<Widget>, String> {
    estado.con_base(|base| base.widgets())
}

/// Crea un widget con esos objetivos y lo abre. Devuelve su número.
#[tauri::command(async)]
pub fn crear_widget(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    objetivos: Vec<i64>,
) -> Result<i64, String> {
    let id = estado.con_base(|base| base.crear_widget(&objetivos))?;
    widget::estrenar(&aplicacion, id, objetivos.len())?;
    Ok(id)
}

/// Cambia los objetivos que enseña un widget.
#[tauri::command(async)]
pub fn cambiar_widget(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    id: i64,
    objetivos: Vec<i64>,
) -> Result<(), String> {
    estado.con_base(|base| base.cambiar_widget(id, &objetivos))?;
    avisar(&aplicacion);
    Ok(())
}

/// Borra un widget de objetivos. Los objetivos se quedan como están.
#[tauri::command(async)]
pub fn borrar_widget(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    id: i64,
) -> Result<(), String> {
    estado.con_base(|base| base.borrar_widget(id))?;
    widget::olvidar(&aplicacion, id);
    Ok(())
}

/// Los objetivos que enseña el widget que lo pide, con cómo van hoy.
#[tauri::command(async)]
pub fn objetivos_del_widget(
    ventana: WebviewWindow,
    estado: State<'_, Estado>,
) -> Result<Vec<VistaObjetivo>, String> {
    estado.con_base(|base| base.objetivos_de_widget(el_suyo(&ventana), ahora()))
}

/// El widget dice cuánto ocupa de alto, para que su ventana mida lo mismo.
#[tauri::command(async)]
pub fn medir_widget(
    aplicacion: AppHandle,
    ventana: WebviewWindow,
    alto: f64,
) -> Result<(), String> {
    widget::medir(&aplicacion, el_suyo(&ventana), alto)
}

/// Si el widget está siempre por encima de las demás ventanas.
#[tauri::command(async)]
pub fn consultar_fijado(ventana: WebviewWindow) -> bool {
    widget::fijado(el_suyo(&ventana))
}

/// Deja el widget siempre por encima, o lo devuelve al escritorio.
#[tauri::command(async)]
pub fn fijar_widget(
    aplicacion: AppHandle,
    ventana: WebviewWindow,
    fijado: bool,
) -> Result<(), String> {
    widget::fijar(&aplicacion, el_suyo(&ventana), fijado)
}

/// Los nombres de las ventanas de los widgets abiertos.
#[tauri::command(async)]
pub fn consultar_widget(aplicacion: AppHandle) -> Vec<String> {
    widget::nombres_abiertos(&aplicacion)
}

/// Abre todos los widgets y los pone delante, para que se vean aunque la ventana principal los
/// tape.
#[tauri::command(async)]
pub fn mostrar_widget(aplicacion: AppHandle) {
    widget::traer_todos(&aplicacion);
}

/// Quita el widget que lo pide o, desde la ventana principal, todos. La aplicación y la sesión
/// siguen en marcha.
#[tauri::command(async)]
pub fn quitar_widget(aplicacion: AppHandle, ventana: WebviewWindow) {
    match widget::numero(ventana.label()) {
        Some(id) => widget::quitar(&aplicacion, id),
        None => widget::quitar_todos(&aplicacion),
    }
}

/// El widget avisa de que se ha pulsado. Ver `Estado::widget_delante`.
#[tauri::command]
pub fn usar_widget(estado: State<'_, Estado>) {
    estado.widget_delante();
}

/// Un monitor, para dibujarlo. Va en píxeles, como lo coloca Windows.
#[derive(Debug, Serialize)]
pub struct VistaMonitor {
    id: String,
    principal: bool,
    x: i32,
    y: i32,
    ancho: i32,
    alto: i32,
}

/// Dónde aparece un widget y entre qué monitores se puede elegir.
#[derive(Debug, Serialize)]
pub struct VistaLugar {
    cuadro: Cuadro,
    /// El elegido, aunque no esté conectado. Vacío: el principal.
    monitor: Option<String>,
    monitores: Vec<VistaMonitor>,
}

#[tauri::command(async)]
pub fn consultar_lugar_widget(estado: State<'_, Estado>, id: i64) -> Result<VistaLugar, String> {
    let lugar = estado.con_base(|base| base.lugar_widget(id))?;
    let monitores = sistema::monitores()
        .into_iter()
        .map(|monitor| VistaMonitor {
            id: monitor.id,
            principal: monitor.principal,
            x: monitor.area.x,
            y: monitor.area.y,
            ancho: monitor.area.ancho,
            alto: monitor.area.alto,
        })
        .collect();
    Ok(VistaLugar {
        cuadro: lugar.cuadro,
        monitor: lugar.monitor,
        monitores,
    })
}

/// Elige dónde aparece y lo lleva allí.
#[tauri::command(async)]
pub fn elegir_lugar_widget(
    aplicacion: AppHandle,
    id: i64,
    cuadro: Cuadro,
    monitor: Option<String>,
) -> Result<(), String> {
    widget::elegir_lugar(&aplicacion, id, cuadro, monitor.as_deref())
}
