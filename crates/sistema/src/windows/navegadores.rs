//! Los navegadores instalados, según Windows.

use std::path::Path;

use windows::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

use super::{programas, registro};

/// Donde se apuntan todos los navegadores al instalarse.
const LISTAS: [&str; 2] = [
    r"SOFTWARE\Clients\StartMenuInternet",
    r"SOFTWARE\WOW6432Node\Clients\StartMenuInternet",
];

/// Un navegador instalado.
pub struct Navegador {
    /// Su archivo, en minúsculas, como «chrome.exe».
    pub ejecutable: String,
    /// Cómo puede llamarse a sí mismo en el título de sus ventanas: el nombre que le puso el
    /// fabricante y el del archivo, porque unos usan uno y otros, otro.
    pub nombres: Vec<String>,
}

/// Los navegadores instalados, para todos los usuarios o solo para este.
pub fn instalados() -> Vec<Navegador> {
    let mut navegadores: Vec<Navegador> = Vec::new();
    for raiz in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        for lista in LISTAS {
            for carpeta in registro::carpetas(raiz, lista) {
                let orden = format!(r"{lista}\{carpeta}\shell\open\command");
                let navegador = registro::texto(raiz, &orden, None)
                    .and_then(|orden| navegador_de(Path::new(ruta_de(&orden))));
                if let Some(navegador) = navegador {
                    if !navegadores
                        .iter()
                        .any(|otro| otro.ejecutable == navegador.ejecutable)
                    {
                        navegadores.push(navegador);
                    }
                }
            }
        }
    }
    navegadores
}

/// La ruta del programa de una orden como `"C:\Chrome\chrome.exe" --algo`.
fn ruta_de(orden: &str) -> &str {
    match orden.strip_prefix('"') {
        Some(resto) => resto.split('"').next().unwrap_or(resto),
        None => orden,
    }
}

fn navegador_de(ruta: &Path) -> Option<Navegador> {
    let ejecutable = ruta.file_name()?.to_string_lossy().to_lowercase();
    let archivo = ruta.file_stem()?.to_string_lossy().into_owned();
    Some(Navegador {
        ejecutable,
        nombres: programas::nombre_legible(ruta)
            .into_iter()
            .chain([archivo])
            .collect(),
    })
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn saca_la_ruta_de_la_orden() {
        assert_eq!(ruta_de(r#""C:\Mi web\web.exe" --x"#), r"C:\Mi web\web.exe");
        assert_eq!(ruta_de(r"C:\web\web.exe"), r"C:\web\web.exe");
    }

    #[test]
    fn encuentra_los_instalados_sin_repetir() {
        let navegadores = instalados();
        // Edge viene con Windows
        assert!(navegadores.iter().any(|uno| uno.ejecutable == "msedge.exe"));
        for (posicion, uno) in navegadores.iter().enumerate() {
            assert!(!navegadores[posicion + 1..]
                .iter()
                .any(|otro| otro.ejecutable == uno.ejecutable));
        }
    }
}
