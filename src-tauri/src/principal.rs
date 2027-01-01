//! La ventana principal: la sesión, el historial, los proyectos y los ajustes.

use std::sync::atomic::{AtomicI64, Ordering};
use std::thread;

use datos::ajustes::Tema;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Theme, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

use crate::estado::Estado;
use crate::sesion_en_marcha::Encargo;
use crate::textos;
use crate::widget::MOTOR;

/// Nombre interno de la ventana. Los permisos de `capabilities/principal.json` lo usan.
const NOMBRE: &str = "principal";

/// Nombre del aviso que pide a la ventana que vuelva al primer apartado.
const AVISO_INICIO: &str = "ir_al_inicio";

/// Nombre del aviso que le pide que recoja la plantilla que hay que editar.
const AVISO_EDITAR: &str = "editar";

/// El zoom con el que se calculó el tamaño mínimo que tiene puesto la ventana.
static ZOOM_DEL_MINIMO: AtomicI64 = AtomicI64::new(100);

/// Lo que mide como poco, al 100 %.
const ANCHO_MINIMO: f64 = 600.0;
const ALTO_MINIMO: f64 = 440.0;

/// Lo que mide al abrirse, si cabe: los objetivos y su calendario entran uno al lado del otro.
const ANCHO: f64 = 1200.0;
const ALTO: f64 = 840.0;

/// Abre la ventana por su primer apartado, aunque estuviera abierta en otro.
pub fn abrir_por_el_inicio(aplicacion: &AppHandle) {
    // Falla si está cerrada. Entonces no hace falta: siempre empieza por ahí.
    let _ = aplicacion.emit(AVISO_INICIO, ());
    abrir(aplicacion);
}

/// Abre la ventana para editar lo que se ha dejado apuntado en `Estado`.
pub fn abrir_para_editar(aplicacion: &AppHandle) {
    // Falla si está cerrada. Entonces no hace falta: la recoge al abrirse.
    let _ = aplicacion.emit(AVISO_EDITAR, ());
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
        let (ancho, alto) = tamano_inicial(&aplicacion);
        let resultado = WebviewWindowBuilder::new(&aplicacion, NOMBRE, pagina)
            .title(textos::APLICACION)
            .additional_browser_args(MOTOR)
            .inner_size(ancho, alto)
            .min_inner_size(ANCHO_MINIMO, ALTO_MINIMO)
            .center()
            .build();
        match resultado {
            Ok(ventana) => {
                ZOOM_DEL_MINIMO.store(100, Ordering::Relaxed);
                avisar_si_falla(aplicar_aspecto(&aplicacion));
                // Si se está usando otro programa, Windows la abriría detrás.
                let _ = ventana.set_focus();
                ventana.on_window_event(move |suceso| match suceso {
                    WindowEvent::Destroyed => cerrar_resumen(&aplicacion),
                    // Puede haber dejado de ocupar toda la pantalla.
                    WindowEvent::Resized(_) => avisar_si_falla(ajustar_minimo(&aplicacion)),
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

/// Lo que mide la ventana al abrirse. En una pantalla pequeña se queda dentro, sin contar la
/// barra de tareas y dejando sitio para la barra de título.
fn tamano_inicial(aplicacion: &AppHandle) -> (f64, f64) {
    // Sin saber cómo es la pantalla, se usa la medida normal.
    let Ok(Some(monitor)) = aplicacion.primary_monitor() else {
        return (ANCHO, ALTO);
    };
    let libre = monitor
        .work_area()
        .size
        .to_logical::<f64>(monitor.scale_factor());
    (
        ANCHO.min(libre.width * 0.95).max(ANCHO_MINIMO),
        ALTO.min(libre.height * 0.9).max(ALTO_MINIMO),
    )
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
    ventana
        .set_zoom(preferencias.zoom_principal as f64 / 100.0)
        .map_err(|error| error.to_string())?;
    ajustar_minimo(aplicacion)
}

/// Ajusta lo que la ventana mide como poco al zoom elegido, para que todo siga cabiendo.
///
/// Cambiar el mínimo saca a la ventana de la pantalla completa. Por eso solo se hace cuando
/// el zoom es otro, y si ocupa toda la pantalla se espera a que deje de ocuparla.
fn ajustar_minimo(aplicacion: &AppHandle) -> Result<(), String> {
    let Some(ventana) = aplicacion.get_webview_window(NOMBRE) else {
        return Ok(());
    };
    let zoom = aplicacion.state::<Estado>().preferencias().zoom_principal;
    if zoom == ZOOM_DEL_MINIMO.load(Ordering::Relaxed) {
        return Ok(());
    }
    poner_minimo(&ventana, zoom).map_err(|error| error.to_string())
}

fn poner_minimo(ventana: &WebviewWindow, zoom: i64) -> tauri::Result<()> {
    if ventana.is_maximized()? || ventana.is_minimized()? {
        return Ok(());
    }
    // Antes que nada: cambiar el tamaño provoca otro aviso, que ya no debe hacer nada.
    ZOOM_DEL_MINIMO.store(zoom, Ordering::Relaxed);

    let veces = zoom as f64 / 100.0;
    let mut minimo = LogicalSize::new(ANCHO_MINIMO * veces, ALTO_MINIMO * veces);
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
    if actual.width < minimo.width || actual.height < minimo.height {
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
