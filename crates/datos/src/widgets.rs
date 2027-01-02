//! El widget: si tiene puesta la chincheta y dónde aparece. Lo que enseña está en `pizarra.rs`.
//!
//! La tabla `widget` tiene una sola fila, que crea la migración 009 con el número 1.

use nucleo::Lado;
use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::{Base, ErrorDatos, Resultado};

/// En qué parte del monitor aparece.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Cuadro {
    ArribaIzquierda,
    Arriba,
    ArribaDerecha,
    Izquierda,
    Centro,
    Derecha,
    AbajoIzquierda,
    Abajo,
    AbajoDerecha,
    /// Donde estaba la última vez.
    DondeLoDeje,
}

/// Cada cuadro con el nombre con el que se guarda, que es el mismo que recibe la interfaz.
const CUADROS: [(Cuadro, &str); 10] = [
    (Cuadro::ArribaIzquierda, "arriba_izquierda"),
    (Cuadro::Arriba, "arriba"),
    (Cuadro::ArribaDerecha, "arriba_derecha"),
    (Cuadro::Izquierda, "izquierda"),
    (Cuadro::Centro, "centro"),
    (Cuadro::Derecha, "derecha"),
    (Cuadro::AbajoIzquierda, "abajo_izquierda"),
    (Cuadro::Abajo, "abajo"),
    (Cuadro::AbajoDerecha, "abajo_derecha"),
    (Cuadro::DondeLoDeje, "donde_lo_deje"),
];

impl Cuadro {
    fn texto(self) -> &'static str {
        CUADROS
            .iter()
            .find(|(cuadro, _)| *cuadro == self)
            .map_or("", |(_, texto)| texto)
    }

    /// A qué lados se arrima, a lo ancho y a lo alto. `None` en «donde lo dejé».
    pub fn lados(self) -> Option<(Lado, Lado)> {
        use Lado::{Centro, Final, Principio};
        Some(match self {
            Self::ArribaIzquierda => (Principio, Principio),
            Self::Arriba => (Centro, Principio),
            Self::ArribaDerecha => (Final, Principio),
            Self::Izquierda => (Principio, Centro),
            Self::Centro => (Centro, Centro),
            Self::Derecha => (Final, Centro),
            Self::AbajoIzquierda => (Principio, Final),
            Self::Abajo => (Centro, Final),
            Self::AbajoDerecha => (Final, Final),
            Self::DondeLoDeje => return None,
        })
    }
}

/// El último sitio en el que se dejó.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UltimoSitio {
    pub monitor: String,
    /// Píxeles desde la esquina del monitor. Así vale aunque cambie la posición de este.
    pub x: i32,
    pub y: i32,
}

/// Lo elegido en los ajustes y lo último que se sabe de él.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LugarWidget {
    pub cuadro: Cuadro,
    /// El monitor elegido. Vacío si es el principal.
    pub monitor: Option<String>,
    pub ultimo: Option<UltimoSitio>,
}

impl Base {
    /// Si el widget tiene puesta la chincheta.
    pub fn widget_fijado(&self) -> Resultado<bool> {
        Ok(self
            .conexion
            .query_row("SELECT fijado FROM widget", [], |fila| fila.get(0))?)
    }

    /// Pone o quita la chincheta.
    pub fn fijar_widget(&self, fijado: bool) -> Resultado<()> {
        exigir_uno(
            self.conexion
                .execute("UPDATE widget SET fijado = ?1", [fijado])?,
        )
    }

    /// Dónde aparece el widget.
    pub fn lugar_widget(&self) -> Resultado<LugarWidget> {
        let lugar = self.conexion.query_row(
            "SELECT cuadro, monitor, ultimo_monitor, ultimo_x, ultimo_y FROM widget",
            [],
            |fila| {
                let cuadro: String = fila.get(0)?;
                let monitor: Option<String> = fila.get(2)?;
                let ultimo = match monitor {
                    Some(monitor) => Some(UltimoSitio {
                        monitor,
                        x: fila.get(3)?,
                        y: fila.get(4)?,
                    }),
                    None => None,
                };
                Ok(LugarWidget {
                    cuadro: CUADROS
                        .iter()
                        .find(|(_, texto)| *texto == cuadro)
                        .map_or(Cuadro::ArribaIzquierda, |(cuadro, _)| *cuadro),
                    monitor: fila.get(1)?,
                    ultimo,
                })
            },
        )?;
        Ok(lugar)
    }

    /// Elige en qué cuadro y en qué monitor aparece.
    pub fn elegir_lugar_widget(&self, cuadro: Cuadro, monitor: Option<&str>) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE widget SET cuadro = ?1, monitor = ?2",
            params![cuadro.texto(), monitor],
        )?)
    }

    /// Recuerda dónde se ha dejado.
    pub fn recordar_sitio_widget(&self, sitio: &UltimoSitio) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE widget SET ultimo_monitor = ?1, ultimo_x = ?2, ultimo_y = ?3",
            params![sitio.monitor, sitio.x, sitio.y],
        )?)
    }
}

/// Comprueba que había un widget que cambiar.
fn exigir_uno(cambiados: usize) -> Resultado<()> {
    if cambiados == 0 {
        return Err(ErrorDatos::NoValido("No se encuentra el widget."));
    }
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;

    #[test]
    fn de_fabrica_aparece_arriba_a_la_izquierda_del_principal() {
        let lugar = en_memoria().lugar_widget().unwrap();
        assert_eq!(lugar.cuadro, Cuadro::ArribaIzquierda);
        assert_eq!((lugar.monitor, lugar.ultimo), (None, None));
    }

    #[test]
    fn recuerda_lo_elegido_y_lo_ultimo_por_separado() {
        let base = en_memoria();
        let sitio = UltimoSitio {
            monitor: "B".into(),
            x: -5,
            y: 300,
        };
        base.recordar_sitio_widget(&sitio).unwrap();
        // Todos los nombres los admite la tabla y vuelven iguales
        for (cuadro, _) in CUADROS {
            base.elegir_lugar_widget(cuadro, Some("A")).unwrap();
            let lugar = base.lugar_widget().unwrap();
            assert_eq!(lugar.cuadro, cuadro);
            assert_eq!(lugar.monitor.as_deref(), Some("A"));
            assert_eq!(lugar.ultimo.as_ref(), Some(&sitio));
        }
    }

    #[test]
    fn la_chincheta_se_recuerda() {
        let base = en_memoria();
        assert!(!base.widget_fijado().unwrap());
        base.fijar_widget(true).unwrap();
        assert!(base.widget_fijado().unwrap());
    }
}
