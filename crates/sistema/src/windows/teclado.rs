//! Lectura del teclado con Raw Input.
//!
//! PRIVACIDAD: cada tecla se convierte en `ClaseTecla` dentro de `leer_tecla` y se
//! olvida al salir de la función. En este archivo no se escribe en ningún registro y
//! ningún error lleva datos de la tecla.

use std::ffi::c_void;
use std::mem::size_of;

use nucleo::ClaseTecla;
use windows::Win32::Devices::HumanInterfaceDevice::{
    HID_USAGE_GENERIC_KEYBOARD, HID_USAGE_PAGE_GENERIC,
};
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetKeyboardLayout, ToUnicodeEx, HKL, VIRTUAL_KEY, VK_A, VK_BACK, VK_CONTROL,
    VK_DELETE, VK_DOWN, VK_END, VK_HOME, VK_INSERT, VK_LEFT, VK_LWIN, VK_MENU, VK_NEXT, VK_PRIOR,
    VK_RETURN, VK_RIGHT, VK_RWIN, VK_SHIFT, VK_SPACE, VK_TAB, VK_UP, VK_V, VK_X, VK_Y, VK_Z,
};
use windows::Win32::UI::Input::{
    GetRawInputData, GetRegisteredRawInputDevices, RegisterRawInputDevices, HRAWINPUT, RAWINPUT,
    RAWINPUTDEVICE, RAWINPUTDEVICE_FLAGS, RAWINPUTHEADER, RIDEV_INPUTSINK, RIDEV_REMOVE, RID_INPUT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowThreadProcessId, WM_KEYDOWN, WM_SYSKEYDOWN,
};

/// Lo que ha hecho el usuario con una tecla.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pulsacion {
    /// Escribir, borrar o mover el cursor.
    Tecla(ClaseTecla),
    /// Ctrl + V o Mayús + Insert.
    Pegar,
}

/// Teclas de control que estaban apretadas al pulsar otra.
#[derive(Debug, Clone, Copy, Default)]
struct Modificadores {
    mayusculas: bool,
    control: bool,
    alt: bool,
    windows: bool,
}

/// Empieza a recibir el teclado en `ventana`, aunque no sea la que está delante.
pub fn conectar(ventana: HWND) -> Result<(), String> {
    registrar(RIDEV_INPUTSINK, ventana)
        .map_err(|error| format!("no se pudo conectar el teclado: {error}"))
}

/// Deja de recibir el teclado: Windows ya no envía ninguna tecla.
pub fn desconectar() -> Result<(), String> {
    // Para desconectar, Windows exige que no se indique ninguna ventana.
    registrar(RIDEV_REMOVE, HWND::default())
        .map_err(|error| format!("no se pudo desconectar el teclado: {error}"))
}

/// Conecta o desconecta el teclado según `opcion`.
fn registrar(opcion: RAWINPUTDEVICE_FLAGS, ventana: HWND) -> windows::core::Result<()> {
    let teclado = RAWINPUTDEVICE {
        usUsagePage: HID_USAGE_PAGE_GENERIC,
        usUsage: HID_USAGE_GENERIC_KEYBOARD,
        dwFlags: opcion,
        hwndTarget: ventana,
    };
    // SAFETY: Windows copia la petición antes de volver.
    unsafe { RegisterRawInputDevices(&[teclado], size_of::<RAWINPUTDEVICE>() as u32) }
}

/// Pregunta a Windows si este programa está recibiendo el teclado.
///
/// Sirve para comprobar la regla de privacidad con lo que dice el sistema, no con lo
/// que cree el programa.
pub fn teclado_conectado() -> bool {
    let tamano = size_of::<RAWINPUTDEVICE>() as u32;
    let mut cantidad = 0u32;
    // SAFETY: la primera llamada solo pregunta cuántos hay; la segunda rellena una lista
    // con ese tamaño exacto.
    let dispositivos = unsafe {
        GetRegisteredRawInputDevices(None, &mut cantidad, tamano);
        let mut lista = vec![RAWINPUTDEVICE::default(); cantidad as usize];
        if cantidad > 0 {
            GetRegisteredRawInputDevices(Some(lista.as_mut_ptr()), &mut cantidad, tamano);
        }
        lista
    };
    dispositivos.iter().any(|dispositivo| {
        dispositivo.usUsagePage == HID_USAGE_PAGE_GENERIC
            && dispositivo.usUsage == HID_USAGE_GENERIC_KEYBOARD
    })
}

/// Lee la tecla de un mensaje WM_INPUT y devuelve solo su clase.
///
/// Devuelve `None` si no afecta al texto: al soltar la tecla, en la mayoría de atajos...
pub fn leer_tecla(datos: LPARAM) -> Option<Pulsacion> {
    let mut entrada = RAWINPUT::default();
    let mut tamano = size_of::<RAWINPUT>() as u32;
    // SAFETY: `entrada` es nuestra y `tamano` dice cuánto cabe. Solo se pide el teclado,
    // así que la parte `keyboard` es la que Windows ha rellenado.
    let tecla = unsafe {
        let leidos = GetRawInputData(
            HRAWINPUT(datos.0 as *mut c_void),
            RID_INPUT,
            Some(&mut entrada as *mut RAWINPUT as *mut c_void),
            &mut tamano,
            size_of::<RAWINPUTHEADER>() as u32,
        );
        if leidos == u32::MAX || leidos == 0 {
            return None;
        }
        entrada.data.keyboard
    };

    let es_pulsacion = tecla.Message == WM_KEYDOWN || tecla.Message == WM_SYSKEYDOWN;
    if !es_pulsacion {
        return None;
    }
    clasificar(
        VIRTUAL_KEY(tecla.VKey),
        tecla.MakeCode,
        modificadores_apretados(),
        distribucion_delante(),
    )
}

/// Mira qué teclas de control están apretadas en este momento.
fn modificadores_apretados() -> Modificadores {
    // El bit más alto, que hace negativo el número, indica que está apretada.
    // SAFETY: es una consulta sin punteros.
    let apretada = |tecla: VIRTUAL_KEY| unsafe { GetAsyncKeyState(tecla.0 as i32) } < 0;
    Modificadores {
        mayusculas: apretada(VK_SHIFT),
        control: apretada(VK_CONTROL),
        alt: apretada(VK_MENU),
        windows: apretada(VK_LWIN) || apretada(VK_RWIN),
    }
}

/// Distribución de teclado (español, inglés...) del programa que está delante.
fn distribucion_delante() -> HKL {
    // SAFETY: son consultas sin punteros nuestros.
    unsafe { GetKeyboardLayout(GetWindowThreadProcessId(GetForegroundWindow(), None)) }
}

/// Decide la clase de una tecla. `None` significa que no afecta al texto.
fn clasificar(
    tecla: VIRTUAL_KEY,
    codigo: u16,
    modificadores: Modificadores,
    distribucion: HKL,
) -> Option<Pulsacion> {
    if modificadores.windows {
        return None;
    }
    // AltGr llega como Ctrl + Alt a la vez. Por separado son atajos.
    let atajo_control = modificadores.control && !modificadores.alt;
    let atajo_alt = modificadores.alt && !modificadores.control;

    let clase = match tecla {
        // Mover el cursor, con o sin Ctrl o Mayúsculas
        VK_LEFT | VK_RIGHT | VK_UP | VK_DOWN | VK_HOME | VK_END | VK_PRIOR | VK_NEXT => {
            ClaseTecla::Movimiento
        }

        // Borrar. Alt + Retroceso deshace y Mayús + Supr corta: no se sabe cuánto cambian.
        VK_BACK if atajo_control => ClaseTecla::BorrarPalabra,
        VK_BACK if atajo_alt => ClaseTecla::Movimiento,
        VK_BACK => ClaseTecla::Retroceso,
        VK_DELETE if atajo_control => ClaseTecla::SuprimirPalabra,
        VK_DELETE if modificadores.mayusculas => ClaseTecla::Movimiento,
        VK_DELETE => ClaseTecla::Suprimir,

        // Pegar
        VK_INSERT if modificadores.mayusculas => return Some(Pulsacion::Pegar),
        VK_V if atajo_control => return Some(Pulsacion::Pegar),

        // Seleccionar todo, cortar, deshacer y rehacer: se pierde la referencia
        VK_A | VK_X | VK_Y | VK_Z if atajo_control => ClaseTecla::Movimiento,

        // Los demás atajos no cambian el texto
        _ if atajo_control || atajo_alt => return None,

        VK_SPACE | VK_RETURN | VK_TAB => ClaseTecla::Separador,
        _ => clasificar_caracter(tecla, codigo, modificadores, distribucion)?,
    };
    Some(Pulsacion::Tecla(clase))
}

/// Averigua si la tecla escribe una letra o un signo con esa distribución.
fn clasificar_caracter(
    tecla: VIRTUAL_KEY,
    codigo: u16,
    modificadores: Modificadores,
    distribucion: HKL,
) -> Option<ClaseTecla> {
    /// Pide a Windows que no cambie nada: así no estropea una tilde a medio escribir.
    const SIN_EFECTOS: u32 = 1 << 2;
    /// Valor con el que Windows marca una tecla apretada.
    const APRETADA: u8 = 0x80;

    let mut estado = [0u8; 256];
    for (apretada, control) in [
        (modificadores.mayusculas, VK_SHIFT),
        (modificadores.control, VK_CONTROL),
        (modificadores.alt, VK_MENU),
    ] {
        if apretada {
            estado[control.0 as usize] = APRETADA;
        }
    }

    let mut texto = [0u16; 8];
    // SAFETY: las dos listas son nuestras y Windows conoce su tamaño.
    let cantidad = unsafe {
        ToUnicodeEx(
            tecla.0 as u32,
            codigo as u32,
            &estado,
            &mut texto,
            SIN_EFECTOS,
            Some(distribucion),
        )
    };
    // Negativo: la tecla de la tilde, que espera a su vocal. Cero: no escribe nada.
    if cantidad <= 0 {
        return None;
    }

    let caracter = char::decode_utf16(texto).next()?.ok()?;
    if caracter.is_control() {
        None
    } else if caracter.is_alphanumeric() {
        Some(ClaseTecla::Letra)
    } else {
        Some(ClaseTecla::Signo)
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use windows::core::w;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        LoadKeyboardLayoutW, MapVirtualKeyExW, ACTIVATE_KEYBOARD_LAYOUT_FLAGS, MAPVK_VK_TO_VSC_EX,
        VK_0, VK_1, VK_2, VK_C, VK_E, VK_ESCAPE, VK_F5, VK_NUMPAD7, VK_OEM_3, VK_OEM_7,
        VK_OEM_MINUS, VK_S,
    };

    const NADA: Modificadores = Modificadores {
        mayusculas: false,
        control: false,
        alt: false,
        windows: false,
    };
    const MAYUSCULAS: Modificadores = Modificadores {
        mayusculas: true,
        ..NADA
    };
    const CONTROL: Modificadores = Modificadores {
        control: true,
        ..NADA
    };
    const ALT: Modificadores = Modificadores { alt: true, ..NADA };
    const ALT_GR: Modificadores = Modificadores {
        control: true,
        alt: true,
        ..NADA
    };
    const WINDOWS: Modificadores = Modificadores {
        windows: true,
        ..NADA
    };

    /// Clasifica una tecla que no pega nada, con el teclado español de España.
    fn en_espanol(tecla: VIRTUAL_KEY, modificadores: Modificadores) -> Option<ClaseTecla> {
        match pulsar(tecla, modificadores)? {
            Pulsacion::Tecla(clase) => Some(clase),
            Pulsacion::Pegar => panic!("no se esperaba pegar"),
        }
    }

    fn pulsar(tecla: VIRTUAL_KEY, modificadores: Modificadores) -> Option<Pulsacion> {
        // SAFETY: carga una distribución que trae Windows; no usa memoria nuestra.
        let (distribucion, codigo) = unsafe {
            let distribucion =
                LoadKeyboardLayoutW(w!("0000040A"), ACTIVATE_KEYBOARD_LAYOUT_FLAGS(0)).unwrap();
            let codigo = MapVirtualKeyExW(tecla.0 as u32, MAPVK_VK_TO_VSC_EX, Some(distribucion));
            (distribucion, codigo as u16)
        };
        clasificar(tecla, codigo, modificadores, distribucion)
    }

    #[test]
    fn letras_y_numeros() {
        for tecla in [VK_A, VK_OEM_3 /* ñ */, VK_1, VK_NUMPAD7] {
            assert_eq!(en_espanol(tecla, NADA), Some(ClaseTecla::Letra));
        }
        assert_eq!(en_espanol(VK_A, MAYUSCULAS), Some(ClaseTecla::Letra));
    }

    #[test]
    fn signos() {
        assert_eq!(en_espanol(VK_OEM_MINUS, NADA), Some(ClaseTecla::Signo));
        // Mayúsculas + 1 es «!» y Mayúsculas + 0 es «=»
        assert_eq!(en_espanol(VK_1, MAYUSCULAS), Some(ClaseTecla::Signo));
        assert_eq!(en_espanol(VK_0, MAYUSCULAS), Some(ClaseTecla::Signo));
    }

    #[test]
    fn la_tecla_de_la_tilde_no_suma_y_su_vocal_si() {
        assert_eq!(en_espanol(VK_OEM_7, NADA), None);
        assert_eq!(en_espanol(VK_A, NADA), Some(ClaseTecla::Letra));
    }

    #[test]
    fn alt_gr_escribe_simbolos() {
        // AltGr + 2 es «@» y AltGr + E es «€»
        assert_eq!(en_espanol(VK_2, ALT_GR), Some(ClaseTecla::Signo));
        assert_eq!(en_espanol(VK_E, ALT_GR), Some(ClaseTecla::Signo));
    }

    #[test]
    fn los_atajos_no_suman() {
        assert_eq!(en_espanol(VK_C, CONTROL), None);
        assert_eq!(en_espanol(VK_S, CONTROL), None);
        assert_eq!(en_espanol(VK_A, ALT), None);
        assert_eq!(en_espanol(VK_E, WINDOWS), None);
        assert_eq!(en_espanol(VK_TAB, ALT), None);
    }

    #[test]
    fn separadores_y_borrado() {
        for tecla in [VK_SPACE, VK_RETURN, VK_TAB] {
            assert_eq!(en_espanol(tecla, NADA), Some(ClaseTecla::Separador));
        }
        assert_eq!(en_espanol(VK_BACK, NADA), Some(ClaseTecla::Retroceso));
        assert_eq!(
            en_espanol(VK_BACK, CONTROL),
            Some(ClaseTecla::BorrarPalabra)
        );
    }

    #[test]
    fn las_teclas_que_no_escriben_se_descartan() {
        for tecla in [VK_ESCAPE, VK_F5, VK_SHIFT, VK_INSERT] {
            assert_eq!(en_espanol(tecla, NADA), None);
        }
    }

    #[test]
    fn suprimir_mover_y_deshacer() {
        assert_eq!(en_espanol(VK_DELETE, NADA), Some(ClaseTecla::Suprimir));
        assert_eq!(
            en_espanol(VK_DELETE, CONTROL),
            Some(ClaseTecla::SuprimirPalabra)
        );
        for (tecla, modificadores) in [
            (VK_LEFT, NADA),
            (VK_HOME, CONTROL),
            (VK_DOWN, MAYUSCULAS),
            (VK_Z, CONTROL),
            (VK_X, CONTROL),
            (VK_A, CONTROL),
            (VK_DELETE, MAYUSCULAS),
        ] {
            assert_eq!(
                en_espanol(tecla, modificadores),
                Some(ClaseTecla::Movimiento)
            );
        }
    }

    #[test]
    fn las_tres_formas_de_pegar() {
        let control_mayusculas = Modificadores {
            control: true,
            ..MAYUSCULAS
        };
        assert_eq!(pulsar(VK_V, CONTROL), Some(Pulsacion::Pegar));
        assert_eq!(pulsar(VK_V, control_mayusculas), Some(Pulsacion::Pegar));
        assert_eq!(pulsar(VK_INSERT, MAYUSCULAS), Some(Pulsacion::Pegar));
        assert_eq!(en_espanol(VK_V, NADA), Some(ClaseTecla::Letra));
    }
}
