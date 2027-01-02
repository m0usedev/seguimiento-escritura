//! Punto de entrada de la aplicación.

// En la versión instalada no se abre una consola junto al programa.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bandeja;
mod colocacion;
mod estado;
mod noticia;
mod ordenes;
mod principal;
mod sesion_en_marcha;
mod textos;
mod ventana_logros;
mod vista;
mod widget;

use std::process;
use std::thread;
use std::time::Duration;

use tauri::{App, AppHandle, DeviceEventFilter, Manager, RunEvent};

use crate::estado::Estado;
use crate::ordenes::{
    aplicaciones, campos, copias, etiquetas, papelera, plantillas, preferencias, proyectos, sesion,
};

fn main() {
    let aplicacion = tauri::Builder::default()
        // Si ya está abierta, la segunda se cierra y la primera enseña su ventana.
        .plugin(tauri_plugin_single_instance::init(|aplicacion, _, _| {
            principal::abrir(aplicacion);
        }))
        .plugin(tauri_plugin_dialog::init())
        // Tauri registra el teclado y el ratón al arrancar. «Always» significa «descarta
        // siempre esos avisos»: los desconecta. El teclado solo se escucha en sesión.
        .device_event_filter(DeviceEventFilter::Always)
        .invoke_handler(tauri::generate_handler![
            sesion::consultar_sesion,
            sesion::iniciar_sesion,
            sesion::iniciar_a_mano,
            sesion::iniciar_objetivo,
            sesion::pausar_sesion,
            sesion::seguir_sesion,
            sesion::ofuscar_sesion,
            sesion::mostrar_logros,
            sesion::abrir_resumen,
            sesion::confirmar_fin,
            sesion::cerrar_resumen,
            sesion::anotar_motivo,
            sesion::recoger_recompensa,
            sesion::consultar_ficha,
            sesion::consultar_detalle,
            sesion::listar_historial,
            sesion::editar_sesion,
            sesion::abrir_principal,
            sesion::abrir_inicio,
            sesion::editar,
            sesion::recoger_edicion,
            ordenes::widget::objetivos_del_widget,
            ordenes::widget::elementos_para_elegir,
            ordenes::widget::elegir_elementos_del_widget,
            ordenes::widget::medir_widget,
            ordenes::widget::consultar_fijado,
            ordenes::widget::fijar_widget,
            ordenes::widget::consultar_widget,
            ordenes::widget::mostrar_widget,
            ordenes::widget::quitar_widget,
            ordenes::widget::usar_widget,
            ordenes::widget::consultar_lugar_widget,
            ordenes::widget::elegir_lugar_widget,
            ordenes::arranque::consultar_arranque,
            ordenes::arranque::cambiar_arranque,
            ordenes::logros::listar_logros,
            ordenes::logros::consultar_rachas,
            ordenes::logros::recoger_logros,
            ordenes::logros::medir_logros,
            ordenes::logros::cerrar_logros,
            plantillas::listar_plantillas,
            plantillas::guardar_plantilla,
            plantillas::elegir_plantilla,
            plantillas::guardar_general,
            plantillas::anadir_plantilla,
            plantillas::listar_sonidos,
            plantillas::probar_sonido,
            campos::listar_campos,
            campos::crear_campo,
            campos::editar_campo,
            etiquetas::listar_etiquetas,
            etiquetas::crear_etiqueta,
            etiquetas::editar_etiqueta,
            ordenes::objetivos::listar_objetivos,
            ordenes::objetivos::objetivos_de_sesion,
            ordenes::objetivos::probar_objetivo,
            ordenes::objetivos::guardar_objetivo,
            ordenes::objetivos::archivar_objetivo,
            ordenes::objetivos::elegir_datos_del_widget,
            ordenes::objetivos::quitar_plazos,
            ordenes::objetivos::calendario_objetivo,
            ordenes::objetivos::calendario_de_todos,
            ordenes::objetivos::mover_dia,
            ordenes::objetivos::mover_objetivo,
            ordenes::objetivos::quitar_del_dia,
            ordenes::objetivos::devolver_al_dia,
            ordenes::objetivos::deshacer_dias,
            ordenes::objetivos::marcar_libres,
            ordenes::objetivos::listar_compartidas,
            ordenes::objetivos::marcar_compartida,
            ordenes::panel::consultar_filtros,
            ordenes::panel::guardar_filtros,
            ordenes::panel::listar_calendarios,
            ordenes::panel::dias_de_calendario,
            ordenes::panel::totales_de_calendario,
            ordenes::panel::guardar_calendario,
            ordenes::panel::cambiar_vista_de_calendario,
            ordenes::panel::cambiar_tamano_de_calendario,
            ordenes::panel::ordenar_calendarios,
            ordenes::panel::borrar_calendario,
            ordenes::panel::recuperar_calendario,
            ordenes::graficas::consultar_fechas,
            ordenes::graficas::guardar_fechas,
            ordenes::graficas::listar_graficas,
            ordenes::graficas::serie_de_grafica,
            ordenes::graficas::guardar_grafica,
            ordenes::graficas::cambiar_tamano_de_grafica,
            ordenes::graficas::ordenar_graficas,
            ordenes::graficas::borrar_grafica,
            ordenes::graficas::recuperar_grafica,
            ordenes::panel::detalle_de_dias,
            papelera::listar_papelera,
            papelera::borrar,
            papelera::recuperar,
            papelera::eliminar,
            papelera::vaciar_papelera,
            proyectos::listar_proyectos,
            proyectos::crear_proyecto,
            proyectos::editar_proyecto,
            proyectos::archivar_proyecto,
            proyectos::elegir_proyecto,
            proyectos::anadir_a_mano,
            aplicaciones::listar_aplicaciones,
            aplicaciones::listar_programas_abiertos,
            aplicaciones::anadir_aplicacion,
            aplicaciones::cambiar_papel,
            aplicaciones::quitar_aplicacion,
            aplicaciones::consultar_guardar_programas,
            aplicaciones::cambiar_guardar_programas,
            aplicaciones::consultar_guardar_webs,
            aplicaciones::cambiar_guardar_webs,
            copias::consultar_copias,
            copias::copiar_ahora,
            copias::cambiar_carpeta_copias,
            preferencias::consultar_preferencias,
            preferencias::guardar_preferencias,
        ])
        .setup(|aplicacion| {
            bandeja::crear(aplicacion)?;
            abrir_datos(aplicacion)?;
            mostrar_widget(aplicacion.handle());

            let copia = aplicacion.handle().clone();
            sistema::al_cambiar_el_escritorio(move |cambio| widget::atender_cambio(&copia, cambio));

            // En otro hilo, para no retrasar la apertura.
            let copia = aplicacion.handle().clone();
            thread::spawn(move || copia.state::<Estado>().mantenimiento());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("no se pudo iniciar la aplicación");

    aplicacion.run(|_, suceso| match suceso {
        // Solo en desarrollo: si una versión nueva de Tauri volviera a conectar el
        // teclado al arrancar, el programa se cierra aquí y se ve enseguida.
        RunEvent::Ready => debug_assert!(
            !sistema::teclado_conectado(),
            "el teclado no puede estar conectado sin sesión"
        ),
        // Al cerrarse la última ventana, Tauri quiere salir. Sin código de salida no lo
        // ha pedido el usuario, así que la aplicación sigue en la bandeja.
        RunEvent::ExitRequested {
            code: None, api, ..
        } => api.prevent_exit(),
        _ => {}
    });
}

/// Abre los datos y arranca el hilo de la sesión. Si no se puede, lo explica y cierra:
/// sin datos no hay nada que hacer.
fn abrir_datos(aplicacion: &App) -> tauri::Result<()> {
    let carpeta = aplicacion.path().app_data_dir()?;
    let resultado = Estado::abrir(&carpeta).and_then(|(estado, mensajes)| {
        aplicacion.manage(estado);
        sesion_en_marcha::arrancar(aplicacion.handle(), mensajes)
    });
    if let Err(error) = resultado {
        cerrar_con_error(textos::NO_SE_PUEDE_ABRIR, &error);
    }
    Ok(())
}

/// Muestra el widget al arrancar.
///
/// Tras un cierre brusco, el motor web anterior puede tardar un poco en soltar su carpeta
/// y rechazar al nuevo, así que se intenta durante unos segundos.
fn mostrar_widget(aplicacion: &AppHandle) {
    let mut resultado = widget::crear(aplicacion);
    for _ in 0..10 {
        if resultado.is_ok() {
            return;
        }
        thread::sleep(Duration::from_millis(300));
        resultado = widget::crear(aplicacion);
    }
    if let Err(error) = resultado {
        cerrar_con_error(textos::NO_SE_PUEDE_MOSTRAR, &error);
    }
}

/// Explica un error que impide usar la aplicación y la cierra. El «!» indica que no vuelve.
fn cerrar_con_error(que_ha_pasado: &str, error: &str) -> ! {
    sistema::mostrar_error(textos::APLICACION, &format!("{que_ha_pasado}\n\n{error}"));
    process::exit(1);
}
