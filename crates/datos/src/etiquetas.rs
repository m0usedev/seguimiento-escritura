//! Las etiquetas y a qué se ponen: proyectos, plantillas, sesiones y campos propios.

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
const NOMBRE_EN_LA_PAPELERA: &str =
    "Hay una etiqueta con ese nombre en la papelera. Recupérala o elimínala antes.";

impl Base {
    /// Todas las etiquetas, por orden alfabético.
    pub fn etiquetas(&self) -> Resultado<Vec<Etiqueta>> {
        let mut consulta = self
            .conexion
            .prepare("SELECT id, nombre FROM etiqueta WHERE borrado_en IS NULL ORDER BY nombre COLLATE NOCASE")?;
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
        let nombre = nombre_valido(nombre)?;
        let motivo = self.motivo_repetido(nombre)?;
        self.conexion
            .execute("INSERT INTO etiqueta (nombre) VALUES (?1)", [nombre])
            .map_err(|error| si_se_repite(error, motivo))?;
        Ok(self.conexion.last_insert_rowid())
    }

    /// Cambia el nombre de una etiqueta en todos los sitios donde esté puesta.
    pub fn renombrar_etiqueta(&self, id: i64, nombre: &str) -> Resultado<()> {
        let nombre = nombre_valido(nombre)?;
        let motivo = self.motivo_repetido(nombre)?;
        self.conexion
            .execute(
                "UPDATE etiqueta SET nombre = ?2 WHERE id = ?1",
                params![id, nombre],
            )
            .map_err(|error| si_se_repite(error, motivo))?;
        Ok(())
    }

    /// Qué decir si ese nombre ya existe: la otra puede estar a la vista o en la papelera.
    fn motivo_repetido(&self, nombre: &str) -> Resultado<&'static str> {
        let en_la_papelera: bool = self.conexion.query_row(
            "SELECT EXISTS (SELECT 1 FROM etiqueta WHERE nombre = ?1 AND borrado_en IS NOT NULL)",
            [nombre],
            |fila| fila.get(0),
        )?;
        Ok(if en_la_papelera {
            NOMBRE_EN_LA_PAPELERA
        } else {
            NOMBRE_REPETIDO
        })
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
    /// Qué elementos se ven. Los que están en la papelera siguen unidos, pero no salen ni se
    /// quitan al guardar: así vuelven a su sitio si se recuperan.
    visibles: &'static str,
}

/// Las etiquetas que no están en la papelera.
const SIN_BORRAR: &str = "etiqueta_id IN (SELECT id FROM etiqueta WHERE borrado_en IS NULL)";

pub(crate) const ETIQUETAS_DE_PROYECTO: Union = Union {
    tabla: "proyecto_etiqueta",
    dueno: "proyecto_id",
    elemento: "etiqueta_id",
    visibles: SIN_BORRAR,
};
pub(crate) const ETIQUETAS_DE_PLANTILLA: Union = Union {
    tabla: "plantilla_etiqueta",
    dueno: "plantilla_id",
    elemento: "etiqueta_id",
    visibles: SIN_BORRAR,
};
pub(crate) const ETIQUETAS_DE_SESION: Union = Union {
    tabla: "sesion_etiqueta",
    dueno: "sesion_id",
    elemento: "etiqueta_id",
    visibles: SIN_BORRAR,
};
pub(crate) const ETIQUETAS_DE_CAMPO: Union = Union {
    tabla: "campo_etiqueta",
    dueno: "campo_id",
    elemento: "etiqueta_id",
    visibles: SIN_BORRAR,
};
pub(crate) const APLICACIONES_DE_PLANTILLA: Union = Union {
    tabla: "plantilla_aplicacion",
    dueno: "plantilla_id",
    elemento: "aplicacion_id",
    visibles: "TRUE",
};
pub(crate) const APLICACIONES_DE_SESION: Union = Union {
    tabla: "sesion_aplicacion",
    dueno: "sesion_id",
    elemento: "aplicacion_id",
    visibles: "TRUE",
};

impl Union {
    /// Los elementos unidos a un dueño.
    pub fn leer(&self, conexion: &Connection, dueno: i64) -> Resultado<Vec<i64>> {
        let mut consulta = conexion.prepare(&format!(
            "SELECT {} FROM {} WHERE {} = ?1 AND {} ORDER BY 1",
            self.elemento, self.tabla, self.dueno, self.visibles
        ))?;
        let filas = consulta.query_map([dueno], |fila| fila.get(0))?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Sustituye los elementos unidos a un dueño. Se usa dentro de una transacción.
    pub fn cambiar(&self, conexion: &Connection, dueno: i64, elementos: &[i64]) -> Resultado<()> {
        conexion.execute(
            &format!(
                "DELETE FROM {} WHERE {} = ?1 AND {}",
                self.tabla, self.dueno, self.visibles
            ),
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
    use crate::papelera::Tipo;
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
    fn borrada_no_se_ve_en_sus_proyectos_y_al_recuperarla_vuelve() {
        let mut base = en_memoria();
        let etiqueta = base.crear_etiqueta("borrador").unwrap();
        let mut novela = ficha("Novela", 0);
        novela.etiquetas = vec![etiqueta];
        let proyecto = base.crear_proyecto(&novela, 0).unwrap();
        assert_eq!(base.proyectos().unwrap()[0].etiquetas, [etiqueta]);

        base.borrar(Tipo::Etiqueta, etiqueta, 0).unwrap();
        assert!(base.etiquetas().unwrap().is_empty());
        assert!(base.proyectos().unwrap()[0].etiquetas.is_empty());
        assert!(base.crear_etiqueta("borrador").is_err());
        // Guardar el proyecto mientras tanto no la pierde.
        base.editar_proyecto(proyecto, &ficha("Novela", 0)).unwrap();

        base.recuperar(Tipo::Etiqueta, etiqueta).unwrap();
        assert_eq!(base.proyectos().unwrap()[0].etiquetas, [etiqueta]);
        base.borrar(Tipo::Etiqueta, etiqueta, 0).unwrap();
        base.eliminar(Tipo::Etiqueta, etiqueta).unwrap();
        assert!(base.crear_etiqueta("borrador").is_ok());
        assert!(base.proyectos().unwrap()[0].etiquetas.is_empty());
    }
}
