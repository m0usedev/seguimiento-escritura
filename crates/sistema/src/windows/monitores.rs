//! Los monitores conectados: dónde está cada uno y cuánto mide.

use std::mem::size_of;

use nucleo::Rectangulo;
use windows::core::{BOOL, PCWSTR};
use windows::Win32::Foundation::{LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayDevicesW, EnumDisplayMonitors, GetMonitorInfoW, MonitorFromWindow, DISPLAY_DEVICEW,
    HDC, HMONITOR, MONITORINFO, MONITORINFOEXW, MONITOR_DEFAULTTOPRIMARY,
};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, EDD_GET_DEVICE_INTERFACE_NAME, MONITORINFOF_PRIMARY,
};

use crate::Monitor;

/// Los puntos por pulgada de una pantalla al 100 %.
const DPI_NORMAL: f64 = 96.0;

/// Los monitores conectados, de izquierda a derecha.
pub fn monitores() -> Vec<Monitor> {
    /// Windows llama a esta función una vez por monitor.
    unsafe extern "system" fn apuntar(
        monitor: HMONITOR,
        _dibujo: HDC,
        _zona: *mut RECT,
        lista: LPARAM,
    ) -> BOOL {
        // SAFETY: `lista` es el vector de abajo, que sigue vivo durante EnumDisplayMonitors.
        unsafe { (*(lista.0 as *mut Vec<HMONITOR>)).push(monitor) };
        BOOL(1)
    }

    let mut encontrados: Vec<HMONITOR> = Vec::new();
    // SAFETY: se pasa la dirección de `encontrados`, que nadie más usa mientras tanto.
    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(apuntar),
            LPARAM(&mut encontrados as *mut _ as isize),
        );
    }
    let mut monitores: Vec<Monitor> = encontrados.into_iter().filter_map(leer).collect();
    monitores.sort_by_key(|monitor| (monitor.area.x, monitor.area.y));
    monitores
}

/// El monitor en el que está la ventana que se usa. Si no hay ninguna, el principal.
pub fn monitor_en_uso() -> Option<Monitor> {
    // SAFETY: las dos funciones solo consultan, y admiten que no haya ninguna ventana.
    leer(unsafe { MonitorFromWindow(GetForegroundWindow(), MONITOR_DEFAULTTOPRIMARY) })
}

/// Los datos de un monitor. `None` si se acaba de desconectar.
fn leer(monitor: HMONITOR) -> Option<Monitor> {
    let mut datos = MONITORINFOEXW::default();
    datos.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
    let (mut puntos, mut alto) = (0u32, 0u32);
    // SAFETY: Windows escribe en variables nuestras; `cbSize` le dice cuál de las dos
    // versiones de esos datos se le pasa.
    unsafe {
        let puntero = &mut datos as *mut MONITORINFOEXW as *mut MONITORINFO;
        GetMonitorInfoW(monitor, puntero).ok().ok()?;
        GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut puntos, &mut alto).ok()?;
    }
    Some(Monitor {
        id: nombre_fijo(&datos.szDevice),
        principal: datos.monitorInfo.dwFlags & MONITORINFOF_PRIMARY != 0,
        area: rectangulo(datos.monitorInfo.rcMonitor),
        libre: rectangulo(datos.monitorInfo.rcWork),
        escala: f64::from(puntos) / DPI_NORMAL,
    })
}

/// Un nombre que sigue siendo el mismo al apagar y encender el equipo.
///
/// El corto, como «\\.\DISPLAY1», depende del orden en que Windows encuentra las pantallas.
/// Este otro sale del modelo y de dónde está enchufada.
fn nombre_fijo(corto: &[u16; 32]) -> String {
    let mut datos = DISPLAY_DEVICEW {
        cb: size_of::<DISPLAY_DEVICEW>() as u32,
        ..Default::default()
    };
    // SAFETY: `corto` acaba en cero y Windows escribe en `datos`, que es nuestro.
    let encontrado = unsafe {
        EnumDisplayDevicesW(
            PCWSTR(corto.as_ptr()),
            0,
            &mut datos,
            EDD_GET_DEVICE_INTERFACE_NAME,
        )
    };
    let nombre = texto(&datos.DeviceID);
    if encontrado.as_bool() && !nombre.is_empty() {
        nombre
    } else {
        texto(corto)
    }
}

/// Las letras que hay hasta el primer cero.
fn texto(letras: &[u16]) -> String {
    let hasta = letras.iter().position(|letra| *letra == 0);
    String::from_utf16_lossy(&letras[..hasta.unwrap_or(letras.len())])
}

fn rectangulo(zona: RECT) -> Rectangulo {
    Rectangulo {
        x: zona.left,
        y: zona.top,
        ancho: zona.right - zona.left,
        alto: zona.bottom - zona.top,
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn el_que_se_usa_es_uno_de_los_conectados() {
        assert!(monitores().contains(&monitor_en_uso().unwrap()));
    }

    #[test]
    fn hay_un_solo_principal_y_ninguno_se_llama_igual() {
        let monitores = monitores();
        assert_eq!(monitores.iter().filter(|uno| uno.principal).count(), 1);
        for (posicion, uno) in monitores.iter().enumerate() {
            assert!(uno.area.ancho > 0 && uno.escala >= 1.0);
            assert!(!monitores[posicion + 1..]
                .iter()
                .any(|otro| otro.id == uno.id));
        }
    }
}
