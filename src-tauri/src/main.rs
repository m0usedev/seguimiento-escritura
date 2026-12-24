//! Punto de entrada de la aplicación.

// En la versión instalada no se abre una consola junto al programa.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bandeja;
mod estado;
mod ordenes;
mod principal;
mod textos;
mod widget;

use std::process;
use std::thread;
use std::time::Duration;

use tauri::{App, AppHandle, DeviceEventFilter, Manager, RunEvent};

use crate::estado::Estado;
use crate::ordenes::{aplicaciones, copias, proyectos, sesion};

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
            sesion::finalizar_sesion,
            sesion::abrir_principal,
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
            copias::consultar_copias,
            copias::copiar_ahora,
            copias::cambiar_carpeta_copias,
        ])
        .setup(|aplicacion| {
            aplicacion.manage(abrir_datos(aplicacion)?);
            bandeja::crear(aplicacion)?;
            mostrar_widget(aplicacion.handle());

            let copia = aplicacion.handle().clone();
            sistema::al_reiniciarse_el_explorador(move || widget::recuperar(&copia));

            // En otro hilo, para no retrasar la apertura.
            let copia = aplicacion.handle().clone();
            thread::spawn(move || copia.state::<Estado>().copia_diaria());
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

/// Abre los datos. Sin ellos no hay nada que hacer: si falla, lo explica y cierra.
fn abrir_datos(aplicacion: &App) -> tauri::Result<Estado> {
    let carpeta = aplicacion.path().app_data_dir()?;
    Ok(Estado::abrir(&carpeta)
        .unwrap_or_else(|error| cerrar_con_error(textos::NO_SE_PUEDE_ABRIR, &error)))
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
