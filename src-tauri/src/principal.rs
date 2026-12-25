//! La ventana principal: la sesión, el historial, los proyectos y los ajustes.

use std::thread;

use datos::ajustes::Tema;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Theme, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

use crate::estado::Estado;
use crate::sesion_en_marcha::Encargo;
use crate::textos;

/// Nombre interno de la ventana. Los permisos de `capabilities/principal.json` lo usan.
const NOMBRE: &str = "principal";

/// Nombre del aviso que pide a la ventana que vuelva al primer apartado.
const AVISO_INICIO: &str = "ir_al_inicio";

/// Lo que mide como poco, al 100 %.
const ANCHO_MINIMO: f64 = 600.0;
const ALTO_MINIMO: f64 = 440.0;

/// Abre la ventana por su primer apartado, aunque estuviera abierta en otro.
pub fn abrir_por_el_inicio(aplicacion: &AppHandle) {
    // Falla si está cerrada. Entonces no hace falta: siempre empieza por ahí.
    let _ = aplicacion.emit(AVISO_INICIO, ());
    abrir(aplicacion);
}

/// Abre la ventana o, si ya está abierta, la trae delante.
///
/// Al cerrarla se destruye, y con ella la memoria que usaba.
pub fn abrir(aplicacion: &AppHandle) {
    if let Some(ventana) = aplicacion.get_webview_window(NOMBRE) {
        let _ = ventana.unminimize();
        let _ = ventana.set_focus();
        return;
    }
    // En otro hilo: crear una ventana desde el menú de la bandeja bloquearía Tauri.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        // La interfaz mira lo que hay tras «#» para saber qué ventana es. Ya compilada, esta
        // ventana va en su propia carpeta, para que el widget no cargue nada suyo.
        let direccion = if tauri::is_dev() {
            "index.html#principal"
        } else {
            "principal/index.html#principal"
        };
        let pagina = WebviewUrl::App(direccion.into());
        let resultado = WebviewWindowBuilder::new(&aplicacion, NOMBRE, pagina)
            .title(textos::APLICACION)
            .inner_size(960.0, 680.0)
            .min_inner_size(ANCHO_MINIMO, ALTO_MINIMO)
            .center()
            .build();
        match resultado {
            Ok(ventana) => {
                avisar_si_falla(aplicar_aspecto(&aplicacion));
                ventana.on_window_event(move |suceso| match suceso {
                    WindowEvent::Destroyed => cerrar_resumen(&aplicacion),
                    // Al cambiar el tema de Windows, la barra de título cambia con él.
                    WindowEvent::ThemeChanged(_) => {
                        avisar_si_falla(aplicar_aspecto(&aplicacion));
                    }
                    _ => {}
                });
            }
            Err(error) => eprintln!("no se pudo abrir la ventana principal: {error}"),
        }
    });
}

/// Pone a la ventana el zoom elegido y el tema en su barra de título. El resto de los
/// colores los cambia la interfaz.
pub fn aplicar_aspecto(aplicacion: &AppHandle) -> Result<(), String> {
    let Some(ventana) = aplicacion.get_webview_window(NOMBRE) else {
        return Ok(());
    };
    let preferencias = aplicacion.state::<Estado>().preferencias();
    let oscura = match preferencias.tema_principal {
        Tema::Claro => false,
        Tema::Oscuro => true,
        Tema::Sistema => ventana.theme().is_ok_and(|tema| tema == Theme::Dark),
    };
    let identificador = ventana.hwnd().map_err(|error| error.to_string())?;
    sistema::oscurecer_barra_de_titulo(identificador.0 as isize, oscura)?;
    poner_zoom(&ventana, preferencias.zoom_principal as f64 / 100.0)
        .map_err(|error| error.to_string())
}

/// Cambia el zoom y, con él, lo que la ventana mide como poco, para que todo siga cabiendo.
fn poner_zoom(ventana: &WebviewWindow, zoom: f64) -> tauri::Result<()> {
    ventana.set_zoom(zoom)?;
    let mut minimo = LogicalSize::new(ANCHO_MINIMO * zoom, ALTO_MINIMO * zoom);
    // En una pantalla pequeña, el mínimo no puede ser mayor que ella.
    if let Some(monitor) = ventana.current_monitor()? {
        let pantalla = monitor.size().to_logical::<f64>(monitor.scale_factor());
        minimo.width = minimo.width.min(pantalla.width * 0.95);
        minimo.height = minimo.height.min(pantalla.height * 0.85);
    }
    ventana.set_min_size(Some(minimo))?;

    let actual = ventana
        .inner_size()?
        .to_logical::<f64>(ventana.scale_factor()?);
    let pequena = actual.width < minimo.width || actual.height < minimo.height;
    if pequena && !ventana.is_maximized()? && !ventana.is_minimized()? {
        ventana.set_size(LogicalSize::new(
            actual.width.max(minimo.width),
            actual.height.max(minimo.height),
        ))?;
    }
    Ok(())
}

/// Un fallo de aspecto no impide usar la ventana: solo se anota.
fn avisar_si_falla(resultado: Result<(), String>) {
    if let Err(error) = resultado {
        eprintln!("{error}");
    }
}

/// Al cerrar la ventana se cierra también el resumen. Su sesión ya estaba guardada.
///
/// Lo hace en otro hilo porque el de la sesión puede necesitar este para terminar.
fn cerrar_resumen(aplicacion: &AppHandle) {
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        let cerrado = aplicacion
            .state::<Estado>()
            .encargar(Encargo::CerrarResumen(None));
        if let Err(error) = cerrado {
            eprintln!("no se pudo cerrar el resumen: {error}");
        }
    });
}
