//! En qué se ha ido el tiempo de una sesión.
//!
//! Cruza dos listas que se guardan por separado: las pausas y los ratos con cada programa
//! delante. El resultado son bloques seguidos, en orden y sin huecos, que suman la sesión
//! entera.

use crate::OrigenPausa;

// Lo que ocupa el tiempo sin ser un programa. La interfaz lo cambia por su texto.
pub const BLOQUEO: &str = "@bloqueo";
pub const SUSPENSION: &str = "@suspension";
const CIERRE: &str = "@cierre";
const PAUSA_A_MANO: &str = "@pausa";
pub const ESTA_APLICACION: &str = "@propia";
const SIN_NOMBRE: &str = "@otro";

/// Una pausa ya terminada.
#[derive(Debug, Clone)]
pub struct PausaPasada {
    pub inicio: i64,
    pub fin: i64,
    pub origen: OrigenPausa,
}

/// Un rato seguido con un programa delante.
#[derive(Debug, Clone)]
pub struct Tramo {
    pub inicio: i64,
    pub fin: i64,
    pub programa: Option<String>,
}

/// Un trozo de la sesión en el que no cambia nada.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bloque {
    pub inicio: i64,
    pub fin: i64,
    /// Si el tiempo corría.
    pub trabajando: bool,
    /// Nombre del programa, o una de las marcas de arriba.
    pub nombre: String,
}

/// Lo que suma cada programa, por separado trabajando y en pausa.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Parte {
    pub trabajando: bool,
    pub nombre: String,
    pub segundos: i64,
}

/// Divide una sesión en bloques, en orden.
pub fn bloques(inicio: i64, fin: i64, pausas: &[PausaPasada], tramos: &[Tramo]) -> Vec<Bloque> {
    // Los momentos en los que algo cambia. Entre dos seguidos todo sigue igual.
    let mut cortes = vec![inicio, fin];
    cortes.extend(pausas.iter().flat_map(|pausa| [pausa.inicio, pausa.fin]));
    cortes.extend(tramos.iter().flat_map(|tramo| [tramo.inicio, tramo.fin]));
    cortes.retain(|corte| (inicio..=fin).contains(corte));
    cortes.sort_unstable();
    cortes.dedup();

    let mut bloques: Vec<Bloque> = Vec::new();
    // `windows(2)` recorre la lista de dos en dos: primero y segundo, segundo y tercero...
    for par in cortes.windows(2) {
        let (desde, hasta) = (par[0], par[1]);
        let pausa = pausas
            .iter()
            .find(|pausa| pausa.inicio <= desde && hasta <= pausa.fin);
        let tramo = tramos
            .iter()
            .find(|tramo| tramo.inicio <= desde && hasta <= tramo.fin);
        let nombre = nombre_de(pausa, tramo);
        let trabajando = pausa.is_none();

        match bloques.last_mut() {
            Some(ultimo) if ultimo.trabajando == trabajando && ultimo.nombre == nombre => {
                ultimo.fin = hasta;
            }
            _ => bloques.push(Bloque {
                inicio: desde,
                fin: hasta,
                trabajando,
                nombre: nombre.to_string(),
            }),
        }
    }
    bloques
}

/// Suma los bloques del mismo programa. Primero lo trabajado, y de más a menos tiempo.
pub fn partes(bloques: &[Bloque]) -> Vec<Parte> {
    let mut partes: Vec<Parte> = Vec::new();
    for bloque in bloques {
        let segundos = bloque.fin - bloque.inicio;
        let misma = partes
            .iter_mut()
            .find(|parte| parte.trabajando == bloque.trabajando && parte.nombre == bloque.nombre);
        match misma {
            Some(parte) => parte.segundos += segundos,
            None => partes.push(Parte {
                trabajando: bloque.trabajando,
                nombre: bloque.nombre.clone(),
                segundos,
            }),
        }
    }
    partes.sort_by_key(|parte| (!parte.trabajando, -parte.segundos));
    partes
}

/// El programa que había delante. Si no consta ninguno, lo que dice el tipo de pausa.
fn nombre_de<'a>(pausa: Option<&PausaPasada>, tramo: Option<&'a Tramo>) -> &'a str {
    if let Some(tramo) = tramo {
        return tramo.programa.as_deref().unwrap_or(SIN_NOMBRE);
    }
    match pausa.map(|pausa| pausa.origen) {
        Some(OrigenPausa::Manual) => PAUSA_A_MANO,
        Some(OrigenPausa::Suspension) => SUSPENSION,
        Some(OrigenPausa::Cierre) => CIERRE,
        // En las sesiones de antes de la 0.3.2 esta aplicación no se anotaba: es lo que falta
        // cuando no hay nada más.
        Some(OrigenPausa::Salida) | None => ESTA_APLICACION,
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn pausa(inicio: i64, fin: i64, origen: OrigenPausa) -> PausaPasada {
        PausaPasada {
            inicio,
            fin,
            origen,
        }
    }

    fn tramo(inicio: i64, fin: i64, programa: &str) -> Tramo {
        Tramo {
            inicio,
            fin,
            programa: Some(programa.into()),
        }
    }

    fn bloque(inicio: i64, fin: i64, trabajando: bool, nombre: &str) -> Bloque {
        Bloque {
            inicio,
            fin,
            trabajando,
            nombre: nombre.into(),
        }
    }

    #[test]
    fn reparte_una_salida_entre_los_programas_que_se_han_usado() {
        let pausas = [pausa(600, 900, OrigenPausa::Salida)];
        let tramos = [
            tramo(0, 600, "Obsidian"),
            tramo(600, 700, "WhatsApp"),
            tramo(700, 850, "Chrome"),
            tramo(850, 900, "WhatsApp"),
            tramo(900, 1_200, "Obsidian"),
        ];
        let bloques = bloques(0, 1_200, &pausas, &tramos);
        assert_eq!(
            bloques,
            [
                bloque(0, 600, true, "Obsidian"),
                bloque(600, 700, false, "WhatsApp"),
                bloque(700, 850, false, "Chrome"),
                bloque(850, 900, false, "WhatsApp"),
                bloque(900, 1_200, true, "Obsidian"),
            ]
        );
        let partes: Vec<(bool, String, i64)> = partes(&bloques)
            .into_iter()
            .map(|parte| (parte.trabajando, parte.nombre, parte.segundos))
            .collect();
        assert_eq!(
            partes,
            [
                (true, "Obsidian".into(), 900),
                (false, "WhatsApp".into(), 150),
                (false, "Chrome".into(), 150),
            ]
        );
    }

    #[test]
    fn una_pausa_a_mano_parte_el_rato_en_el_mismo_programa() {
        let pausas = [pausa(100, 160, OrigenPausa::Manual)];
        let tramos = [tramo(0, 300, "Obsidian")];
        assert_eq!(
            bloques(0, 300, &pausas, &tramos),
            [
                bloque(0, 100, true, "Obsidian"),
                bloque(100, 160, false, "Obsidian"),
                bloque(160, 300, true, "Obsidian"),
            ]
        );
    }

    #[test]
    fn los_huecos_se_explican_y_todo_suma_la_sesion_entera() {
        let pausas = [
            pausa(100, 200, OrigenPausa::Manual),
            pausa(200, 300, OrigenPausa::Suspension),
            pausa(300, 400, OrigenPausa::Cierre),
        ];
        let tramos = [
            tramo(0, 50, "Obsidian"),
            Tramo {
                programa: None,
                ..tramo(150, 200, "")
            },
        ];
        let bloques = bloques(0, 450, &pausas, &tramos);
        let nombres: Vec<&str> = bloques
            .iter()
            .map(|bloque| bloque.nombre.as_str())
            .collect();
        assert_eq!(
            nombres,
            [
                "Obsidian",
                ESTA_APLICACION,
                PAUSA_A_MANO,
                SIN_NOMBRE,
                SUSPENSION,
                CIERRE,
                ESTA_APLICACION
            ]
        );
        let suma: i64 = partes(&bloques).iter().map(|parte| parte.segundos).sum();
        assert_eq!(suma, 450);
    }

    #[test]
    fn una_sesion_vacia_no_tiene_bloques() {
        assert!(bloques(10, 10, &[], &[]).is_empty());
    }
}
