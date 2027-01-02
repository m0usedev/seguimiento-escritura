//! Órdenes de las gráficas del panel y de su filtro de fechas.

use datos::graficas::{Fechas, FichaGrafica, Grafica};
use datos::panel::Filtros;
use datos::series_de_grafica::Serie;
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

/// Crea una gráfica o cambia la que se indique. Devuelve su número.
#[tauri::command(async)]
pub fn guardar_grafica(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaGrafica,
) -> Result<i64, String> {
    estado.con_base(|base| base.guardar_grafica(id, &ficha))
}

#[tauri::command(async)]
pub fn cambiar_tamano_de_grafica(
    estado: State<'_, Estado>,
    id: i64,
    ancho: i64,
    alto: i64,
) -> Result<(), String> {
    estado.con_base(|base| base.cambiar_tamano_de_grafica(id, ancho, alto))
}

#[tauri::command(async)]
pub fn ordenar_graficas(estado: State<'_, Estado>, ids: Vec<i64>) -> Result<(), String> {
    estado.con_base(|base| base.ordenar_graficas(&ids))
}

#[tauri::command(async)]
pub fn borrar_grafica(estado: State<'_, Estado>, id: i64) -> Result<(), String> {
    estado.con_base(|base| base.borrar_grafica(id, ahora()))
}

/// Deshace el borrado anterior.
#[tauri::command(async)]
pub fn recuperar_grafica(estado: State<'_, Estado>, id: i64) -> Result<(), String> {
    estado.con_base(|base| base.recuperar_grafica(id))
}
