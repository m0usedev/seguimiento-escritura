//! Órdenes de las gráficas del panel y de su filtro de fechas.

use datos::graficas::{Fechas, FichaGrafica, Grafica};
use datos::panel::Filtros;
use datos::series_de_grafica::{Elemento, Serie};
use nucleo::Dia;
use tauri::State;

use crate::estado::{ahora, Estado};

/// Las fechas que se dejaron puestas la última vez.
#[tauri::command(async)]
pub fn consultar_fechas(estado: State<'_, Estado>) -> Result<Fechas, String> {
    estado.con_base(|base| base.fechas_del_panel())
}

#[tauri::command(async)]
pub fn guardar_fechas(estado: State<'_, Estado>, fechas: Fechas) -> Result<(), String> {
    estado.con_base(|base| base.guardar_fechas_del_panel(&fechas, ahora()))
}

#[tauri::command(async)]
pub fn listar_graficas(estado: State<'_, Estado>) -> Result<Vec<Grafica>, String> {
    estado.con_base(|base| base.graficas())
}

/// Lo que pinta una gráfica. Vale también para una que se está cambiando y todavía no se ha
/// guardado. Los días elegidos en un calendario mandan sobre las fechas.
#[tauri::command(async)]
pub fn serie_de_grafica(
    estado: State<'_, Estado>,
    ficha: FichaGrafica,
    filtros: Filtros,
    fechas: Fechas,
    dias: Vec<Dia>,
) -> Result<Serie, String> {
    estado.con_base(|base| base.serie_de_grafica(&ficha, &filtros, &fechas, &dias, ahora()))
}

/// Las sesiones que hay detrás de una barra, de un punto o de una fila de una gráfica.
#[tauri::command(async)]
pub fn elemento_de_grafica(
    estado: State<'_, Estado>,
    ficha: FichaGrafica,
    filtros: Filtros,
    fechas: Fechas,
    dias: Vec<Dia>,
    clave: Option<String>,
) -> Result<Elemento, String> {
    let clave = clave.as_deref();
    estado
        .con_base(|base| base.elemento_de_grafica(&ficha, &filtros, &fechas, &dias, clave, ahora()))
}

/// Crea una gráfica o cambia la que se indique. Devuelve su número.
#[tauri::command(async)]
pub fn guardar_grafica(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaGrafica,
) -> Result<i64, String> {
    estado.con_base(|base| base.guardar_grafica(id, &ficha))
}
