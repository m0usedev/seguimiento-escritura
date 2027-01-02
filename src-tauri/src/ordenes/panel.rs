//! Órdenes del panel: sus filtros, las tarjetas, los calendarios y lo hecho en unos días.

use datos::calendarios::{Calendario, FichaCalendario, VistaCalendario};
use datos::panel::{DetalleDeDias, DiaDeCalendario, Filtros};
use datos::tarjetas::Tarjeta;
use datos::totales::Totales;
use nucleo::Dia;
use tauri::State;

use crate::estado::{ahora, Estado};

/// Los filtros que se dejaron puestos la última vez.
#[tauri::command(async)]
pub fn consultar_filtros(estado: State<'_, Estado>) -> Result<Filtros, String> {
    estado.con_base(|base| base.filtros_del_panel())
}

#[tauri::command(async)]
pub fn guardar_filtros(estado: State<'_, Estado>, filtros: Filtros) -> Result<(), String> {
    estado.con_base(|base| base.guardar_filtros_del_panel(&filtros))
}

#[tauri::command(async)]
pub fn listar_calendarios(estado: State<'_, Estado>) -> Result<Vec<Calendario>, String> {
    estado.con_base(|base| base.calendarios())
}

/// Los días de un calendario, con su nivel. Vale también para uno que se está cambiando y
/// todavía no se ha guardado.
#[tauri::command(async)]
pub fn dias_de_calendario(
    estado: State<'_, Estado>,
    ficha: FichaCalendario,
    filtros: Filtros,
    desde: Dia,
    hasta: Dia,
) -> Result<Vec<DiaDeCalendario>, String> {
    estado.con_base(|base| base.dias_de_calendario(&ficha, &filtros, (desde, hasta), ahora()))
}

/// Los datos que enseña un calendario junto a sus días.
#[tauri::command(async)]
pub fn totales_de_calendario(
    estado: State<'_, Estado>,
    ficha: FichaCalendario,
    filtros: Filtros,
    desde: Dia,
    hasta: Dia,
) -> Result<Totales, String> {
    estado.con_base(|base| base.totales_de_calendario(&ficha, &filtros, (desde, hasta)))
}

/// Crea un calendario o cambia el que se indique. Devuelve su número.
#[tauri::command(async)]
pub fn guardar_calendario(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaCalendario,
) -> Result<i64, String> {
    estado.con_base(|base| base.guardar_calendario(id, &ficha))
}

#[tauri::command(async)]
pub fn cambiar_vista_de_calendario(
    estado: State<'_, Estado>,
    id: i64,
    vista: VistaCalendario,
) -> Result<(), String> {
    estado.con_base(|base| base.cambiar_vista_de_calendario(id, vista))
}

/// Cambia el tamaño de un calendario o de una gráfica, al estirar su tarjeta.
#[tauri::command(async)]
pub fn cambiar_tamano_de_tarjeta(
    estado: State<'_, Estado>,
    tarjeta: Tarjeta,
    ancho: i64,
    alto: i64,
) -> Result<(), String> {
    estado.con_base(|base| base.cambiar_tamano_de_tarjeta(tarjeta, ancho, alto))
}

#[tauri::command(async)]
pub fn ordenar_tarjetas(estado: State<'_, Estado>, tarjetas: Vec<Tarjeta>) -> Result<(), String> {
    estado.con_base(|base| base.ordenar_tarjetas(&tarjetas))
}

#[tauri::command(async)]
pub fn borrar_tarjeta(estado: State<'_, Estado>, tarjeta: Tarjeta) -> Result<(), String> {
    estado.con_base(|base| base.borrar_tarjeta(tarjeta, ahora()))
}

/// Deshace el borrado anterior.
#[tauri::command(async)]
pub fn recuperar_tarjeta(estado: State<'_, Estado>, tarjeta: Tarjeta) -> Result<(), String> {
    estado.con_base(|base| base.recuperar_tarjeta(tarjeta))
}

/// Lo hecho en los días elegidos y sus sesiones.
#[tauri::command(async)]
pub fn detalle_de_dias(
    estado: State<'_, Estado>,
    filtros: Filtros,
    dias: Vec<Dia>,
) -> Result<DetalleDeDias, String> {
    estado.con_base(|base| base.detalle_de_dias(&filtros, &dias))
}
