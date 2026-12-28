//! Abrir la aplicación al iniciar sesión en Windows.
//!
//! Windows abre lo que hay apuntado en una carpeta del registro de cada usuario. El
//! Administrador de tareas no lo quita de ahí al desactivarlo: lo marca en otra.
//!
//! El desinstalador quita el apunte, siempre que se llame como la aplicación.

use std::env;

use windows::Win32::System::Registry::HKEY_CURRENT_USER;

use super::registro;

/// Lo que se abre al iniciar sesión.
const ARRANQUE: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
/// Lo que se ha desactivado desde el Administrador de tareas o la configuración de Windows.
const PERMISOS: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";

/// Si se abre con Windows. `nombre` es el de la aplicación.
pub fn arranca_con_windows(nombre: &str) -> Result<bool, String> {
    let apuntado = registro::texto(HKEY_CURRENT_USER, ARRANQUE, Some(nombre));
    // Si apunta a otra copia del programa, esta no es la que se abre.
    let es_este = apuntado == Some(orden()?);
    Ok(es_este && !esta_desactivado(nombre))
}

/// Hace que se abra con Windows, o que deje de abrirse.
pub fn cambiar_arranque(nombre: &str, arrancar: bool) -> Result<(), String> {
    // Sin la marca, Windows entiende que está permitido.
    registro::quitar(HKEY_CURRENT_USER, PERMISOS, nombre)?;
    if arrancar {
        registro::guardar_texto(HKEY_CURRENT_USER, ARRANQUE, nombre, &orden()?)
    } else {
        registro::quitar(HKEY_CURRENT_USER, ARRANQUE, nombre)
    }
}

/// La ruta de este programa, entre comillas porque lleva espacios.
fn orden() -> Result<String, String> {
    let ruta = env::current_exe()
        .map_err(|error| format!("no se sabe dónde está la aplicación: {error}"))?;
    Ok(format!("\"{}\"", ruta.display()))
}

/// La marca empieza por un número impar si está desactivado.
fn esta_desactivado(nombre: &str) -> bool {
    registro::primer_byte(HKEY_CURRENT_USER, PERMISOS, nombre).is_some_and(|marca| marca % 2 == 1)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn se_activa_y_se_quita() {
        let nombre = "Seguimiento de escritura (pruebas)";
        assert!(!arranca_con_windows(nombre).unwrap());
        cambiar_arranque(nombre, true).unwrap();
        let activado = arranca_con_windows(nombre);
        // Se quita antes de comprobar nada, para no dejarlo puesto si la prueba falla.
        cambiar_arranque(nombre, false).unwrap();
        assert!(activado.unwrap());
        assert!(!arranca_con_windows(nombre).unwrap());
    }
}
