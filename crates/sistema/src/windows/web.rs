//! Qué web hay delante cuando se está en un navegador. Solo si se ha activado en los ajustes.
//!
//! Se usa UI Automation, lo mismo con lo que un lector de pantalla sabe qué botones hay en
//! una ventana. De ahí se lee la barra de direcciones, y solo se devuelve el dominio.
//!
//! No se pregunta en bucle. Se lee al entrar en el navegador y cuando cambia el título de su
//! ventana, que es lo que ocurre al cambiar de pestaña o de página.
//!
//! Casi todo devuelve `Option`: si algo no se puede leer, consta solo el navegador.

use std::path::Path;

use nucleo::{dominio, es_ventana_normal};
use windows::core::Interface;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Accessibility::{
    CUIAutomation8, IUIAutomation2, IUIAutomationElement, IUIAutomationTreeWalker,
    IUIAutomationValuePattern, SetWinEventHook, UIA_ComboBoxControlTypeId,
    UIA_DocumentControlTypeId, UIA_EditControlTypeId, UIA_ImageControlTypeId,
    UIA_ToolBarControlTypeId, UIA_ValuePatternId, UnhookWinEvent, HWINEVENTHOOK,
    UIA_CONTROLTYPE_ID,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowThreadProcessId, KillTimer, PostThreadMessageW, SetTimer, EVENT_OBJECT_NAMECHANGE,
    OBJID_WINDOW, WINEVENT_OUTOFCONTEXT, WM_APP,
};

use super::navegadores::{self, Navegador};

/// Mensaje propio: «ha cambiado el título de una ventana». Lleva cuál.
pub const MENSAJE_TITULO: u32 = WM_APP + 21;

/// Lo que se espera desde que cambia el título. Al cargar una página cambia varias veces
/// seguidas: así se lee una sola vez, con la dirección ya puesta.
const CALMA_MS: u32 = 300;

/// Lo que se espera como mucho a que conteste el navegador. Si está colgado, se deja.
const PACIENCIA_MS: u32 = 500;

/// Cuántas piezas de la ventana se miran como mucho para encontrar la barra.
const PIEZAS: usize = 400;

/// La ventana de Chrome, Edge, Brave, Opera, Vivaldi y los demás que usan su motor.
const VENTANA_CHROMIUM: &str = "Chrome_WidgetWin_1";
/// La pieza de esa ventana cuyo nombre dice si es privada. El título de la ventana no basta.
const RAIZ_CHROMIUM: &str = "BrowserRootView";
/// La ventana de Firefox y los que usan su motor.
const VENTANA_FIREFOX: &str = "MozillaWindowClass";

/// Lee la web del navegador que está delante. Vive en el hilo de la escucha.
pub struct Webs {
    /// Los navegadores instalados.
    navegadores: Vec<Navegador>,
    automatizacion: Option<IUIAutomation2>,
    delante: Option<Delante>,
    /// El temporizador que espera la calma. Cero si no hay ninguno.
    espera: usize,
}

/// El navegador que está delante.
struct Delante {
    ventana: HWND,
    nombres: Vec<String>,
    /// La pieza cuyo nombre dice si la ventana es privada.
    titulo: IUIAutomationElement,
    barra: Option<IUIAutomationElement>,
    /// Si no se ha podido pedir, no se sabrá cuándo cambia de pestaña.
    aviso: Option<HWINEVENTHOOK>,
}

impl Webs {
    /// Prepara lo necesario. Hay que llamar a `desconectar` desde el mismo hilo.
    pub fn conectar() -> Self {
        // SAFETY: solo prepara este hilo. «MULTITHREADED» evita que, mientras se espera al
        // navegador, Windows reparta los mensajes de las teclas sin que los vea nuestro bucle.
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        Self {
            navegadores: navegadores::instalados(),
            automatizacion: crear_automatizacion(),
            delante: None,
            espera: 0,
        }
    }

    /// Una ventana acaba de pasar delante. Si es de un navegador, dice en qué web está.
    pub fn entrar(&mut self, ventana: HWND, ruta: Option<&Path>) -> Option<String> {
        self.salir();
        let ejecutable = ruta?.file_name()?.to_string_lossy().to_lowercase();
        let nombres = self
            .navegadores
            .iter()
            .find(|navegador| navegador.ejecutable == ejecutable)?
            .nombres
            .clone();
        let automatizacion = self.automatizacion.as_ref()?;
        // SAFETY: consultas a UI Automation con una ventana que nos ha dado Windows. Si ya no
        // existe, devuelven un error.
        let (titulo, barra) = unsafe {
            let andador = automatizacion.ControlViewWalker().ok()?;
            let raiz = automatizacion.ElementFromHandle(ventana).ok()?;
            let titulo = pieza_del_titulo(&andador, &raiz)?;
            (titulo, buscar_barra(&andador, &raiz))
        };
        self.delante = Some(Delante {
            ventana,
            nombres,
            titulo,
            barra,
            aviso: avisar_de_titulos(ventana),
        });
        self.leer()
    }

    /// Ya no hay un navegador delante: deja de atenderlo.
    pub fn salir(&mut self) {
        self.olvidar_espera();
        if let Some(aviso) = self.delante.take().and_then(|delante| delante.aviso) {
            // SAFETY: el aviso se pidió desde este mismo hilo.
            unsafe {
                let _ = UnhookWinEvent(aviso);
            }
        }
    }

    /// Ha cambiado el título de una ventana. Si es la de delante, se leerá dentro de un momento.
    pub fn titulo_cambiado(&mut self, ventana: usize) {
        let es_la_de_delante = self
            .delante
            .as_ref()
            .is_some_and(|delante| delante.ventana.0 as usize == ventana);
        if es_la_de_delante && self.espera == 0 {
            // SAFETY: pide un mensaje WM_TIMER para este hilo, sin ninguna función nuestra.
            self.espera = unsafe { SetTimer(None, 0, CALMA_MS, None) };
        }
    }

    /// Si el temporizador que ha saltado es el de este archivo. Solo salta una vez.
    pub fn es_mi_espera(&mut self, temporizador: usize) -> bool {
        let es_mio = self.espera != 0 && self.espera == temporizador;
        if es_mio {
            self.olvidar_espera();
        }
        es_mio
    }

    /// La web que hay ahora en el navegador de delante.
    pub fn leer(&self) -> Option<String> {
        let delante = self.delante.as_ref()?;
        let barra = delante.barra.as_ref()?;
        // SAFETY: consultas a piezas que nos ha dado UI Automation. Si ya no existen,
        // devuelven un error.
        unsafe {
            let titulo = delante.titulo.CurrentName().ok()?.to_string();
            if !es_ventana_normal(&titulo, &delante.nombres) {
                return None;
            }
            // Con el cursor en la barra, lo que hay es lo que se está escribiendo.
            if barra.CurrentHasKeyboardFocus().ok()?.as_bool() || self.a_medias(barra) {
                return None;
            }
            dominio(&valor(barra)?)
        }
    }

    /// Si en la barra ha quedado algo escrito sin abrir. Chrome y Edge cambian entonces el
    /// botón que tiene delante por un dibujo.
    unsafe fn a_medias(&self, barra: &IUIAutomationElement) -> bool {
        let Some(automatizacion) = &self.automatizacion else {
            return true;
        };
        // SAFETY: como en `leer`. Si no tiene nada delante, no hay nada que mirar.
        unsafe {
            automatizacion
                .ControlViewWalker()
                .and_then(|andador| andador.GetPreviousSiblingElement(barra))
                .and_then(|anterior| anterior.CurrentControlType())
                .is_ok_and(|tipo| {
                    [UIA_ImageControlTypeId, UIA_DocumentControlTypeId].contains(&tipo)
                })
        }
    }

    fn olvidar_espera(&mut self) {
        if self.espera != 0 {
            // SAFETY: el temporizador es de este hilo.
            unsafe {
                let _ = KillTimer(None, self.espera);
            }
            self.espera = 0;
        }
    }

    /// Suelta el navegador y todo lo que se había pedido a Windows.
    pub fn desconectar(mut self) {
        self.salir();
        // Antes de cerrar, porque pertenece a lo que se cierra.
        self.automatizacion = None;
        // SAFETY: deshace lo que hizo `conectar`, en el mismo hilo.
        unsafe { CoUninitialize() };
    }
}

fn crear_automatizacion() -> Option<IUIAutomation2> {
    // SAFETY: crea un objeto de Windows y le pone dos límites de tiempo.
    unsafe {
        let automatizacion: IUIAutomation2 =
            CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).ok()?;
        automatizacion.SetConnectionTimeout(PACIENCIA_MS).ok()?;
        automatizacion.SetTransactionTimeout(PACIENCIA_MS).ok()?;
        Some(automatizacion)
    }
}

/// La pieza cuyo nombre dice si la ventana es privada. `None` si no se conoce esa ventana.
unsafe fn pieza_del_titulo(
    andador: &IUIAutomationTreeWalker,
    raiz: &IUIAutomationElement,
) -> Option<IUIAutomationElement> {
    // SAFETY: ver `Webs::leer`.
    unsafe {
        let clase = raiz.CurrentClassName().ok()?.to_string();
        if clase == VENTANA_FIREFOX {
            return Some(raiz.clone());
        }
        if clase != VENTANA_CHROMIUM {
            return None;
        }
        let mut hija = andador.GetFirstChildElement(raiz).ok();
        while let Some(pieza) = hija {
            if pieza.CurrentClassName().ok()? == RAIZ_CHROMIUM {
                return Some(pieza);
            }
            hija = andador.GetNextSiblingElement(&pieza).ok();
        }
        None
    }
}

/// Busca la barra de direcciones por lo que es: el primer campo de texto que hay en una barra
/// de herramientas. Su nombre no sirve, porque cambia con el idioma.
unsafe fn buscar_barra(
    andador: &IUIAutomationTreeWalker,
    raiz: &IUIAutomationElement,
) -> Option<IUIAutomationElement> {
    // Lo que queda por mirar y si está dentro de una barra de herramientas. Lo último que se
    // apunta es lo primero que se mira.
    let mut pendientes = vec![(raiz.clone(), false)];
    for _ in 0..PIEZAS {
        let (pieza, en_barra) = pendientes.pop()?;
        // SAFETY: ver `Webs::leer`.
        unsafe {
            let tipo = pieza.CurrentControlType().unwrap_or(UIA_CONTROLTYPE_ID(0));
            // La página no se mira: es lo que está leyendo el usuario.
            if tipo == UIA_DocumentControlTypeId {
                continue;
            }
            let es_campo = [UIA_EditControlTypeId, UIA_ComboBoxControlTypeId].contains(&tipo);
            if en_barra && es_campo && valor(&pieza).is_some() {
                return Some(pieza);
            }
            let en_barra = en_barra || tipo == UIA_ToolBarControlTypeId;
            let mut hijas = Vec::new();
            let mut hija = andador.GetFirstChildElement(&pieza).ok();
            while let Some(una) = hija {
                hija = andador.GetNextSiblingElement(&una).ok();
                hijas.push((una, en_barra));
                if hijas.len() == PIEZAS {
                    break;
                }
            }
            pendientes.extend(hijas.into_iter().rev());
        }
    }
    None
}

/// El texto de un campo.
unsafe fn valor(campo: &IUIAutomationElement) -> Option<String> {
    // SAFETY: ver `Webs::leer`. `cast` comprueba que es del tipo que se pide.
    unsafe {
        let patron = campo.GetCurrentPattern(UIA_ValuePatternId).ok()?;
        let patron: IUIAutomationValuePattern = patron.cast().ok()?;
        Some(patron.CurrentValue().ok()?.to_string())
    }
}

/// Pide a Windows que avise de los títulos que cambien en el programa de esa ventana.
fn avisar_de_titulos(ventana: HWND) -> Option<HWINEVENTHOOK> {
    let mut proceso = 0u32;
    // SAFETY: Windows escribe en `proceso`. `al_cambiar` existe durante todo el programa.
    let aviso = unsafe {
        GetWindowThreadProcessId(ventana, Some(&mut proceso));
        SetWinEventHook(
            EVENT_OBJECT_NAMECHANGE,
            EVENT_OBJECT_NAMECHANGE,
            None,
            Some(al_cambiar),
            proceso,
            0,
            WINEVENT_OUTOFCONTEXT,
        )
    };
    (!aviso.is_invalid()).then_some(aviso)
}

/// Windows llama a esta función con cada nombre que cambia. Solo interesan los de ventanas.
/// El título no se lee: se deja un mensaje en la cola del hilo.
unsafe extern "system" fn al_cambiar(
    _aviso: HWINEVENTHOOK,
    _suceso: u32,
    ventana: HWND,
    objeto: i32,
    _hijo: i32,
    _hilo: u32,
    _hora: u32,
) {
    if objeto != OBJID_WINDOW.0 {
        return;
    }
    // SAFETY: se envía a este mismo hilo el número de la ventana.
    unsafe {
        let _ = PostThreadMessageW(
            GetCurrentThreadId(),
            MENSAJE_TITULO,
            WPARAM(ventana.0 as usize),
            LPARAM(0),
        );
    }
}
