//! Las webs del navegador: qué se puede guardar de una dirección y qué ventanas son privadas.
//!
//! Aquí solo hay reglas sobre textos. Quien los pide a Windows es `crates/sistema`.

/// El dominio de lo que pone en la barra de direcciones, como «youtube.com».
///
/// `None` si no es una web: una página del propio navegador, un archivo del equipo o algo que
/// se ha empezado a escribir. En la duda no se guarda nada.
pub fn dominio(direccion: &str) -> Option<String> {
    let direccion = direccion.trim();
    // Algunos navegadores esconden el «https://».
    let sin_protocolo = match direccion.split_once("://") {
        Some(("http" | "https", resto)) => resto,
        Some(_) => return None,
        None => direccion,
    };
    // El sitio acaba donde empieza la ruta, la búsqueda o la sección.
    let sitio = sin_protocolo.split(['/', '?', '#']).next()?;
    let nombre = match sitio.split_once(':') {
        // «ejemplo.com:8080» vale; «about:blank» o «C:\Libro», no.
        Some((nombre, puerto)) if es_numero(puerto) => nombre,
        Some(_) => return None,
        None => sitio,
    };
    let nombre = nombre.to_lowercase();
    let nombre = nombre.strip_prefix("www.").unwrap_or(&nombre);
    parece_dominio(nombre).then(|| nombre.to_string())
}

fn es_numero(texto: &str) -> bool {
    !texto.is_empty() && texto.chars().all(|letra| letra.is_ascii_digit())
}

/// Si tiene al menos dos partes separadas por puntos, hechas de letras, números y guiones.
fn parece_dominio(nombre: &str) -> bool {
    let partes: Vec<&str> = nombre.split('.').collect();
    partes.len() >= 2
        && partes.iter().all(|parte| {
            !parte.is_empty()
                && parte
                    .chars()
                    .all(|letra| letra.is_alphanumeric() || letra == '-')
        })
}

/// Si consta que una ventana del navegador es normal, y no privada.
///
/// `titulo` acaba con el nombre del navegador. En una ventana privada, detrás viene algo más:
/// «Google Chrome (incógnito)» o «Mozilla Firefox Navegación privada». Ese añadido cambia con
/// el idioma, así que se mira al revés: es normal si no hay nada detrás, o solo el nombre del
/// perfil, que va tras un guion. Si no se reconoce el nombre, se da por privada.
pub fn es_ventana_normal(titulo: &str, nombres: &[String]) -> bool {
    // Edge mete un espacio invisible en medio de su nombre.
    let titulo = titulo.replace('\u{200b}', "").to_lowercase();
    if titulo.contains("[inprivate]") {
        return false;
    }
    let detras = nombres
        .iter()
        .map(|nombre| nombre.to_lowercase())
        .filter(|nombre| !nombre.is_empty())
        // `rfind` busca desde el final: el título de la página también puede nombrarlo.
        .filter_map(|nombre| Some(titulo.rfind(&nombre)? + nombre.len()))
        .max();
    detras.is_some_and(|desde| {
        let resto = titulo[desde..].trim();
        resto.is_empty() || resto.starts_with(['-', '–', '—'])
    })
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn solo_queda_el_dominio() {
        for (direccion, esperado) in [
            ("https://www.youtube.com/watch?v=abc", "youtube.com"),
            ("youtube.com/watch?v=abc", "youtube.com"),
            ("es.wikipedia.org/wiki/Novela#Historia", "es.wikipedia.org"),
            ("http://Ejemplo.com:8080", "ejemplo.com"),
            ("ejemplo.com?q=algo privado", "ejemplo.com"),
            ("www.español.es", "español.es"),
        ] {
            assert_eq!(dominio(direccion).as_deref(), Some(esperado), "{direccion}");
        }
    }

    #[test]
    fn lo_que_no_es_una_web_no_se_guarda() {
        for direccion in [
            "",
            "about:blank",
            "chrome://settings",
            "edge://newtab",
            "file:///C:/Libro/capitulo.html",
            "C:/Libro/capitulo.html",
            "view-source:https://ejemplo.com",
            "cómo acabar una novela",
            "novela",
            "hola. qué tal",
            "alguien@ejemplo.com",
            "ejemplo..com",
        ] {
            assert_eq!(dominio(direccion), None, "{direccion}");
        }
    }

    #[test]
    fn distingue_las_ventanas_privadas_en_cualquier_idioma() {
        let nombres = |nombre: &str| vec![nombre.to_string()];
        let (chrome, edge) = (nombres("Google Chrome"), nombres("Microsoft Edge"));
        let firefox = nombres("Firefox");
        for (titulo, nombres) in [
            ("Página - Google Chrome", &chrome),
            ("Página - Google Chrome - Trabajo", &chrome),
            ("Página - Perfil 1: Microsoft\u{200b} Edge", &edge),
            ("Página — Mozilla Firefox", &firefox),
        ] {
            assert!(es_ventana_normal(titulo, nombres), "{titulo}");
        }
        for (titulo, nombres) in [
            ("Página - Google Chrome (incógnito)", &chrome),
            ("Página - Google Chrome (Navigation privée)", &chrome),
            ("Página - Google Chrome（シークレット モード）", &chrome),
            ("Página - Google Chrome（无痕）", &chrome),
            ("Google Chrome es rápido - Google Chrome (anonym)", &chrome),
            ("Página - Microsoft Edge (InPrivate)", &edge),
            ("Página - [InPrivate]: Microsoft\u{200b} Edge", &edge),
            ("Página — Mozilla Firefox Navegación privada", &firefox),
            ("Página - Navegador desconocido", &chrome),
            ("", &chrome),
        ] {
            assert!(!es_ventana_normal(titulo, nombres), "{titulo}");
        }
        assert!(!es_ventana_normal("Página", &[]));
    }
}
