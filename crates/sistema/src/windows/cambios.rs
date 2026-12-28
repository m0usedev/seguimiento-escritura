//! Avisa de lo que obliga a volver a colocar el widget:
//!
//! - **El Explorador de Windows se reinicia.** El escritorio es suyo: al cerrarse, Windows
//!   destruye también las ventanas ancladas a él.
//! - **Cambian los monitores**, su resolución o la barra de tareas.
//! - **El usuario termina de mover una ventana de esta aplicación.**
//!
//! El hilo de este archivo está siempre dormido y no recibe ni el teclado ni el foco.

use std::sync::atomic::{AtomicU32, Ordering};
use std::thread;
use std::time::Duration;

use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::Threading::{GetCurrentProcessId, GetCurrentThreadId};
use windows::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, FindWindowW, GetMessageW, KillTimer,
    PostThreadMessageW, RegisterClassW, RegisterWindowMessageW, SetTimer, EVENT_SYSTEM_MOVESIZEEND,
    MSG, SPI_SETWORKAREA, WINDOW_EX_STYLE, WINEVENT_OUTOFCONTEXT, WM_APP, WM_DISPLAYCHANGE,
    WM_SETTINGCHANGE, WM_TIMER, WNDCLASSW, WS_POPUP,
};

use crate::Cambio;

/// Número del mensaje «TaskbarCreated». Windows lo asigna al arrancar.
static BARRA_CREADA: AtomicU32 = AtomicU32::new(0);

/// Mensaje propio: «el Explorador ha vuelto».
const MENSAJE_EXPLORADOR: u32 = WM_APP + 2;
/// Mensaje propio: «han cambiado los monitores».
const MENSAJE_MONITORES: u32 = WM_APP + 3;
/// Mensaje propio: «se ha terminado de mover una ventana». Lleva cuál.
const MENSAJE_MOVIDA: u32 = WM_APP + 4;

/// Al conectar un monitor llegan varios avisos seguidos: se atienden juntos.
const CALMA_MS: u32 = 500;

/// Ejecuta `accion` con cada cambio. Vive mientras la aplicación está abierta.
pub fn al_cambiar_el_escritorio(accion: impl Fn(Cambio) + Send + 'static) {
    thread::spawn(move || {
        if crear_ventana_invisible().is_err() {
            return;
        }
        avisar_de_movidas();

        // El temporizador que espera la calma. Cero si no hay ninguno.
        let mut espera = 0;
        let mut mensaje = MSG::default();
        // SAFETY: `mensaje` es nuestro. El hilo duerme hasta que llega algo.
        while unsafe { GetMessageW(&mut mensaje, None, 0, 0) }.0 > 0 {
            match mensaje.message {
                MENSAJE_EXPLORADOR if esperar_escritorio() => accion(Cambio::Explorador),
                MENSAJE_MONITORES if espera == 0 => {
                    // SAFETY: pide un mensaje WM_TIMER, sin ninguna función nuestra.
                    espera = unsafe { SetTimer(None, 0, CALMA_MS, None) };
                }
                WM_TIMER if mensaje.wParam.0 == espera => {
                    // SAFETY: el temporizador es de este hilo. Solo tiene que saltar una vez.
                    unsafe {
                        let _ = KillTimer(None, espera);
                    }
                    espera = 0;
                    accion(Cambio::Monitores);
                }
                MENSAJE_MOVIDA => accion(Cambio::VentanaMovida(mensaje.wParam.0 as isize)),
                _ => {}
            }
            // SAFETY: devuelve el mensaje a Windows.
            unsafe {
                DispatchMessageW(&mensaje);
            }
        }
    });
}

/// Crea una ventana que nunca se muestra, porque los avisos solo llegan a ventanas.
fn crear_ventana_invisible() -> windows::core::Result<HWND> {
    let nombre = w!("SeguimientoEscrituraEscritorio");
    let clase = WNDCLASSW {
        lpfnWndProc: Some(atender),
        lpszClassName: nombre,
        ..Default::default()
    };
    // SAFETY: los textos son fijos y `atender` existe durante todo el programa.
    unsafe {
        BARRA_CREADA.store(
            RegisterWindowMessageW(w!("TaskbarCreated")),
            Ordering::Relaxed,
        );
        RegisterClassW(&clase);
        CreateWindowExW(
            WINDOW_EX_STYLE(0),
            nombre,
            None,
            WS_POPUP,
            0,
            0,
            0,
            0,
            None,
            None,
            None,
            None,
        )
    }
}

/// Recibe los mensajes de la ventana. Deja el aviso en la cola para no hacer esperar.
unsafe extern "system" fn atender(
    ventana: HWND,
    mensaje: u32,
    dato1: WPARAM,
    dato2: LPARAM,
) -> LRESULT {
    let aviso = match mensaje {
        WM_DISPLAYCHANGE => Some(MENSAJE_MONITORES),
        // La barra de tareas ha cambiado de sitio o de tamaño.
        WM_SETTINGCHANGE if dato1.0 == SPI_SETWORKAREA.0 as usize => Some(MENSAJE_MONITORES),
        0 => None,
        otro if otro == BARRA_CREADA.load(Ordering::Relaxed) => Some(MENSAJE_EXPLORADOR),
        _ => None,
    };
    if let Some(aviso) = aviso {
        dejar_aviso(aviso, 0);
    }
    // SAFETY: lo demás lo atiende Windows.
    unsafe { DefWindowProcW(ventana, mensaje, dato1, dato2) }
}

/// Pide a Windows que avise cuando se termine de mover una ventana de este programa. Llega
/// un aviso por arrastre, al soltar. Si falla, el sitio no se recuerda, y nada más.
fn avisar_de_movidas() {
    // SAFETY: `al_mover` es una función normal que existe durante todo el programa.
    unsafe {
        SetWinEventHook(
            EVENT_SYSTEM_MOVESIZEEND,
            EVENT_SYSTEM_MOVESIZEEND,
            None,
            Some(al_mover),
            GetCurrentProcessId(),
            0,
            WINEVENT_OUTOFCONTEXT,
        );
    }
}

/// Windows llama a esta función al soltar una ventana.
unsafe extern "system" fn al_mover(
    _aviso: HWINEVENTHOOK,
    _suceso: u32,
    ventana: HWND,
    _objeto: i32,
    _hijo: i32,
    _hilo: u32,
    _hora: u32,
) {
    dejar_aviso(MENSAJE_MOVIDA, ventana.0 as usize);
}

/// Deja un mensaje propio en la cola de este mismo hilo.
fn dejar_aviso(mensaje: u32, dato: usize) {
    // SAFETY: se envía solo un número.
    unsafe {
        let _ = PostThreadMessageW(GetCurrentThreadId(), mensaje, WPARAM(dato), LPARAM(0));
    }
}

/// Espera a que exista el escritorio, como mucho cinco segundos.
///
/// La barra de tareas puede avisar un instante antes de que el escritorio esté listo.
fn esperar_escritorio() -> bool {
    for _ in 0..20 {
        // SAFETY: solo se pasa un texto fijo.
        if unsafe { FindWindowW(w!("Progman"), None) }.is_ok() {
            return true;
        }
        thread::sleep(Duration::from_millis(250));
    }
    false
}
