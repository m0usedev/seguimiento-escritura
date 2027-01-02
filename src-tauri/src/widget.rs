//! La ventana del widget: pequeña, sin marco y pegada al escritorio. Dentro tiene una pizarra
//! con pestañas. Su ancho se elige, y su alto es el de la pestaña que se ve.
//!
//! Al usarla pasa delante de las demás y vuelve al escritorio cuando se pulsa otra ventana.
//! Con la chincheta puesta se queda siempre delante.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use datos::widgets::Cuadro;
use sistema::Cambio;
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

use crate::estado::Estado;
use crate::{colocacion, principal, textos};

/// Nombre interno de la ventana. Los permisos de `capabilities/widget.json` lo usan.
const NOMBRE: &str = "widget";

/// Nombre del aviso de que el widget se ha abierto o se ha quitado.
const AVISO_WIDGET: &str = "widget";

/// El aviso de que se quiere editar lo que enseña.
const AVISO_EDITAR: &str = "editar_widget";

/// Nombre del aviso de que hay otros monitores, para el dibujo de los ajustes.
const AVISO_MONITORES: &str = "monitores";

/// Lo que se le pide al motor web. Tiene que ser igual en todas las ventanas.
///
/// Lo primero es lo que Tauri pone si no se le dice nada. Lo segundo hace que compartan
/// proceso y que dibujen sin la tarjeta gráfica: así gastan mucha menos memoria, y lo que se
/// mueve aquí es tan pequeño que va igual de fluido.
pub const MOTOR: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
    --autoplay-policy=no-user-gesture-required --process-per-site --disable-gpu";

/// Si el usuario quiere ver el widget. Hace falta para saber si hay que recuperarlo
/// cuando Windows lo destruye al reiniciarse el Explorador.
static SE_QUIERE_VER: AtomicBool = AtomicBool::new(true);

/// Si la chincheta está puesta.
static FIJADO: AtomicBool = AtomicBool::new(false);

/// Si el widget está dando una noticia. Se queda delante, tenga o no el foco, hasta que se
/// va a otra ventana.
static LLAMANDO: AtomicBool = AtomicBool::new(false);

/// Si el widget estaba quitado y ha vuelto solo para dar una noticia. Después se quita.
static SOLO_NOTICIA: AtomicBool = AtomicBool::new(false);

/// Si los ajustes han pedido editar lo que enseña y la página aún no lo ha recogido.
static EDITAR: AtomicBool = AtomicBool::new(false);

/// Lo que tarda en irse de la pantalla. Un poco más que su animación, en `widget.css`.
const HASTA_OCULTARLO: Duration = Duration::from_millis(300);

/// Lo que se espera después, ya oculto, para que acabe de sonar el botón pulsado.
const HASTA_DESTRUIRLO: Duration = Duration::from_millis(300);

/// Cuánto se queda delante una noticia si Windows no le da el foco al widget.
const DELANTE_SIN_FOCO: Duration = Duration::from_secs(10);

/// El único widget que hay de momento. Lo crea la migración 009.
pub const NUMERO: i64 = 1;

/// Lo que mide la ventana al 100 %.
#[derive(Clone, Copy, PartialEq)]
struct Medida {
    /// El elegido para la pizarra. Se lee de la base de datos al crear la ventana.
    ancho: f64,
    /// Empieza con lo que ocupa la sesión, y después es lo que diga la página, que depende de lo
    /// que haya en la pestaña.
    alto: f64,
}

static MEDIDA: Mutex<Medida> = Mutex::new(Medida {
    ancho: 280.0,
    alto: 260.0,
});

/// Crea el widget oculto, lo ancla al escritorio y después lo muestra.
pub fn crear(aplicacion: &AppHandle) -> Result<(), String> {
    let (fijado, elegido) = aplicacion
        .state::<Estado>()
        .con_base(|base| Ok((base.widget_fijado()?, base.pizarra(NUMERO)?.ancho)))?;
    FIJADO.store(fijado, Ordering::Relaxed);
    con_medida(|medida| medida.ancho = elegido as f64);

    let (ancho, alto) = medidas(aplicacion);
    let ventana = WebviewWindowBuilder::new(aplicacion, NOMBRE, WebviewUrl::default())
        .title(textos::APLICACION)
        .additional_browser_args(MOTOR)
        .inner_size(ancho, alto)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        // El fondo lo pinta la página, para que pueda aparecer y desaparecer poco a poco.
        .transparent(true)
        .skip_taskbar(true)
        // Sin foco hasta que esté en su sitio: al aparecer no debe quitárselo a nadie.
        .focusable(false)
        .visible(false)
        .build()
        .map_err(|error| error.to_string())?;
    aplicar_zoom(aplicacion)?;
    anclar(&ventana)?;
    // Falla si no hay ninguna ventana que lo oiga, que no es un problema.
    let _ = aplicacion.emit(AVISO_WIDGET, true);

    let copia = ventana.clone();
    ventana.on_window_event(move |suceso| {
        if let WindowEvent::Destroyed = suceso {
            let _ = copia.app_handle().emit(AVISO_WIDGET, false);
        }
        if let WindowEvent::Focused(con_foco) = suceso {
            // Se ha ido a otra ventana: la noticia ya está vista.
            if !con_foco && !en_uso(copia.app_handle()) {
                LLAMANDO.store(false, Ordering::Relaxed);
            }
            if let Err(error) = ordenar(&copia) {
                eprintln!("{error}");
            }
        }
    });
    Ok(())
}

/// Ancla la ventana al escritorio, la muestra y la deja a la altura que le toca.
fn anclar(ventana: &WebviewWindow) -> Result<(), String> {
    sistema::anclar_al_escritorio(identificador(ventana)?)?;
    ventana.show().map_err(|error| error.to_string())?;
    ordenar(ventana)?;
    // Desde ahora, pulsar en el widget le da el foco, como a cualquier ventana.
    ventana
        .set_focusable(true)
        .map_err(|error| error.to_string())
}

/// Pone la ventana delante si se está usando, tiene la chincheta o está llamando; si no,
/// detrás.
fn ordenar(ventana: &WebviewWindow) -> Result<(), String> {
    let identificador = identificador(ventana)?;
    let llamando = LLAMANDO.load(Ordering::Relaxed);
    if fijado() || llamando || sistema::esta_en_uso(identificador) {
        sistema::traer_delante(identificador)
    } else {
        sistema::enviar_al_fondo(identificador)
    }
}

/// Agranda o encoge el widget según el zoom elegido: la ventana y lo que hay dentro. Después
/// lo coloca, porque al crecer puede salirse de la pantalla o separarse de su esquina.
pub fn aplicar_zoom(aplicacion: &AppHandle) -> Result<(), String> {
    let Some(ventana) = aplicacion.get_webview_window(NOMBRE) else {
        return Ok(());
    };
    ventana
        .set_zoom(zoom(aplicacion))
        .map_err(|error| error.to_string())?;
    colocar(aplicacion, &ventana)
}

/// La página dice cuánto ocupa de alto, al 100 %. La ventana cambia con ella sin despegarse de
/// su sitio.
pub fn medir(aplicacion: &AppHandle, alto: f64) -> Result<(), String> {
    if !alto.is_finite() || alto <= 0.0 {
        return Ok(());
    }
    cambiar_medida(aplicacion, |medida| medida.alto = alto)
}

/// Le pone el ancho elegido para la pizarra. El alto lo dirá después la página, cuando se haya
/// recolocado lo de dentro.
pub fn ensanchar(aplicacion: &AppHandle, ancho: i64) -> Result<(), String> {
    cambiar_medida(aplicacion, |medida| medida.ancho = ancho as f64)
}

/// Cambia lo que mide y, si de verdad es otra cosa, ajusta la ventana.
fn cambiar_medida(aplicacion: &AppHandle, cambio: impl FnOnce(&mut Medida)) -> Result<(), String> {
    let distinta = con_medida(|medida| {
        let antes = *medida;
        cambio(medida);
        *medida != antes
    });
    if !distinta {
        return Ok(());
    }
    match aplicacion.get_webview_window(NOMBRE) {
        Some(ventana) => colocar(aplicacion, &ventana),
        None => Ok(()),
    }
}

/// Pone la ventana en su sitio, con el tamaño que le toca.
fn colocar(aplicacion: &AppHandle, ventana: &WebviewWindow) -> Result<(), String> {
    colocacion::colocar(aplicacion, ventana, || medidas(aplicacion))
}

/// Lo que ocupa la ventana en una pantalla al 100 %, con el zoom elegido.
fn medidas(aplicacion: &AppHandle) -> (f64, f64) {
    let zoom = zoom(aplicacion);
    let Medida { ancho, alto } = con_medida(|medida| *medida);
    (ancho * zoom, alto * zoom)
}

/// Lee o cambia lo que mide. Nadie la retiene mientras habla con una ventana.
fn con_medida<T>(accion: impl FnOnce(&mut Medida) -> T) -> T {
    accion(&mut MEDIDA.lock().unwrap_or_else(PoisonError::into_inner))
}

/// Elige en qué parte de qué monitor aparece, y lo lleva allí si está abierto.
pub fn elegir_lugar(
    aplicacion: &AppHandle,
    cuadro: Cuadro,
    monitor: Option<&str>,
) -> Result<(), String> {
    let ventana = aplicacion.get_webview_window(NOMBRE);
    colocacion::elegir(aplicacion, ventana.as_ref(), cuadro, monitor)?;
    aplicar_zoom(aplicacion)
}

/// Atiende lo que cambia en el escritorio.
pub fn atender_cambio(aplicacion: &AppHandle, cambio: Cambio) {
    let resultado = match cambio {
        Cambio::Explorador => recuperar(aplicacion),
        Cambio::Monitores => {
            // Falla si no hay ninguna ventana que lo oiga, que no es un problema.
            let _ = aplicacion.emit(AVISO_MONITORES, ());
            aplicar_zoom(aplicacion)
        }
        Cambio::VentanaMovida(movida) => match aplicacion.get_webview_window(NOMBRE) {
            Some(ventana) if identificador(&ventana) == Ok(movida) => {
                colocacion::recordar(aplicacion, &ventana)
            }
            // Se ha movido la ventana principal.
            _ => Ok(()),
        },
    };
    if let Err(error) = resultado {
        eprintln!("no se pudo colocar el widget: {error}");
    }
}

/// El zoom elegido para el widget, donde 1 es el tamaño normal.
fn zoom(aplicacion: &AppHandle) -> f64 {
    aplicacion.state::<Estado>().preferencias().zoom_widget as f64 / 100.0
}

/// El número con el que Windows conoce la ventana.
fn identificador(ventana: &WebviewWindow) -> Result<isize, String> {
    let ventana = ventana.hwnd().map_err(|error| error.to_string())?;
    // «as isize» lo convierte en un número corriente.
    Ok(ventana.0 as isize)
}

/// Si el widget está abierto, aunque lo tapen otras ventanas. Mientras se va, ya no cuenta.
pub fn abierto(aplicacion: &AppHandle) -> bool {
    SE_QUIERE_VER.load(Ordering::Relaxed) && aplicacion.get_webview_window(NOMBRE).is_some()
}

/// Abre el widget. Si se estaba yendo, vuelve a aparecer.
fn mostrar(aplicacion: &AppHandle) -> Result<(), String> {
    SE_QUIERE_VER.store(true, Ordering::Relaxed);
    let Some(ventana) = aplicacion.get_webview_window(NOMBRE) else {
        return crear(aplicacion);
    };
    ventana.show().map_err(|error| error.to_string())?;
    let _ = aplicacion.emit(AVISO_WIDGET, true);
    Ok(())
}

/// Al empezar una sesión, la enseña donde se lleva. Si el widget tiene su panel y está quitado,
/// vuelve, sin quitarle el foco a nadie. Si no lo tiene, se lleva en la ventana principal.
pub fn ensenar_sesion(aplicacion: &AppHandle) -> Result<(), String> {
    let pizarra = aplicacion
        .state::<Estado>()
        .con_base(|base| base.pizarra(NUMERO))?;
    if !pizarra.tiene_sesion() {
        principal::abrir(aplicacion);
    } else if !abierto(aplicacion) {
        mostrar(aplicacion)?;
    }
    Ok(())
}

/// Si la chincheta está puesta.
pub fn fijado() -> bool {
    FIJADO.load(Ordering::Relaxed)
}

/// Pone o quita la chincheta y lo recuerda para la próxima vez.
pub fn fijar(aplicacion: &AppHandle, fijado: bool) -> Result<(), String> {
    aplicacion
        .state::<Estado>()
        .con_base(|base| base.fijar_widget(fijado))?;
    FIJADO.store(fijado, Ordering::Relaxed);
    if fijado {
        // Ponerle la chincheta es pedir que se quede.
        SOLO_NOTICIA.store(false, Ordering::Relaxed);
    }
    match aplicacion.get_webview_window(NOMBRE) {
        Some(ventana) => ordenar(&ventana),
        None => Ok(()),
    }
}

/// Trae el widget delante y le da el foco. Si estaba oculto, lo muestra.
pub fn traer(aplicacion: &AppHandle) {
    // En otro hilo: crear una ventana desde la bandeja bloquearía Tauri.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        let resultado = mostrar(&aplicacion).and_then(|()| {
            let Some(ventana) = aplicacion.get_webview_window(NOMBRE) else {
                return Ok(());
            };
            // Al recibir el foco, `ordenar` la pone delante. Windows puede negarse a dárselo
            // si se está usando otro programa: entonces, al menos, que se vea.
            ventana.set_focus().map_err(|error| error.to_string())?;
            aplicacion.state::<Estado>().widget_delante();
            ordenar(&ventana)
        });
        if let Err(error) = resultado {
            eprintln!("no se pudo traer el widget: {error}");
        }
    });
}

/// Trae el widget y le pide que se ponga a editar. Si no estaba abierto, la página lo pregunta
/// en cuanto carga, porque el aviso se habría perdido.
pub fn traer_para_editar(aplicacion: &AppHandle) {
    EDITAR.store(true, Ordering::Relaxed);
    traer(aplicacion);
    if let Err(error) = aplicacion.emit_to(NOMBRE, AVISO_EDITAR, ()) {
        eprintln!("no se pudo avisar al widget: {error}");
    }
}

/// Si se ha pedido editarlo. Solo se puede recoger una vez.
pub fn recoger_edicion() -> bool {
    EDITAR.swap(false, Ordering::Relaxed)
}

/// Trae el widget para dar una noticia y lo deja delante hasta que se va a otra ventana.
pub fn llamar(aplicacion: &AppHandle) {
    LLAMANDO.store(true, Ordering::Relaxed);
    if !abierto(aplicacion) {
        SOLO_NOTICIA.store(true, Ordering::Relaxed);
    }
    traer(aplicacion);
    // Si Windows no le da el foco, tampoco avisa de que se pierde. Para que no se quede
    // delante para siempre, se mira una sola vez pasado un rato.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        thread::sleep(DELANTE_SIN_FOCO);
        if !en_uso(&aplicacion) {
            dejar_de_llamar(&aplicacion);
        }
    });
}

/// Ya se ha elegido si seguir o finalizar. Si el widget estaba quitado, se vuelve a quitar.
pub fn terminar_noticia(aplicacion: &AppHandle) {
    if !SOLO_NOTICIA.load(Ordering::Relaxed) {
        dejar_de_llamar(aplicacion);
        return;
    }
    quitar(aplicacion);
}

/// Devuelve el widget a su sitio, salvo que se esté usando o tenga la chincheta.
pub fn dejar_de_llamar(aplicacion: &AppHandle) {
    LLAMANDO.store(false, Ordering::Relaxed);
    // En otro hilo, porque lo pide el de la sesión y no debe esperar a las ventanas.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        let resultado = aplicacion
            .get_webview_window(NOMBRE)
            .map_or(Ok(()), |ventana| ordenar(&ventana));
        if let Err(error) = resultado {
            eprintln!("{error}");
        }
    });
}

/// Si el widget está abierto y tiene el foco.
fn en_uso(aplicacion: &AppHandle) -> bool {
    aplicacion
        .get_webview_window(NOMBRE)
        .and_then(|ventana| identificador(&ventana).ok())
        .is_some_and(sistema::esta_en_uso)
}

/// Quita el widget. Primero desaparece y después se destruye, para liberar su memoria.
pub fn quitar(aplicacion: &AppHandle) {
    SE_QUIERE_VER.store(false, Ordering::Relaxed);
    SOLO_NOTICIA.store(false, Ordering::Relaxed);
    LLAMANDO.store(false, Ordering::Relaxed);
    let Some(ventana) = aplicacion.get_webview_window(NOMBRE) else {
        return;
    };
    // El propio widget también lo oye, y empieza a desaparecer.
    let _ = aplicacion.emit(AVISO_WIDGET, false);
    thread::spawn(move || {
        // Si entre medias se vuelve a pedir, se queda.
        thread::sleep(HASTA_OCULTARLO);
        if SE_QUIERE_VER.load(Ordering::Relaxed) {
            return;
        }
        let _ = ventana.hide();
        thread::sleep(HASTA_DESTRUIRLO);
        if !SE_QUIERE_VER.load(Ordering::Relaxed) {
            let _ = ventana.destroy();
        }
    });
}

/// Quita el widget si está abierto o lo crea si no.
pub fn mostrar_u_ocultar(aplicacion: &AppHandle) {
    if abierto(aplicacion) {
        quitar(aplicacion);
    } else {
        // En otro hilo: crear una ventana desde el menú de la bandeja bloquearía Tauri.
        let aplicacion = aplicacion.clone();
        thread::spawn(move || {
            if let Err(error) = mostrar(&aplicacion) {
                eprintln!("no se pudo mostrar el widget: {error}");
            }
        });
    }
}

/// Devuelve el widget a su sitio cuando el Explorador se ha reiniciado.
fn recuperar(aplicacion: &AppHandle) -> Result<(), String> {
    if !SE_QUIERE_VER.load(Ordering::Relaxed) {
        return Ok(());
    }
    match aplicacion.get_webview_window(NOMBRE) {
        Some(ventana) => anclar(&ventana),
        None => crear(aplicacion),
    }
}
