//! La lista de programas abiertos, para elegir en cuáles se escribe.

use std::ffi::c_void;
use std::mem::size_of;
use std::path::Path;
use std::slice;

use windows::core::{w, BOOL, HSTRING};
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Storage::FileSystem::{
    GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindow, GetWindowTextLengthW, IsWindowVisible, GW_OWNER,
};

use super::foco::ruta_del_programa;
use crate::Programa;

/// Programas con alguna ventana a la vista, por orden alfabético y sin repetir.
///
/// No incluye esta aplicación. No se leen los títulos de las ventanas, porque pueden
/// llevar el nombre de un documento.
pub fn programas_abiertos() -> Vec<Programa> {
    let propia = std::env::current_exe().ok();
    let mut programas: Vec<Programa> = Vec::new();
    for ventana in ventanas_a_la_vista() {
        let Some(ruta) = ruta_del_programa(ventana) else {
            continue;
        };
        let Some(archivo) = ruta.file_name() else {
            continue;
        };
        let ejecutable = archivo.to_string_lossy().into_owned();
        let repetido = programas
            .iter()
            .any(|programa| programa.ejecutable.eq_ignore_ascii_case(&ejecutable));
        if repetido || propia.as_deref() == Some(&ruta) {
            continue;
        }
        let nombre = nombre_legible(&ruta).unwrap_or_else(|| ejecutable.clone());
        programas.push(Programa { nombre, ejecutable });
    }
    programas.sort_by_key(|programa| programa.nombre.to_lowercase());
    programas
}

/// El nombre que le puso el fabricante o, si no tiene, el del archivo sin «.exe».
pub fn nombre_legible(ruta: &Path) -> Option<String> {
    descripcion(ruta).or_else(|| Some(ruta.file_stem()?.to_string_lossy().into_owned()))
}

/// Las ventanas principales que el usuario puede ver.
fn ventanas_a_la_vista() -> Vec<HWND> {
    /// Windows llama a esta función una vez por ventana.
    unsafe extern "system" fn apuntar(ventana: HWND, lista: LPARAM) -> BOOL {
        // SAFETY: `lista` es el vector de abajo, que sigue vivo mientras dura EnumWindows.
        unsafe { (*(lista.0 as *mut Vec<HWND>)).push(ventana) };
        BOOL(1)
    }

    let mut ventanas: Vec<HWND> = Vec::new();
    // SAFETY: se pasa la dirección de `ventanas`, que nadie más usa mientras tanto.
    unsafe {
        let _ = EnumWindows(Some(apuntar), LPARAM(&mut ventanas as *mut _ as isize));
    }
    ventanas.retain(|ventana| se_ve(*ventana));
    ventanas
}

/// Si es una ventana normal: visible, con título, sin dueña y no oculta por Windows.
fn se_ve(ventana: HWND) -> bool {
    let mut oculta = 0u32;
    // SAFETY: Windows escribe en `oculta`, que es nuestra y tiene el tamaño indicado.
    unsafe {
        let _ = DwmGetWindowAttribute(
            ventana,
            DWMWA_CLOAKED,
            &mut oculta as *mut u32 as *mut c_void,
            size_of::<u32>() as u32,
        );
        let tiene_duena = GetWindow(ventana, GW_OWNER).is_ok_and(|duena| !duena.is_invalid());
        IsWindowVisible(ventana).as_bool()
            && GetWindowTextLengthW(ventana) > 0
            && !tiene_duena
            && oculta == 0
    }
}

/// Nombre que el fabricante puso al programa, como «Microsoft Word».
fn descripcion(ruta: &Path) -> Option<String> {
    let ruta = HSTRING::from(ruta.as_os_str());
    let mut datos: Vec<u8>;
    let mut puntero: *mut c_void = std::ptr::null_mut();
    let mut longitud = 0u32;

    // SAFETY: `datos` tiene el tamaño que pide Windows y sigue vivo mientras se leen los
    // punteros que devuelve VerQueryValueW, que apuntan dentro de él.
    unsafe {
        let tamano = GetFileVersionInfoSizeW(&ruta, None);
        if tamano == 0 {
            return None;
        }
        datos = vec![0u8; tamano as usize];
        GetFileVersionInfoW(&ruta, None, tamano, datos.as_mut_ptr().cast()).ok()?;

        // Primero, en qué idioma está el nombre
        let encontrado = VerQueryValueW(
            datos.as_ptr().cast(),
            w!("\\VarFileInfo\\Translation"),
            &mut puntero,
            &mut longitud,
        );
        if !encontrado.as_bool() || longitud < 4 {
            return None;
        }
        let idioma = slice::from_raw_parts(puntero as *const u16, 2);

        // Después, el nombre en ese idioma
        let clave = format!(
            "\\StringFileInfo\\{:04x}{:04x}\\FileDescription",
            idioma[0], idioma[1]
        );
        let encontrado = VerQueryValueW(
            datos.as_ptr().cast(),
            &HSTRING::from(clave),
            &mut puntero,
            &mut longitud,
        );
        if !encontrado.as_bool() || longitud == 0 {
            return None;
        }
        let texto = slice::from_raw_parts(puntero as *const u16, longitud as usize);
        let nombre = String::from_utf16_lossy(texto);
        let nombre = nombre.trim_matches(['\0', ' ']);
        (!nombre.is_empty()).then(|| nombre.to_string())
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn lee_el_nombre_que_puso_el_fabricante() {
        let explorador = Path::new(r"C:\Windows\explorer.exe");
        assert!(descripcion(explorador).is_some_and(|nombre| nombre.contains("Explor")));
        assert_eq!(descripcion(Path::new(r"C:\no-existe.exe")), None);
    }

    #[test]
    fn no_repite_programas() {
        let programas = programas_abiertos();
        for (posicion, programa) in programas.iter().enumerate() {
            assert!(!programas[posicion + 1..]
                .iter()
                .any(|otro| otro.ejecutable == programa.ejecutable));
        }
    }
}
