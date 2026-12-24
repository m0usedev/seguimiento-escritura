//! Las etiquetas y a qué se ponen: proyectos, plantillas y sesiones.

use rusqlite::{params, Connection};
use serde::Serialize;

use crate::error::si_se_repite;
use crate::{Base, ErrorDatos, Resultado};

/// Una etiqueta.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Etiqueta {
    pub id: i64,
    pub nombre: String,
}

const NOMBRE_REPETIDO: &str = "Ya hay una etiqueta con ese nombre.";

impl Base {
    /// Todas las etiquetas, por orden alfabético.
    pub fn etiquetas(&self) -> Resultado<Vec<Etiqueta>> {
        let mut consulta = self
            .conexion
            .prepare("SELECT id, nombre FROM etiqueta ORDER BY nombre COLLATE NOCASE")?;
        let filas = consulta.query_map([], |fila| {
            Ok(Etiqueta {
                id: fila.get(0)?,
                nombre: fila.get(1)?,
            })
        })?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Crea una etiqueta y devuelve su número.
    pub fn crear_etiqueta(&self, nombre: &str) -> Resultado<i64> {
        self.conexion
            .execute(
                "INSERT INTO etiqueta (nombre) VALUES (?1)",
                [nombre_valido(nombre)?],
            )
            .map_err(|error| si_se_repite(error, NOMBRE_REPETIDO))?;
        Ok(self.conexion.last_insert_rowid())
    }

    /// Cambia el nombre de una etiqueta en todos los sitios donde esté puesta.
    pub fn renombrar_etiqueta(&self, id: i64, nombre: &str) -> Resultado<()> {
        self.conexion
            .execute(
                "UPDATE etiqueta SET nombre = ?2 WHERE id = ?1",
                params![id, nombre_valido(nombre)?],
            )
            .map_err(|error| si_se_repite(error, NOMBRE_REPETIDO))?;
        Ok(())
    }

    /// Borra una etiqueta y la quita de donde esté puesta.
    pub fn borrar_etiqueta(&self, id: i64) -> Resultado<()> {
        self.conexion
            .execute("DELETE FROM etiqueta WHERE id = ?1", [id])?;
        Ok(())
    }
}

fn nombre_valido(nombre: &str) -> Resultado<&str> {
    let nombre = nombre.trim();
    if nombre.is_empty() {
        return Err(ErrorDatos::NoValido("La etiqueta necesita un nombre."));
    }
    Ok(nombre)
}

/// Una tabla que une dos cosas, como un proyecto y sus etiquetas.
///
/// Los nombres están fijados aquí y nunca vienen de fuera. Por eso se pueden escribir
/// dentro del SQL, que no admite nombres de tabla como parámetros.
pub(crate) struct Union {
    tabla: &'static str,
    dueno: &'static str,
    elemento: &'static str,
}

pub(crate) const ETIQUETAS_DE_PROYECTO: Union = Union {
    tabla: "proyecto_etiqueta",
    dueno: "proyecto_id",
    elemento: "etiqueta_id",
};
pub(crate) const ETIQUETAS_DE_PLANTILLA: Union = Union {
    tabla: "plantilla_etiqueta",
    dueno: "plantilla_id",
    elemento: "etiqueta_id",
};
pub(crate) const ETIQUETAS_DE_SESION: Union = Union {
    tabla: "sesion_etiqueta",
    dueno: "sesion_id",
    elemento: "etiqueta_id",
};
pub(crate) const APLICACIONES_DE_PLANTILLA: Union = Union {
    tabla: "plantilla_aplicacion",
    dueno: "plantilla_id",
    elemento: "aplicacion_id",
};
pub(crate) const APLICACIONES_DE_SESION: Union = Union {
    tabla: "sesion_aplicacion",
    dueno: "sesion_id",
    elemento: "aplicacion_id",
};

impl Union {
    /// Los elementos unidos a un dueño.
    pub fn leer(&self, conexion: &Connection, dueno: i64) -> Resultado<Vec<i64>> {
        let mut consulta = conexion.prepare(&format!(
            "SELECT {} FROM {} WHERE {} = ?1 ORDER BY 1",
            self.elemento, self.tabla, self.dueno
        ))?;
        let filas = consulta.query_map([dueno], |fila| fila.get(0))?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Sustituye los elementos unidos a un dueño. Se usa dentro de una transacción.
    pub fn cambiar(&self, conexion: &Connection, dueno: i64, elementos: &[i64]) -> Resultado<()> {
        conexion.execute(
            &format!("DELETE FROM {} WHERE {} = ?1", self.tabla, self.dueno),
            [dueno],
        )?;
        for elemento in elementos {
            conexion.execute(
                &format!(
                    "INSERT OR IGNORE INTO {} ({}, {}) VALUES (?1, ?2)",
                    self.tabla, self.dueno, self.elemento
                ),
                params![dueno, elemento],
            )?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod pruebas {
    use crate::base::pruebas::en_memoria;
    use crate::proyectos::pruebas::ficha;

    #[test]
    fn se_crean_se_renombran_y_no_se_repiten() {
        let base = en_memoria();
        let borrador = base.crear_etiqueta(" borrador ").unwrap();
        base.crear_etiqueta("Personajes").unwrap();
        assert!(base.crear_etiqueta("borrador").is_err());
        assert!(base.crear_etiqueta("  ").is_err());
        base.renombrar_etiqueta(borrador, "revisión").unwrap();
        let nombres: Vec<String> = base
            .etiquetas()
            .unwrap()
            .into_iter()
            .map(|etiqueta| etiqueta.nombre)
            .collect();
        assert_eq!(nombres, ["Personajes", "revisión"]);
    }

    #[test]
    fn borrar_una_la_quita_de_sus_proyectos() {
        let mut base = en_memoria();
        let etiqueta = base.crear_etiqueta("borrador").unwrap();
        let mut novela = ficha("Novela", 0);
        novela.etiquetas = vec![etiqueta];
        base.crear_proyecto(&novela, 0).unwrap();
        assert_eq!(base.proyectos().unwrap()[0].etiquetas, [etiqueta]);
        base.borrar_etiqueta(etiqueta).unwrap();
        assert!(base.proyectos().unwrap()[0].etiquetas.is_empty());
    }
}
