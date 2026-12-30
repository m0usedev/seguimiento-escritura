//! Las ventanas de los widgets: pequeñas, sin marco y pegadas al escritorio.
//!
//! Está el de la sesión y los de objetivos que se hayan creado. Cada uno tiene su número, que
//! es el de la base de datos, y su ventana. Al usar uno pasa delante de las demás ventanas y
//! vuelve al escritorio cuando se pulsa otra. Con la chincheta puesta se queda siempre delante.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use datos::widgets::{Cuadro, DE_SESION};
use sistema::Cambio;
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

use crate::colocacion::{self, Abierto};
use crate::estado::Estado;
use crate::textos;

/// Nombre interno de la ventana del de la sesión. Los demás llevan detrás su número, como
/// «widget-3». Los permisos de `capabilities/widget.json` los usan.
const NOMBRE: &str = "widget";

/// Nombre del aviso de que se ha abierto o se ha quitado alguno. Lleva los que quedan abiertos.
const AVISO_WIDGET: &str = "widget";

/// Nombre del aviso de que hay otros monitores, para el dibujo de los ajustes.
const AVISO_MONITORES: &str = "monitores";

/// Lo que se le pide al motor web. Tiene que ser igual en todas las ventanas.
///
/// Lo primero es lo que Tauri pone si no se le dice nada. Lo segundo hace que todas compartan
/// proceso y que dibujen sin la tarjeta gráfica: así tres widgets gastan menos memoria que
/// antes uno, y lo que se mueve aquí es tan pequeño que va igual de fluido.
pub const MOTOR: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
    --autoplay-policy=no-user-gesture-required --process-per-site --disable-gpu";

/// Lo que se recuerda de un widget mientras la aplicación está abierta.
#[derive(Clone, Copy)]
struct Recordado {
    /// Si el usuario quiere verlo. Hace falta para saber si hay que recuperarlo cuando
    /// Windows lo destruye al reiniciarse el Explorador.
    se_quiere_ver: bool,
    /// Si la chincheta está puesta.
    fijado: bool,
    /// Lo que mide de alto al 100 %. En los de objetivos depende de sus barras.
    alto: f64,
}

/// Los widgets que hay, por su número. El de la sesión es el primero.
static WIDGETS: Mutex<BTreeMap<i64, Recordado>> = Mutex::new(BTreeMap::new());

/// Si el widget de la sesión está dando una noticia. Se queda delante, tenga o no el foco,
/// hasta que se va a otra ventana.
static LLAMANDO: AtomicBool = AtomicBool::new(false);

/// Si el widget de la sesión estaba quitado y ha vuelto solo para dar una noticia. Después se
/// quita.
static SOLO_NOTICIA: AtomicBool = AtomicBool::new(false);

/// Lo que tarda en irse de la pantalla. Un poco más que su animación, en `widget.css`.
const HASTA_OCULTARLO: Duration = Duration::from_millis(300);

/// Lo que se espera después, ya oculto, para que acabe de sonar el botón pulsado.
const HASTA_DESTRUIRLO: Duration = Duration::from_millis(300);

/// Cuánto se queda delante una noticia si Windows no le da el foco al widget.
const DELANTE_SIN_FOCO: Duration = Duration::from_secs(10);

/// Lo que miden al 100 %. Los de objetivos crecen cuando su página dice cuánto ocupa.
const ANCHO: f64 = 280.0;
const ALTO: f64 = 216.0;
const CABECERA: f64 = 44.0;
const BARRA: f64 = 83.0;

// --- Qué widgets hay ---

/// El nombre de la ventana de un widget.
fn nombre(id: i64) -> String {
    if id == DE_SESION {
        NOMBRE.into()
    } else {
        format!("{NOMBRE}-{id}")
    }
}

/// El número del widget de una ventana. Vacío si es la principal.
pub fn numero(ventana: &str) -> Option<i64> {
    match ventana.strip_prefix(NOMBRE)? {
        "" => Some(DE_SESION),
        resto => resto.strip_prefix('-')?.parse().ok(),
    }
}

fn ventana_de(aplicacion: &AppHandle, id: i64) -> Option<WebviewWindow> {
    aplicacion.get_webview_window(&nombre(id))
}

/// Lee o cambia lo que se recuerda. Nadie lo retiene mientras habla con una ventana.
fn con_widgets<T>(accion: impl FnOnce(&mut BTreeMap<i64, Recordado>) -> T) -> T {
    accion(&mut WIDGETS.lock().unwrap_or_else(PoisonError::into_inner))
}

fn recordado(id: i64) -> Option<Recordado> {
    con_widgets(|widgets| widgets.get(&id).copied())
}

/// Cambia lo que se recuerda de un widget, si sigue existiendo.
fn cambiar(id: i64, cambio: impl FnOnce(&mut Recordado)) {
    con_widgets(|widgets| {
        if let Some(widget) = widgets.get_mut(&id) {
            cambio(widget);
        }
    });
}

/// Los números de todos, primero el de la sesión.
fn todos() -> Vec<i64> {
    con_widgets(|widgets| widgets.keys().copied().collect())
}

/// Empieza a recordar un widget que está en la base de datos.
fn recordar(id: i64, fijado: bool, barras: usize) {
    let nuevo = Recordado {
        se_quiere_ver: true,
        fijado,
        alto: if id == DE_SESION {
            ALTO
        } else {
            // Un cálculo para empezar, hasta que la página diga lo que ocupa de verdad.
            CABECERA + BARRA * barras.max(1) as f64
        },
    };
    con_widgets(|widgets| widgets.insert(id, nuevo));
}

/// Si un widget está abierto, aunque lo tapen otras ventanas. Mientras se va, ya no cuenta.
fn esta_abierto(aplicacion: &AppHandle, id: i64) -> bool {
    recordado(id).is_some_and(|widget| widget.se_quiere_ver) && ventana_de(aplicacion, id).is_some()
}

/// Si el widget de la sesión está abierto.
pub fn abierto(aplicacion: &AppHandle) -> bool {
    esta_abierto(aplicacion, DE_SESION)
}

/// Los números de los que están abiertos.
fn abiertos(aplicacion: &AppHandle) -> Vec<i64> {
    let mut abiertos = todos();
    abiertos.retain(|id| esta_abierto(aplicacion, *id));
    abiertos
}

/// Los nombres de las ventanas de los que están abiertos.
pub fn nombres_abiertos(aplicacion: &AppHandle) -> Vec<String> {
    abiertos(aplicacion).into_iter().map(nombre).collect()
}

/// Dice a las ventanas qué widgets quedan abiertos. El que ya no está, empieza a desaparecer.
fn avisar(aplicacion: &AppHandle) {
    // Falla si no hay ninguna ventana que lo oiga, que no es un problema.
    let _ = aplicacion.emit(AVISO_WIDGET, nombres_abiertos(aplicacion));
}

// --- Abrirlos ---

/// Lee los widgets que hay y abre el de la sesión. Los demás, con `crear_los_demas`.
pub fn crear_el_de_la_sesion(aplicacion: &AppHandle) -> Result<(), String> {
    let guardados = aplicacion
        .state::<Estado>()
        .con_base(|base| base.widgets())?;
    for widget in guardados {
        recordar(widget.id, widget.fijado, widget.objetivos.len());
    }
    crear(aplicacion, DE_SESION)
}

/// Abre los de objetivos. Si alguno falla, los demás se abren igual.
pub fn crear_los_demas(aplicacion: &AppHandle) {
    for id in todos() {
        if id != DE_SESION {
            anotar_fallo("abrir", crear(aplicacion, id));
        }
    }
}

/// Crea la ventana de un widget oculta, la ancla al escritorio y después la muestra.
fn crear(aplicacion: &AppHandle, id: i64) -> Result<(), String> {
    let zoom = zoom(aplicacion);
    let alto = recordado(id).map_or(ALTO, |widget| widget.alto);
    let nombre = nombre(id);
    // La interfaz mira lo que hay tras «#» para saber qué ventana es.
    let pagina = WebviewUrl::App(format!("index.html#{nombre}").into());
    let ventana = WebviewWindowBuilder::new(aplicacion, nombre, pagina)
        .title(textos::APLICACION)
        .additional_browser_args(MOTOR)
        .inner_size(ANCHO * zoom, alto * zoom)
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
    anclar(&ventana, id)?;
    avisar(aplicacion);

    let copia = aplicacion.clone();
    ventana.on_window_event(move |suceso| match suceso {
        WindowEvent::Destroyed => {
            avisar(&copia);
            // Los que estaban apilados con él se juntan.
            anotar_fallo("colocar", colocar(&copia));
        }
        WindowEvent::Focused(con_foco) => atender_foco(&copia, id, *con_foco),
        _ => {}
    });
    Ok(())
}

/// Ancla la ventana al escritorio, la muestra y la deja a la altura que le toca.
fn anclar(ventana: &WebviewWindow, id: i64) -> Result<(), String> {
    sistema::anclar_al_escritorio(identificador(ventana)?)?;
    ventana.show().map_err(|error| error.to_string())?;
    ordenar(ventana, id)?;
    // Desde ahora, pulsar en el widget le da el foco, como a cualquier ventana.
    ventana
        .set_focusable(true)
        .map_err(|error| error.to_string())
}

/// Abre un widget. Si se estaba yendo, vuelve a aparecer.
fn mostrar(aplicacion: &AppHandle, id: i64) -> Result<(), String> {
    cambiar(id, |widget| widget.se_quiere_ver = true);
    let Some(ventana) = ventana_de(aplicacion, id) else {
        return crear(aplicacion, id);
    };
    ventana.show().map_err(|error| error.to_string())?;
    avisar(aplicacion);
    colocar(aplicacion)
}

// --- Delante o detrás ---

/// Un widget ha recibido el foco o lo ha perdido.
fn atender_foco(aplicacion: &AppHandle, id: i64, con_foco: bool) {
    if con_foco {
        if let Some(ventana) = ventana_de(aplicacion, id) {
            anotar_fallo("ordenar", ordenar(&ventana, id));
        }
        return;
    }
    // Se ha ido a otra ventana: la noticia ya está vista.
    if !en_uso(aplicacion, DE_SESION) {
        LLAMANDO.store(false, Ordering::Relaxed);
    }
    // Todos, porque al pedir verlos pasan delante a la vez y solo uno tiene el foco.
    ordenar_todos(aplicacion);
}

fn ordenar_todos(aplicacion: &AppHandle) {
    for id in todos() {
        if let Some(ventana) = ventana_de(aplicacion, id) {
            anotar_fallo("ordenar", ordenar(&ventana, id));
        }
    }
}

/// Pone la ventana delante si se está usando, tiene la chincheta o está llamando; si no,
/// detrás.
fn ordenar(ventana: &WebviewWindow, id: i64) -> Result<(), String> {
    let identificador = identificador(ventana)?;
    let llamando = id == DE_SESION && LLAMANDO.load(Ordering::Relaxed);
    if fijado(id) || llamando || sistema::esta_en_uso(identificador) {
        sistema::traer_delante(identificador)
    } else {
        sistema::enviar_al_fondo(identificador)
    }
}

/// Si un widget tiene la chincheta puesta.
pub fn fijado(id: i64) -> bool {
    recordado(id).is_some_and(|widget| widget.fijado)
}

/// Pone o quita la chincheta y lo recuerda para la próxima vez.
pub fn fijar(aplicacion: &AppHandle, id: i64, fijado: bool) -> Result<(), String> {
    aplicacion
        .state::<Estado>()
        .con_base(|base| base.fijar_widget(id, fijado))?;
    cambiar(id, |widget| widget.fijado = fijado);
    if fijado && id == DE_SESION {
        // Ponerle la chincheta es pedir que se quede.
        SOLO_NOTICIA.store(false, Ordering::Relaxed);
    }
    match ventana_de(aplicacion, id) {
        Some(ventana) => ordenar(&ventana, id),
        None => Ok(()),
    }
}

/// Si un widget está abierto y tiene el foco.
fn en_uso(aplicacion: &AppHandle, id: i64) -> bool {
    ventana_de(aplicacion, id)
        .and_then(|ventana| identificador(&ventana).ok())
        .is_some_and(sistema::esta_en_uso)
}

/// Trae delante uno que esté abierto, primero el de la sesión. Dice si había alguno.
pub fn traer_uno(aplicacion: &AppHandle) -> bool {
    let primero = abiertos(aplicacion).first().copied();
    if let Some(id) = primero {
        traer(aplicacion, vec![id]);
    }
    primero.is_some()
}

/// Muestra unos widgets y los pone delante, con el foco en el primero.
fn traer(aplicacion: &AppHandle, cuales: Vec<i64>) {
    // En otro hilo: crear una ventana desde la bandeja bloquearía Tauri.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        for id in &cuales {
            anotar_fallo("mostrar", mostrar(&aplicacion, *id));
        }
        if let Some(primero) = cuales.first() {
            anotar_fallo("traer", dar_foco(&aplicacion, *primero));
        }
        // Los demás no tienen el foco, pero también se tienen que ver. Vuelven a su sitio
        // cuando lo pierda el primero.
        for id in cuales.iter().skip(1) {
            let ventana = ventana_de(&aplicacion, *id);
            let numero = ventana.and_then(|ventana| identificador(&ventana).ok());
            anotar_fallo("traer", numero.map_or(Ok(()), sistema::traer_delante));
        }
    });
}

/// Da el foco a un widget. Al recibirlo, `ordenar` lo pone delante. Windows puede negarse si
/// se está usando otro programa.
fn dar_foco(aplicacion: &AppHandle, id: i64) -> Result<(), String> {
    let Some(ventana) = ventana_de(aplicacion, id) else {
        return Ok(());
    };
    ventana.set_focus().map_err(|error| error.to_string())?;
    aplicacion.state::<Estado>().widget_delante();
    ordenar(&ventana, id)
}

// --- La noticia, en el de la sesión ---

/// Trae el widget para dar una noticia y lo deja delante hasta que se va a otra ventana.
pub fn llamar(aplicacion: &AppHandle) {
    LLAMANDO.store(true, Ordering::Relaxed);
    if !abierto(aplicacion) {
        SOLO_NOTICIA.store(true, Ordering::Relaxed);
    }
    traer(aplicacion, vec![DE_SESION]);
    // Si Windows no le da el foco, tampoco avisa de que se pierde. Para que no se quede
    // delante para siempre, se mira una sola vez pasado un rato.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        thread::sleep(DELANTE_SIN_FOCO);
        if !en_uso(&aplicacion, DE_SESION) {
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
    quitar(aplicacion, DE_SESION);
}

/// Devuelve el widget a su sitio, salvo que se esté usando o tenga la chincheta.
fn dejar_de_llamar(aplicacion: &AppHandle) {
    LLAMANDO.store(false, Ordering::Relaxed);
    // En otro hilo, porque lo pide el de la sesión y no debe esperar a las ventanas.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        if let Some(ventana) = ventana_de(&aplicacion, DE_SESION) {
            anotar_fallo("ordenar", ordenar(&ventana, DE_SESION));
        }
    });
}

// --- Quitarlos ---

/// Quita un widget. Primero desaparece y después se destruye, para liberar su memoria.
pub fn quitar(aplicacion: &AppHandle, id: i64) {
    cambiar(id, |widget| widget.se_quiere_ver = false);
    if id == DE_SESION {
        SOLO_NOTICIA.store(false, Ordering::Relaxed);
        LLAMANDO.store(false, Ordering::Relaxed);
    }
    let Some(ventana) = ventana_de(aplicacion, id) else {
        return;
    };
    // El propio widget también lo oye, y empieza a desaparecer.
    avisar(aplicacion);
    thread::spawn(move || {
        // Si entre medias se vuelve a pedir, se queda.
        let ha_vuelto = || recordado(id).is_some_and(|widget| widget.se_quiere_ver);
        thread::sleep(HASTA_OCULTARLO);
        if ha_vuelto() {
            return;
        }
        let _ = ventana.hide();
        thread::sleep(HASTA_DESTRUIRLO);
        if !ha_vuelto() {
            let _ = ventana.destroy();
        }
    });
}

/// Quita todos los widgets.
pub fn quitar_todos(aplicacion: &AppHandle) {
    for id in todos() {
        quitar(aplicacion, id);
    }
}

/// Muestra todos y los pone delante, para que se vean aunque los tape otra ventana.
pub fn traer_todos(aplicacion: &AppHandle) {
    traer(aplicacion, todos());
}

/// Quita todos si hay alguno abierto o, si no, los muestra.
pub fn mostrar_u_ocultar(aplicacion: &AppHandle) {
    if !abiertos(aplicacion).is_empty() {
        quitar_todos(aplicacion);
        return;
    }
    // En otro hilo: crear una ventana desde el menú de la bandeja bloquearía Tauri.
    let aplicacion = aplicacion.clone();
    thread::spawn(move || {
        for id in todos() {
            anotar_fallo("mostrar", mostrar(&aplicacion, id));
        }
    });
}

/// Abre un widget que se acaba de guardar.
pub fn estrenar(aplicacion: &AppHandle, id: i64, barras: usize) -> Result<(), String> {
    recordar(id, false, barras);
    crear(aplicacion, id)
}

/// Quita para siempre un widget que ya no está en la base de datos.
pub fn olvidar(aplicacion: &AppHandle, id: i64) {
    quitar(aplicacion, id);
    con_widgets(|widgets| widgets.remove(&id));
    colocacion::olvidar(id);
}

// --- Tamaño y sitio ---

/// Agranda o encoge los widgets según el zoom elegido: las ventanas y lo que hay dentro.
/// Después los coloca, porque al crecer pueden salirse de la pantalla o taparse.
pub fn aplicar_zoom(aplicacion: &AppHandle) -> Result<(), String> {
    let zoom = zoom(aplicacion);
    for id in todos() {
        if let Some(ventana) = ventana_de(aplicacion, id) {
            ventana.set_zoom(zoom).map_err(|error| error.to_string())?;
        }
    }
    colocar(aplicacion)
}

/// La página de un widget dice cuánto ocupa de alto, al 100 %.
pub fn medir(aplicacion: &AppHandle, id: i64, alto: f64) -> Result<(), String> {
    let antes = recordado(id).map(|widget| widget.alto);
    if !alto.is_finite() || alto <= 0.0 || antes == Some(alto) {
        return Ok(());
    }
    cambiar(id, |widget| widget.alto = alto);
    colocar(aplicacion)
}

/// Pone cada widget en su sitio.
fn colocar(aplicacion: &AppHandle) -> Result<(), String> {
    colocacion::colocar(aplicacion, || {
        let zoom = zoom(aplicacion);
        abiertos(aplicacion)
            .into_iter()
            .filter_map(|id| {
                let alto = recordado(id)?.alto;
                Some(Abierto {
                    id,
                    ventana: ventana_de(aplicacion, id)?,
                    medidas: (ANCHO * zoom, alto * zoom),
                })
            })
            .collect()
    })
}

/// Elige en qué parte de qué monitor aparece un widget, y lo lleva allí si está abierto.
pub fn elegir_lugar(
    aplicacion: &AppHandle,
    id: i64,
    cuadro: Cuadro,
    monitor: Option<&str>,
) -> Result<(), String> {
    let ventana = ventana_de(aplicacion, id);
    colocacion::elegir(aplicacion, id, ventana.as_ref(), cuadro, monitor)?;
    colocar(aplicacion)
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
        Cambio::VentanaMovida(movida) => atender_arrastre(aplicacion, movida),
    };
    anotar_fallo("colocar", resultado);
}

/// Se ha soltado una ventana después de arrastrarla. Si es un widget, se apunta dónde.
fn atender_arrastre(aplicacion: &AppHandle, movida: isize) -> Result<(), String> {
    for id in todos() {
        let Some(ventana) = ventana_de(aplicacion, id) else {
            continue;
        };
        if identificador(&ventana) == Ok(movida) {
            colocacion::recordar(aplicacion, id, &ventana)?;
            // Los que estaban apilados con él se juntan.
            return colocar(aplicacion);
        }
    }
    // Se ha movido la ventana principal.
    Ok(())
}

/// Devuelve los widgets a su sitio cuando el Explorador se ha reiniciado.
fn recuperar(aplicacion: &AppHandle) -> Result<(), String> {
    for id in todos() {
        if !recordado(id).is_some_and(|widget| widget.se_quiere_ver) {
            continue;
        }
        match ventana_de(aplicacion, id) {
            Some(ventana) => anclar(&ventana, id)?,
            None => crear(aplicacion, id)?,
        }
    }
    Ok(())
}

/// El zoom elegido para los widgets, donde 1 es el tamaño normal.
fn zoom(aplicacion: &AppHandle) -> f64 {
    aplicacion.state::<Estado>().preferencias().zoom_widget as f64 / 100.0
}

/// El número con el que Windows conoce la ventana.
fn identificador(ventana: &WebviewWindow) -> Result<isize, String> {
    let ventana = ventana.hwnd().map_err(|error| error.to_string())?;
    // «as isize» lo convierte en un número corriente.
    Ok(ventana.0 as isize)
}

/// Un fallo con una ventana no impide usar las demás: solo se anota.
fn anotar_fallo(que: &str, resultado: Result<(), String>) {
    if let Err(error) = resultado {
        eprintln!("no se pudo {que} un widget: {error}");
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn cada_ventana_sabe_que_widget_es() {
        assert_eq!(nombre(DE_SESION), "widget");
        assert_eq!(nombre(12), "widget-12");
        for id in [DE_SESION, 2, 12] {
            assert_eq!(numero(&nombre(id)), Some(id));
        }
        assert_eq!(numero("principal"), None);
        assert_eq!(numero("widget-x"), None);
    }
}
