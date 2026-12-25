//! Avisa cuando el equipo se bloquea, se suspende o vuelve.
//!
//! Tiene una ventana invisible porque Windows envía estos avisos, y también las teclas,
//! a una ventana. Solo existe durante una sesión.

use windows::core::w;
use windows::Win32::Foundation::{HANDLE, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::Power::{
    RegisterSuspendResumeNotification, UnregisterSuspendResumeNotification, HPOWERNOTIFY,
};
use windows::Win32::System::RemoteDesktop::{
    WTSRegisterSessionNotification, WTSUnRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION,
};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, PostThreadMessageW, RegisterClassW,
    DEVICE_NOTIFY_WINDOW_HANDLE, HWND_MESSAGE, PBT_APMRESUMEAUTOMATIC, PBT_APMSUSPEND,
    WINDOW_EX_STYLE, WINDOW_STYLE, WM_APP, WM_POWERBROADCAST, WM_WTSSESSION_CHANGE, WNDCLASSW,
    WTS_SESSION_LOCK, WTS_SESSION_UNLOCK,
};

// Mensajes propios, que atiende el bucle de `escucha.rs`.
pub const MENSAJE_BLOQUEO: u32 = WM_APP + 10;
pub const MENSAJE_DESBLOQUEO: u32 = WM_APP + 11;
pub const MENSAJE_SUSPENSION: u32 = WM_APP + 12;
pub const MENSAJE_DESPERTAR: u32 = WM_APP + 13;

/// La ventana invisible y sus avisos.
pub struct Equipo {
    ventana: HWND,
    /// Vacío si Windows no lo ha permitido. No es grave: el núcleo descubre la suspensión
    /// por el tiempo que pasa sin noticias.
    aviso_suspension: Option<HPOWERNOTIFY>,
}

impl Equipo {
    /// Crea la ventana y pide los avisos.
    pub fn conectar() -> Result<Self, String> {
        let nombre = w!("SeguimientoEscrituraEscucha");
        let clase = WNDCLASSW {
            lpfnWndProc: Some(atender),
            lpszClassName: nombre,
            ..Default::default()
        };
        // SAFETY: los textos son fijos y `atender` existe durante todo el programa.
        // Registrar la clase otra vez falla sin consecuencias. HWND_MESSAGE hace que la
        // ventana sea invisible y solo sirva para recibir mensajes.
        let ventana = unsafe {
            RegisterClassW(&clase);
            CreateWindowExW(
                WINDOW_EX_STYLE(0),
                nombre,
                None,
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                Some(HWND_MESSAGE),
                None,
                None,
                None,
            )
        }
        .map_err(|error| format!("no se pudo preparar la escucha: {error}"))?;

        // SAFETY: la ventana es nuestra y los avisos se quitan en `desconectar`.
        let aviso_suspension = unsafe {
            let _ = WTSRegisterSessionNotification(ventana, NOTIFY_FOR_THIS_SESSION);
            RegisterSuspendResumeNotification(HANDLE(ventana.0), DEVICE_NOTIFY_WINDOW_HANDLE).ok()
        };
        Ok(Self {
            ventana,
            aviso_suspension,
        })
    }

    pub fn ventana(&self) -> HWND {
        self.ventana
    }

    /// Quita los avisos y cierra la ventana. Tiene que llamarla el hilo que la creó.
    pub fn desconectar(self) {
        // SAFETY: todo viene de `conectar`, en este mismo hilo.
        unsafe {
            if let Some(aviso) = self.aviso_suspension {
                let _ = UnregisterSuspendResumeNotification(aviso);
            }
            let _ = WTSUnRegisterSessionNotification(self.ventana);
            let _ = DestroyWindow(self.ventana);
        }
    }
}

/// Recibe los mensajes de la ventana y deja los que interesan en la cola del hilo.
unsafe extern "system" fn atender(
    ventana: HWND,
    mensaje: u32,
    dato1: WPARAM,
    dato2: LPARAM,
) -> LRESULT {
    let propio = match (mensaje, dato1.0 as u32) {
        (WM_WTSSESSION_CHANGE, WTS_SESSION_LOCK) => Some(MENSAJE_BLOQUEO),
        (WM_WTSSESSION_CHANGE, WTS_SESSION_UNLOCK) => Some(MENSAJE_DESBLOQUEO),
        (WM_POWERBROADCAST, PBT_APMSUSPEND) => Some(MENSAJE_SUSPENSION),
        (WM_POWERBROADCAST, PBT_APMRESUMEAUTOMATIC) => Some(MENSAJE_DESPERTAR),
        _ => None,
    };
    // SAFETY: mensajes sin datos nuestros; lo demás lo atiende Windows.
    unsafe {
        if let Some(propio) = propio {
            let _ = PostThreadMessageW(GetCurrentThreadId(), propio, WPARAM(0), LPARAM(0));
        }
        DefWindowProcW(ventana, mensaje, dato1, dato2)
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, SendMessageW, MSG};

    /// Envía a la ventana los mismos mensajes que Windows y mira qué deja en la cola.
    #[test]
    fn traduce_los_avisos_de_windows() {
        let equipo = Equipo::conectar().unwrap();
        for (mensaje, dato, esperado) in [
            (WM_WTSSESSION_CHANGE, WTS_SESSION_LOCK, MENSAJE_BLOQUEO),
            (WM_WTSSESSION_CHANGE, WTS_SESSION_UNLOCK, MENSAJE_DESBLOQUEO),
            (WM_POWERBROADCAST, PBT_APMSUSPEND, MENSAJE_SUSPENSION),
            (WM_POWERBROADCAST, PBT_APMRESUMEAUTOMATIC, MENSAJE_DESPERTAR),
        ] {
            let mut recibido = MSG::default();
            // SAFETY: la ventana es de este hilo y `recibido` es nuestro.
            unsafe {
                SendMessageW(equipo.ventana(), mensaje, Some(WPARAM(dato as usize)), None);
                let _ = GetMessageW(&mut recibido, None, 0, 0);
            }
            assert_eq!(recibido.message, esperado);
        }
        equipo.desconectar();
    }
}
