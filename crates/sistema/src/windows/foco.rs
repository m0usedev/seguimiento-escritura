//! Qué programa está delante y cuándo cambia.

use std::path::PathBuf;

use windows::core::PWSTR;
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, WPARAM};
use windows::Win32::System::Threading::{
    GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetForegroundWindow, GetWindowThreadProcessId, PostThreadMessageW,
    EVENT_SYSTEM_FOREGROUND, WINEVENT_OUTOFCONTEXT, WM_APP,
};

/// Mensaje propio: «ha cambiado la ventana que está delante».
pub const MENSAJE_FOCO: u32 = WM_APP + 1;

/// Pide a Windows que avise cuando otra ventana pase delante.
pub fn conectar() -> Result<HWINEVENTHOOK, String> {
    // SAFETY: `al_cambiar` es una función normal que existe durante todo el programa.
    let aviso = unsafe {
        SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            None,
            Some(al_cambiar),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        )
    };
    if aviso.is_invalid() {
        return Err("Windows no ha aceptado el aviso de cambio de ventana".into());
    }
    Ok(aviso)
}

/// Deja de recibir los avisos.
pub fn desconectar(aviso: HWINEVENTHOOK) {
    // SAFETY: el aviso viene de `conectar` y se quita desde el mismo hilo.
    unsafe {
        let _ = UnhookWinEvent(aviso);
    }
}

/// Windows llama a esta función en cada cambio. Como no puede recibir datos nuestros,
/// se limita a dejar un mensaje en la cola del hilo, que lo atiende en su bucle.
unsafe extern "system" fn al_cambiar(
    _aviso: HWINEVENTHOOK,
    _suceso: u32,
    _ventana: HWND,
    _objeto: i32,
    _hijo: i32,
    _hilo: u32,
    _hora: u32,
) {
    // SAFETY: se envía un mensaje sin datos a este mismo hilo.
    unsafe {
        let _ = PostThreadMessageW(GetCurrentThreadId(), MENSAJE_FOCO, WPARAM(0), LPARAM(0));
    }
}

/// Ventanas de Windows que solo están delante un instante o de paso: el selector de
/// Alt + Tab, la vista de tareas y la barra de tareas. Pasar por ellas no es ir a ningún
/// sitio.
const DE_PASO: [&str; 6] = [
    "ForegroundStaging",
    "MultitaskingViewFrame",
    "Shell_SecondaryTrayWnd",
    "Shell_TrayWnd",
    "TaskSwitcherWnd",
    "XamlExplorerHostIslandWindow",
];

/// Qué hay delante.
pub enum Delante {
    /// Nada, o una ventana de paso: hay que seguir como si no hubiera cambiado.
    DePaso,
    /// Un programa. Sin ruta si Windows no deja saber cuál, como ocurre con algunos
    /// programas protegidos del sistema.
    Programa(Option<PathBuf>),
}

/// La ventana que está delante ahora mismo. Es una consulta inmediata.
pub fn ventana_delante() -> HWND {
    // SAFETY: función sin parámetros que solo consulta.
    unsafe { GetForegroundWindow() }
}

/// Averigua de qué programa es una ventana.
pub fn mirar(ventana: HWND) -> Delante {
    let mut clase = [0u16; 64];
    // SAFETY: Windows escribe en `clase`, que es nuestra, y sabe cuánto cabe.
    let longitud = unsafe { GetClassNameW(ventana, &mut clase) };
    let clase = String::from_utf16_lossy(&clase[..longitud.max(0) as usize]);
    if ventana.is_invalid() || DE_PASO.contains(&clase.as_str()) {
        return Delante::DePaso;
    }
    Delante::Programa(ruta_del_programa(ventana))
}

/// Ruta del programa al que pertenece una ventana.
pub fn ruta_del_programa(ventana: HWND) -> Option<PathBuf> {
    let mut proceso = 0u32;
    let mut ruta = [0u16; 1024];
    let mut longitud = ruta.len() as u32;

    // SAFETY: Windows escribe en variables nuestras que siguen vivas hasta el final, y
    // `longitud` le dice cuánto cabe. El acceso al proceso se cierra siempre.
    unsafe {
        GetWindowThreadProcessId(ventana, Some(&mut proceso));
        let acceso = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, proceso).ok()?;
        let resultado = QueryFullProcessImageNameW(
            acceso,
            PROCESS_NAME_WIN32,
            PWSTR(ruta.as_mut_ptr()),
            &mut longitud,
        );
        let _ = CloseHandle(acceso);
        resultado.ok()?;
    }
    Some(PathBuf::from(String::from_utf16_lossy(
        &ruta[..longitud as usize],
    )))
}
