//! Órdenes de los objetivos, sus días libres y sus sesiones de dos días.

use datos::objetivos::{Compartida, DiaDeObjetivo, FichaObjetivo, MesDeObjetivo, VistaObjetivo};
use datos::traslados::Vuelta;
use nucleo::{Dia, Situacion};
use tauri::State;

use crate::estado::{ahora, Estado};

/// Todos los objetivos, con su plan y cómo van hoy.
#[tauri::command(async)]
pub fn listar_objetivos(estado: State<'_, Estado>) -> Result<Vec<VistaObjetivo>, String> {
    estado.con_base(|base| base.objetivos(ahora()))
}

/// Cómo quedaría un objetivo con lo rellenado, sin guardar nada.
#[tauri::command(async)]
pub fn probar_objetivo(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaObjetivo,
) -> Result<Situacion, String> {
    estado.con_base(|base| base.probar_objetivo(id, &ficha, ahora()))
}

/// Crea un objetivo o cambia el que se indique.
#[tauri::command(async)]
pub fn guardar_objetivo(
    estado: State<'_, Estado>,
    id: Option<i64>,
    ficha: FichaObjetivo,
) -> Result<(), String> {
    estado.con_base(|base| base.guardar_objetivo(id, &ficha, ahora()))?;
    Ok(())
}

#[tauri::command(async)]
pub fn archivar_objetivo(
    estado: State<'_, Estado>,
    id: i64,
    archivado: bool,
) -> Result<(), String> {
    estado.con_base(|base| base.archivar_objetivo(id, archivado))
}

/// Le quita los plazos, para seguir después de que se agoten.
#[tauri::command(async)]
pub fn quitar_plazos(estado: State<'_, Estado>, id: i64) -> Result<(), String> {
    estado.con_base(|base| base.quitar_plazos(id))
}

/// Los días del mes de esa fecha, con lo hecho en cada uno y si es libre.
#[tauri::command(async)]
pub fn calendario_objetivo(
    estado: State<'_, Estado>,
    id: i64,
    mes: Dia,
) -> Result<Vec<DiaDeObjetivo>, String> {
    estado.con_base(|base| base.calendario_de_objetivo(id, mes, ahora()))
}

/// Los días de ese mes en todos los objetivos en marcha.
#[tauri::command(async)]
pub fn calendario_de_todos(
    estado: State<'_, Estado>,
    mes: Dia,
) -> Result<Vec<MesDeObjetivo>, String> {
    estado.con_base(|base| base.calendario_de_todos(mes, ahora()))
}

/// Cambia un día por otro en un objetivo o, sin indicar cuál, en todos. Devuelve lo que había,
/// para `deshacer_dias`.
#[tauri::command(async)]
pub fn mover_dia(
    estado: State<'_, Estado>,
    objetivo: Option<i64>,
    uno: Dia,
    otro: Dia,
) -> Result<Vuelta, String> {
    estado.con_base(|base| base.mover_dia(objetivo, uno, otro, ahora()))
}

/// Lleva un objetivo de un día a otro. Si ya estaba allí, se suman.
#[tauri::command(async)]
pub fn mover_objetivo(
    estado: State<'_, Estado>,
    objetivo: i64,
    uno: Dia,
    otro: Dia,
) -> Result<Vuelta, String> {
    estado.con_base(|base| base.mover_objetivo(objetivo, uno, otro, ahora()))
}

/// Quita un objetivo de un día, con lo que se haya hecho en él.
#[tauri::command(async)]
pub fn quitar_del_dia(
    estado: State<'_, Estado>,
    objetivo: i64,
    dia: Dia,
) -> Result<Vuelta, String> {
    estado.con_base(|base| base.quitar_del_dia(objetivo, dia))
}

/// Devuelve a un día lo que se había quitado de él o llevado a otro.
#[tauri::command(async)]
pub fn devolver_al_dia(
    estado: State<'_, Estado>,
    objetivo: i64,
    dia: Dia,
) -> Result<Vuelta, String> {
    estado.con_base(|base| base.devolver_al_dia(objetivo, dia))
}

/// Deshace uno de los cambios anteriores.
#[tauri::command(async)]
pub fn deshacer_dias(estado: State<'_, Estado>, vuelta: Vuelta) -> Result<(), String> {
    estado.con_base(|base| base.deshacer_dias(&vuelta))
}

/// Marca unos días como libres, o deja de marcarlos. Sin objetivo, para todos.
#[tauri::command(async)]
pub fn marcar_libres(
    estado: State<'_, Estado>,
    objetivo: Option<i64>,
    desde: Dia,
    hasta: Dia,
    libre: bool,
) -> Result<(), String> {
    estado.con_base(|base| base.marcar_libres(objetivo, desde, hasta, libre))
}

/// Las sesiones que pasan de un periodo a otro, de un objetivo o de todos.
#[tauri::command(async)]
pub fn listar_compartidas(
    estado: State<'_, Estado>,
    objetivo: Option<i64>,
    sesion: Option<i64>,
) -> Result<Vec<Compartida>, String> {
    estado.con_base(|base| base.compartidas(objetivo, sesion))
}

/// Hace que una sesión de dos días cuente también en el segundo, o que deje de contar.
#[tauri::command(async)]
pub fn marcar_compartida(
    estado: State<'_, Estado>,
    objetivo: i64,
    sesion: i64,
    dia: Dia,
    cuenta: bool,
) -> Result<(), String> {
    estado.con_base(|base| base.marcar_compartida(objetivo, sesion, dia, cuenta))
}
