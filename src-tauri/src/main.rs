//! Punto de entrada de la aplicación.

// En la versión instalada no se abre una consola junto al programa.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bandeja;
mod estado;
mod ordenes;
mod textos;
mod widget;

use tauri::{DeviceEventFilter, RunEvent};

fn main() {
    let aplicacion = tauri::Builder::default()
        // Tauri registra el teclado y el ratón al arrancar. «Always» significa «descarta
        // siempre esos avisos»: los desconecta. El teclado solo se escucha en sesión.
        .device_event_filter(DeviceEventFilter::Always)
        .manage(estado::Estado::nuevo())
        .invoke_handler(tauri::generate_handler![
            ordenes::consultar_sesion,
            ordenes::iniciar_sesion,
            ordenes::finalizar_sesion,
        ])
        .setup(|aplicacion| {
            bandeja::crear(aplicacion)?;
            widget::crear(aplicacion.handle())?;
            let copia = aplicacion.handle().clone();
            sistema::al_reiniciarse_el_explorador(move || widget::recuperar(&copia));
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
