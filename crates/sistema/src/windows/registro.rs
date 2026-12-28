//! Lo poco que se lee y se escribe en el registro de Windows.

use windows::core::{HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS, WIN32_ERROR};
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteKeyValueW, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, RegSetKeyValueW,
    HKEY, KEY_READ, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_SZ,
};

/// Los nombres de las carpetas que hay dentro de otra. Vacío si no existe.
pub fn carpetas(raiz: HKEY, ruta: &str) -> Vec<String> {
    let mut clave = HKEY::default();
    let mut nombres = Vec::new();
    // SAFETY: Windows escribe en variables nuestras y sabe cuánto cabe. La clave se cierra.
    unsafe {
        if RegOpenKeyExW(raiz, &HSTRING::from(ruta), None, KEY_READ, &mut clave) != ERROR_SUCCESS {
            return nombres;
        }
        loop {
            let mut nombre = [0u16; 256];
            let mut longitud = nombre.len() as u32;
            let resultado = RegEnumKeyExW(
                clave,
                nombres.len() as u32,
                Some(PWSTR(nombre.as_mut_ptr())),
                &mut longitud,
                None,
                None,
                None,
                None,
            );
            // Termina cuando no quedan más.
            if resultado != ERROR_SUCCESS {
                break;
            }
            nombres.push(String::from_utf16_lossy(&nombre[..longitud as usize]));
        }
        let _ = RegCloseKey(clave);
    }
    nombres
}

/// Un texto. Sin `nombre` es el valor predeterminado de la carpeta. `None` si no está.
pub fn texto(raiz: HKEY, ruta: &str, nombre: Option<&str>) -> Option<String> {
    let nombre = nombre.map(HSTRING::from);
    let nombre = nombre
        .as_ref()
        .map_or(PCWSTR::null(), |nombre| PCWSTR(nombre.as_ptr()));
    let mut letras = [0u16; 1024];
    // Windows cuenta en bytes, y cada letra ocupa dos.
    let mut bytes = size_of_val(&letras) as u32;
    // SAFETY: Windows escribe en `letras`, que es nuestra, y sabe cuánto cabe.
    let resultado = unsafe {
        RegGetValueW(
            raiz,
            &HSTRING::from(ruta),
            nombre,
            RRF_RT_REG_SZ,
            None,
            Some(letras.as_mut_ptr().cast()),
            Some(&mut bytes),
        )
    };
    let texto = String::from_utf16_lossy(&letras[..bytes as usize / 2]);
    (resultado == ERROR_SUCCESS).then(|| texto.trim_end_matches('\0').to_string())
}

/// El primer byte de un dato que no es texto. `None` si no está.
pub fn primer_byte(raiz: HKEY, ruta: &str, nombre: &str) -> Option<u8> {
    let mut datos = [0u8; 64];
    let mut bytes = datos.len() as u32;
    // SAFETY: como en `texto`.
    let resultado = unsafe {
        RegGetValueW(
            raiz,
            &HSTRING::from(ruta),
            &HSTRING::from(nombre),
            RRF_RT_REG_BINARY,
            None,
            Some(datos.as_mut_ptr().cast()),
            Some(&mut bytes),
        )
    };
    (resultado == ERROR_SUCCESS && bytes > 0).then_some(datos[0])
}

/// Guarda un texto. Crea la carpeta si no existe.
pub fn guardar_texto(raiz: HKEY, ruta: &str, nombre: &str, valor: &str) -> Result<(), String> {
    let valor = HSTRING::from(valor);
    // Con el cero que marca el final. Windows cuenta en bytes.
    let bytes = (valor.len() + 1) * 2;
    // SAFETY: `valor` acaba en cero y sigue vivo durante la llamada.
    comprobar(unsafe {
        RegSetKeyValueW(
            raiz,
            &HSTRING::from(ruta),
            &HSTRING::from(nombre),
            REG_SZ.0,
            Some(valor.as_ptr().cast()),
            bytes as u32,
        )
    })
}

/// Quita un dato. Si no estaba, no hace nada.
pub fn quitar(raiz: HKEY, ruta: &str, nombre: &str) -> Result<(), String> {
    // SAFETY: solo se pasan textos.
    let resultado =
        unsafe { RegDeleteKeyValueW(raiz, &HSTRING::from(ruta), &HSTRING::from(nombre)) };
    if resultado == ERROR_FILE_NOT_FOUND {
        return Ok(());
    }
    comprobar(resultado)
}

fn comprobar(resultado: WIN32_ERROR) -> Result<(), String> {
    resultado
        .ok()
        .map_err(|error| format!("no se pudo cambiar el registro de Windows: {error}"))
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use windows::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

    #[test]
    fn lee_lo_que_guarda_y_lo_quita() {
        let ruta = r"Software\SeguimientoDeEscritura-pruebas";
        guardar_texto(HKEY_CURRENT_USER, ruta, "saludo", "¡Hola, eñe!").unwrap();
        let leido = texto(HKEY_CURRENT_USER, ruta, Some("saludo"));
        quitar(HKEY_CURRENT_USER, ruta, "saludo").unwrap();
        assert_eq!(leido.as_deref(), Some("¡Hola, eñe!"));
        assert_eq!(texto(HKEY_CURRENT_USER, ruta, Some("saludo")), None);
        // Quitar algo que no está no es un error
        quitar(HKEY_CURRENT_USER, ruta, "saludo").unwrap();
        // SAFETY: borra la carpeta vacía que ha creado esta prueba.
        unsafe {
            let _ = windows::Win32::System::Registry::RegDeleteKeyW(
                HKEY_CURRENT_USER,
                &HSTRING::from(ruta),
            );
        }
    }

    #[test]
    fn enumera_carpetas_y_no_falla_si_no_existen() {
        assert!(!carpetas(HKEY_LOCAL_MACHINE, "SOFTWARE").is_empty());
        assert!(carpetas(HKEY_LOCAL_MACHINE, r"SOFTWARE\no-existe").is_empty());
        assert_eq!(
            primer_byte(HKEY_CURRENT_USER, r"Software\no-existe", "x"),
            None
        );
    }
}
