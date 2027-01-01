//! La ventana de los logros: unas tarjetas en una esquina de la pantalla, por encima de todo.
//!
//! Se crea al saltar el primero y se destruye al irse el último, así que el resto del tiempo no
//! gasta nada. Nunca recibe el foco, ni al pulsarla: si lo hiciera, la sesión se pausaría.
//!
//! Los logros esperan en una cola hasta que la página los recoge. Así no se pierde ninguno,
//! aunque llegue mientras la ventana se abre o se cierra.

use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use datos::logros::Logro;
use serde::Serialize;
use sistema::Monitor;
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

use crate::colocacion::MARGEN;
use crate::estado::Estado;
use crate::textos;
use crate::widget::MOTOR;

/// Nombre interno de la ventana. Los permisos de `capabilities/logros.json` lo usan.
const NOMBRE: &str = "logros";

/// Nombre del aviso de que hay logros nuevos que recoger.
const AVISO_LOGROS: &str = "logros";

/// Lo que mide de ancho al 100 %. Es el mismo que en `logros.css`.
const ANCHO: f64 = 300.0;

/// Lo que se espera entre una mirada y otra a que se vaya la ventana anterior, y cuántas veces.
const ENTRE_MIRADAS: Duration = Duration::from_millis(50);
const MIRADAS: u32 = 40;

/// Un logro, como lo recibe la página.
#[derive(Debug, Clone, Serialize)]
pub struct Tarjeta {
    /// Distinto en cada una, para no confundirlas.
    numero: u64,
    #[serde(flatten)]
    logro: Logro,
    suena: bool,
    /// Los datos de la sesión están ofuscados: se dice qué se ha logrado, pero no cuánto.
    sin_cifras: bool,
}

struct Cola {
    tarjetas: Vec<Tarjeta>,
    /// Cuántas ha habido desde que se abrió la aplicación.
    numero: u64,
    /// Si la ventana está abierta, abriéndose o cerrándose.
    abierta: bool,
    /// En el que se estaba escribiendo al abrirla. No cambia mientras siga abierta.
    monitor: Option<Monitor>,
}

static COLA: Mutex<Cola> = Mutex::new(Cola {
    tarjetas: Vec::new(),
    numero: 0,
    abierta: false,
    monitor: None,
});

/// Enseña unos logros conseguidos a la vez. Si `suenan`, lo hace solo el primero.
pub fn ensenar(aplicacion: &AppHandle, logros: Vec<Logro>, suenan: bool, sin_cifras: bool) {
    let hay_que_abrir = con_cola(|cola| {
        for (posicion, logro) in logros.into_iter().enumerate() {
            cola.numero += 1;
            cola.tarjetas.push(Tarjeta {
                numero: cola.numero,
                logro,
                suena: suenan && posicion == 0,
                sin_cifras,
            });
        }
        let estaba_abierta = cola.abierta;
        cola.abierta = true;
        !estaba_abierta
    });
    if hay_que_abrir {
        abrir(aplicacion);
    } else {
        // Si se está abriendo no lo oye, pero al cargar recoge lo que haya.
        let _ = aplicacion.emit_to(NOMBRE, AVISO_LOGROS, ());
    }
}

/// Las tarjetas que esperan. Solo se pueden recoger una vez.
pub fn recoger() -> Vec<Tarjeta> {
    con_cola(|cola| std::mem::take(&mut cola.tarjetas))
}

/// La página dice cuánto ocupan de alto sus tarjetas, al 100 %. La ventana mide justo eso, para
/// no tapar lo de alrededor, y se enseña si aún no se veía.
pub fn medir(aplicacion: &AppHandle, alto: f64) -> Result<(), String> {
    let Some(ventana) = aplicacion.get_webview_window(NOMBRE) else {
        return Ok(());
    };
    if !alto.is_finite() || alto <= 0.0 {
        return Ok(());
    }
    colocar(aplicacion, &ventana, alto)?;
    ventana.show().map_err(|error| error.to_string())
}

/// La página se ha quedado sin tarjetas y se cierra. Si mientras tanto ha llegado otra, no, y
/// devuelve «falso» para que la recoja.
pub fn cerrar(aplicacion: &AppHandle) -> Result<bool, String> {
    if con_cola(|cola| !cola.tarjetas.is_empty()) {
        return Ok(false);
    }
    if let Some(ventana) = aplicacion.get_webview_window(NOMBRE) {
        ventana.destroy().map_err(|error| error.to_string())?;
    }
    Ok(true)
}

/// Crea la ventana, oculta hasta que la página diga cuánto mide.
fn abrir(aplicacion: &AppHandle) {
    // En otro hilo, porque lo pide el de la sesión y no debe esperar a las ventanas.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        if let Err(error) = crear(&aplicacion) {
            eprintln!("no se pudieron enseñar los logros: {error}");
            // Ya están guardados: solo se dejan de enseñar estos.
            con_cola(|cola| {
                cola.tarjetas.clear();
                cola.abierta = false;
            });
        }
    });
}

fn crear(aplicacion: &AppHandle) -> Result<(), String> {
    // La anterior puede estar terminando de irse, y no puede haber dos con el mismo nombre.
    for _ in 0..MIRADAS {
        if aplicacion.get_webview_window(NOMBRE).is_none() {
            break;
        }
        thread::sleep(ENTRE_MIRADAS);
    }
    con_cola(|cola| cola.monitor = sistema::monitor_en_uso());

    let zoom = zoom(aplicacion);
    // Con «#logros» la interfaz sabe qué ventana es. Va en los archivos del widget.
    let pagina = WebviewUrl::App("index.html#logros".into());
    let ventana = WebviewWindowBuilder::new(aplicacion, NOMBRE, pagina)
        .title(textos::APLICACION)
        .additional_browser_args(MOTOR)
        .inner_size(ANCHO * zoom, ANCHO * zoom)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .transparent(true)
        .skip_taskbar(true)
        .focusable(false)
        .focused(false)
        .visible(false)
        .build()
        .map_err(|error| error.to_string())?;

    let copia = aplicacion.clone();
    ventana.on_window_event(move |suceso| {
        if let WindowEvent::Destroyed = suceso {
            // Lo que haya llegado mientras se cerraba necesita otra ventana.
            let quedan = con_cola(|cola| {
                cola.abierta = !cola.tarjetas.is_empty();
                cola.abierta
            });
            if quedan {
                abrir(&copia);
            }
        }
    });
    ventana.set_zoom(zoom).map_err(|error| error.to_string())
}

/// Pone la ventana en su esquina, por encima de todas, sin quitarle el foco a nadie.
fn colocar(aplicacion: &AppHandle, ventana: &WebviewWindow, alto: f64) -> Result<(), String> {
    let Some(monitor) = con_cola(|cola| cola.monitor.clone()) else {
        return Ok(());
    };
    let en_pixeles = |medida: f64| (medida * monitor.escala).round() as i32;
    let zoom = zoom(aplicacion);
    let margen = en_pixeles(MARGEN);
    let tamano = (
        en_pixeles(ANCHO * zoom),
        en_pixeles(alto * zoom).min(monitor.libre.alto - 2 * margen),
    );
    let esquina = aplicacion.state::<Estado>().preferencias().esquina_logros;
    let (x, y) = monitor.libre.arrimar(tamano, margen, esquina.lados());
    let identificador = ventana.hwnd().map_err(|error| error.to_string())?.0 as isize;
    let zona = nucleo::Rectangulo {
        x,
        y,
        ancho: tamano.0,
        alto: tamano.1,
    };
    // Dos veces: al pasar a un monitor con otra escala, Windows le cambia el tamaño.
    sistema::poner_delante_en(identificador, zona)?;
    sistema::poner_delante_en(identificador, zona)
}

/// El del widget, donde 1 es el tamaño normal.
fn zoom(aplicacion: &AppHandle) -> f64 {
    aplicacion.state::<Estado>().preferencias().zoom_widget as f64 / 100.0
}

/// Lee o cambia la cola. Nadie la retiene mientras habla con una ventana.
fn con_cola<T>(accion: impl FnOnce(&mut Cola) -> T) -> T {
    accion(&mut COLA.lock().unwrap_or_else(PoisonError::into_inner))
}
