//! Preferencias generales, como pares de clave y valor.

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::{Base, ErrorDatos, Resultado};

/// Proyecto con el que empieza la próxima sesión.
const PROYECTO_ACTUAL: &str = "proyecto_actual";

/// Los sonidos y el movimiento de la interfaz. Las alarmas de las metas van aparte, en
/// cada plantilla.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Preferencias {
    /// Apaga o enciende los tres grupos a la vez.
    pub sonido: bool,
    /// De 0 a 100.
    pub volumen: i64,
    pub sonido_botones: bool,
    pub sonido_hitos: bool,
    pub sonido_premios: bool,
    pub reducir_movimiento: bool,
    /// Cada cuántas palabras hay un hito. Con 0 no hay ninguno.
    pub palabras_por_hito: i64,
}

impl Default for Preferencias {
    fn default() -> Self {
        Self {
            sonido: true,
            volumen: 60,
            sonido_botones: false,
            sonido_hitos: true,
            sonido_premios: true,
            reducir_movimiento: false,
            palabras_por_hito: 100,
        }
    }
}

impl Base {
    /// Lee un ajuste. `None` si nunca se ha guardado.
    pub fn ajuste(&self, clave: &str) -> Resultado<Option<String>> {
        let valor = self
            .conexion
            .query_row(
                "SELECT valor FROM ajuste WHERE clave = ?1",
                [clave],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(valor)
    }

    /// Guarda un ajuste o cambia el que hubiera.
    pub fn guardar_ajuste(&self, clave: &str, valor: &str) -> Resultado<()> {
        self.conexion.execute(
            "INSERT INTO ajuste (clave, valor) VALUES (?1, ?2)
             ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor",
            params![clave, valor],
        )?;
        Ok(())
    }

    /// Las preferencias guardadas. Las que nunca se han tocado salen con su valor de fábrica.
    pub fn preferencias(&self) -> Resultado<Preferencias> {
        let fabrica = Preferencias::default();
        Ok(Preferencias {
            sonido: self.si_o_no("sonido", fabrica.sonido)?,
            volumen: self.numero("volumen", fabrica.volumen)?,
            sonido_botones: self.si_o_no("sonido_botones", fabrica.sonido_botones)?,
            sonido_hitos: self.si_o_no("sonido_hitos", fabrica.sonido_hitos)?,
            sonido_premios: self.si_o_no("sonido_premios", fabrica.sonido_premios)?,
            reducir_movimiento: self.si_o_no("reducir_movimiento", fabrica.reducir_movimiento)?,
            palabras_por_hito: self.numero("palabras_por_hito", fabrica.palabras_por_hito)?,
        })
    }

    /// Guarda todas las preferencias.
    pub fn guardar_preferencias(&self, nuevas: &Preferencias) -> Resultado<()> {
        if !(0..=100).contains(&nuevas.volumen) {
            return Err(ErrorDatos::NoValido("El volumen va de 0 a 100."));
        }
        if !(0..=100_000).contains(&nuevas.palabras_por_hito) {
            return Err(ErrorDatos::NoValido(
                "Las palabras entre hitos van de 0 a 100.000.",
            ));
        }
        for (clave, valor) in [
            ("sonido", i64::from(nuevas.sonido)),
            ("volumen", nuevas.volumen),
            ("sonido_botones", i64::from(nuevas.sonido_botones)),
            ("sonido_hitos", i64::from(nuevas.sonido_hitos)),
            ("sonido_premios", i64::from(nuevas.sonido_premios)),
            ("reducir_movimiento", i64::from(nuevas.reducir_movimiento)),
            ("palabras_por_hito", nuevas.palabras_por_hito),
        ] {
            self.guardar_ajuste(clave, &valor.to_string())?;
        }
        Ok(())
    }

    /// Un ajuste que es un número. Si falta o no se entiende, vale `si_falta`.
    fn numero(&self, clave: &str, si_falta: i64) -> Resultado<i64> {
        let guardado = self.ajuste(clave)?;
        Ok(guardado
            .and_then(|valor| valor.parse().ok())
            .unwrap_or(si_falta))
    }

    /// Un ajuste que se guarda como «1» o «0».
    fn si_o_no(&self, clave: &str, si_falta: bool) -> Resultado<bool> {
        Ok(self.numero(clave, i64::from(si_falta))? != 0)
    }

    /// Número del proyecto elegido, si todavía existe y no está archivado.
    pub fn proyecto_actual(&self) -> Resultado<Option<i64>> {
        let proyecto = self
            .conexion
            .query_row(
                "SELECT p.id FROM ajuste a JOIN proyecto p ON p.id = a.valor
                 WHERE a.clave = ?1 AND p.archivado = 0",
                [PROYECTO_ACTUAL],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(proyecto)
    }

    /// Elige el proyecto de las próximas sesiones.
    pub fn elegir_proyecto(&self, proyecto: i64) -> Resultado<()> {
        self.guardar_ajuste(PROYECTO_ACTUAL, &proyecto.to_string())
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;

    #[test]
    fn las_preferencias_salen_de_fabrica_y_se_recuerdan() {
        let base = en_memoria();
        assert_eq!(base.preferencias().unwrap(), Preferencias::default());
        let nuevas = Preferencias {
            volumen: 0,
            sonido_botones: true,
            sonido_hitos: false,
            palabras_por_hito: 250,
            ..Preferencias::default()
        };
        base.guardar_preferencias(&nuevas).unwrap();
        assert_eq!(base.preferencias().unwrap(), nuevas);
    }

    #[test]
    fn no_guarda_preferencias_imposibles() {
        let base = en_memoria();
        for mala in [
            Preferencias {
                volumen: 101,
                ..Preferencias::default()
            },
            Preferencias {
                palabras_por_hito: -1,
                ..Preferencias::default()
            },
        ] {
            assert!(base.guardar_preferencias(&mala).is_err());
        }
        assert_eq!(base.preferencias().unwrap(), Preferencias::default());
    }
}
