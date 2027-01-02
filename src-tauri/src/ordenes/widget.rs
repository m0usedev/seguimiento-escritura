//! Órdenes de la ventana del widget: qué enseña, la chincheta, mostrarlo, quitarlo,
//! dónde aparece y avisar de que se usa.

use datos::objetivos::VistaDelWidget;
use datos::pizarra::{Opcion, Pizarra};
use datos::widgets::{Cuadro, Elegible, Elemento};
use serde::Serialize;
use tauri::{AppHandle, State};

use crate::estado::{ahora, Estado};
use crate::ordenes::objetivos::avisar;
use crate::widget;

/// Los objetivos que enseña, en su orden y con cómo van hoy, y dónde va el calendario.
#[tauri::command(async)]
pub fn objetivos_del_widget(estado: State<'_, Estado>) -> Result<VistaDelWidget, String> {
    estado.con_base(|base| base.vista_del_widget(ahora()))
}

/// El calendario y los objetivos en marcha, con cuáles enseña.
#[tauri::command(async)]
pub fn elementos_para_elegir(estado: State<'_, Estado>) -> Result<Vec<Elegible>, String> {
    estado.con_base(|base| base.elementos_para_elegir())
}

/// Elige qué enseña y en qué orden.
#[tauri::command(async)]
pub fn elegir_elementos_del_widget(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    elementos: Vec<Elemento>,
) -> Result<(), String> {
    estado.con_base(|base| base.elegir_elementos_del_widget(&elementos))?;
    avisar(&aplicacion);
    Ok(())
}

/// El único widget que hay de momento. Lo crea la migración 009.
const WIDGET: i64 = 1;

/// Las pestañas del widget, con todo lo que tienen puesto.
#[tauri::command(async)]
pub fn consultar_pizarra(estado: State<'_, Estado>) -> Result<Pizarra, String> {
    estado.con_base(|base| base.pizarra(WIDGET))
}

/// Cambia la pizarra entera por otra, también los paneles que ahora están ocultos.
#[tauri::command(async)]
pub fn guardar_pizarra(
    aplicacion: AppHandle,
    estado: State<'_, Estado>,
    pizarra: Pizarra,
) -> Result<(), String> {
    estado.con_base(|base| base.guardar_pizarra(WIDGET, &pizarra))?;
    avisar(&aplicacion);
    Ok(())
}

/// Lo que se puede poner en la pizarra.
#[tauri::command(async)]
pub fn opciones_de_la_pizarra(estado: State<'_, Estado>) -> Result<Vec<Opcion>, String> {
    estado.con_base(|base| base.opciones_de_la_pizarra())
}

/// La página dice cuánto ocupa de alto, para que su ventana mida lo mismo.
#[tauri::command(async)]
pub fn medir_widget(aplicacion: AppHandle, alto: f64) -> Result<(), String> {
    widget::medir(&aplicacion, alto)
}

/// Si el widget está siempre por encima de las demás ventanas.
#[tauri::command(async)]
pub fn consultar_fijado() -> bool {
    widget::fijado()
}

/// Deja el widget siempre por encima, o lo devuelve al escritorio.
#[tauri::command(async)]
pub fn fijar_widget(aplicacion: AppHandle, fijado: bool) -> Result<(), String> {
    widget::fijar(&aplicacion, fijado)
}

/// Si el widget está abierto.
#[tauri::command(async)]
pub fn consultar_widget(aplicacion: AppHandle) -> bool {
    widget::abierto(&aplicacion)
}

/// Abre el widget y lo pone delante, para que se vea aunque la ventana principal lo tape.
#[tauri::command(async)]
pub fn mostrar_widget(aplicacion: AppHandle) {
    widget::traer(&aplicacion);
}

/// Quita el widget. La aplicación y la sesión siguen en marcha.
#[tauri::command(async)]
pub fn quitar_widget(aplicacion: AppHandle) {
    widget::quitar(&aplicacion);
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

/// Dónde aparece el widget y entre qué monitores se puede elegir.
#[derive(Debug, Serialize)]
pub struct VistaLugar {
    cuadro: Cuadro,
    /// El elegido, aunque no esté conectado. Vacío: el principal.
    monitor: Option<String>,
    monitores: Vec<VistaMonitor>,
}

#[tauri::command(async)]
pub fn consultar_lugar_widget(estado: State<'_, Estado>) -> Result<VistaLugar, String> {
    let lugar = estado.con_base(|base| base.lugar_widget())?;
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
    cuadro: Cuadro,
    monitor: Option<String>,
) -> Result<(), String> {
    widget::elegir_lugar(&aplicacion, cuadro, monitor.as_deref())
}

#[cfg(test)]
mod pruebas {
    use datos::graficas::Periodo;
    use datos::pizarra::{Contenido, Panel};
    use tauri::ipc::{InvokeResponseBody, IpcResponse};

    /// Lo que usa la interfaz: si cambia aquí, tiene que cambiar allí.
    #[test]
    fn la_interfaz_recibe_cada_panel_con_su_tipo_y_sus_datos() {
        let panel = Panel {
            contenido: Contenido::Grafica {
                grafica: 4,
                periodo: Periodo::EsteAnio,
            },
            oculto: false,
        };
        // Lo convierte Tauri, como cuando responde a una orden
        let InvokeResponseBody::Json(texto) = panel.body().unwrap() else {
            panic!("tiene que ser JSON");
        };
        assert_eq!(
            texto,
            r#"{"tipo":"grafica","grafica":4,"periodo":"este_anio","oculto":false}"#
        );
        let leer = |texto: &str| -> Panel {
            InvokeResponseBody::Json(texto.into())
                .deserialize()
                .unwrap()
        };
        assert_eq!(leer(&texto), panel);
        // Al poner uno nuevo no hace falta decir que se ve
        let nuevo = leer(r#"{"tipo":"cifras_hoy"}"#);
        assert_eq!(
            (nuevo.contenido, nuevo.oculto),
            (Contenido::CifrasHoy, false)
        );
    }
}
