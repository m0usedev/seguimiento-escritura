//! Avisa cuando el Explorador de Windows se reinicia.
//!
//! El escritorio pertenece al Explorador. Si este se cierra, Windows destruye también
//! las ventanas ancladas al escritorio, así que hay que volver a crear el widget.
//!
//! El hilo de este archivo está siempre dormido y no recibe ni el teclado ni el foco.

use std::sync::atomic::{AtomicU32, Ordering};
use std::thread;
use std::time::Duration;

use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, FindWindowW, GetMessageW,
    PostThreadMessageW, RegisterClassW, RegisterWindowMessageW, MSG, WINDOW_EX_STYLE, WM_APP,
    WNDCLASSW, WS_POPUP,
};

/// Número del mensaje «TaskbarCreated». Windows lo asigna al arrancar.
static BARRA_CREADA: AtomicU32 = AtomicU32::new(0);

/// Mensaje propio: «el Explorador ha vuelto».
const MENSAJE_EXPLORADOR: u32 = WM_APP + 2;

/// Ejecuta `accion` cada vez que el Explorador vuelve a arrancar.
pub fn al_reiniciarse_el_explorador(accion: impl Fn() + Send + 'static) {
    thread::spawn(move || {
        if crear_ventana_invisible().is_err() {
            return;
        }
        let mut mensaje = MSG::default();
        // SAFETY: `mensaje` es nuestro. El hilo duerme hasta que llega algo.
        while unsafe { GetMessageW(&mut mensaje, None, 0, 0) }.0 > 0 {
            if mensaje.message == MENSAJE_EXPLORADOR && esperar_escritorio() {
                accion();
            }
            // SAFETY: devuelve el mensaje a Windows.
            unsafe {
                DispatchMessageW(&mensaje);
            }
        }
    });
}

/// Crea una ventana que nunca se muestra, porque el aviso solo llega a ventanas.
fn crear_ventana_invisible() -> windows::core::Result<HWND> {
    let nombre = w!("SeguimientoEscrituraExplorador");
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
    // SAFETY: mensajes sin datos nuestros; lo demás lo atiende Windows.
    unsafe {
        if mensaje != 0 && mensaje == BARRA_CREADA.load(Ordering::Relaxed) {
            let _ = PostThreadMessageW(
                GetCurrentThreadId(),
                MENSAJE_EXPLORADOR,
                WPARAM(0),
                LPARAM(0),
            );
        }
        DefWindowProcW(ventana, mensaje, dato1, dato2)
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
