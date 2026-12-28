//! Los programas en los que se escribe y su papel.

use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::error::si_se_repite;
use crate::objetivos::comprobar_sin_objetivos;
use crate::{Base, ErrorDatos, Resultado};

/// Qué papel tiene un programa durante una sesión.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Papel {
    /// Se cuentan sus palabras.
    Escritura,
    /// No se cuentan, pero usarlo no es salir de la sesión.
    Apoyo,
}

impl Papel {
    /// El nombre con el que se guarda.
    fn texto(self) -> &'static str {
        match self {
            Self::Escritura => "escritura",
            Self::Apoyo => "apoyo",
        }
    }
}

/// Un programa configurado.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Aplicacion {
    pub id: i64,
    pub nombre: String,
    pub ejecutable: String,
    pub papel: Papel,
}

impl Base {
    /// Las aplicaciones configuradas, por orden alfabético.
    pub fn aplicaciones(&self) -> Resultado<Vec<Aplicacion>> {
        let mut consulta = self.conexion.prepare(
            "SELECT id, nombre, ejecutable, papel FROM aplicacion
             ORDER BY nombre COLLATE NOCASE",
        )?;
        let filas = consulta.query_map([], |fila| {
            let papel: String = fila.get(3)?;
            Ok(Aplicacion {
                id: fila.get(0)?,
                nombre: fila.get(1)?,
                ejecutable: fila.get(2)?,
                // La base solo admite estos dos valores.
                papel: if papel == "apoyo" {
                    Papel::Apoyo
                } else {
                    Papel::Escritura
                },
            })
        })?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Añade una aplicación y devuelve su número.
    pub fn anadir_aplicacion(
        &self,
        nombre: &str,
        ejecutable: &str,
        papel: Papel,
    ) -> Resultado<i64> {
        let (nombre, ejecutable) = (nombre.trim(), ejecutable.trim());
        if nombre.is_empty() || ejecutable.is_empty() {
            return Err(ErrorDatos::NoValido("Falta el nombre de la aplicación."));
        }
        self.conexion
            .execute(
                "INSERT INTO aplicacion (nombre, ejecutable, papel) VALUES (?1, ?2, ?3)",
                params![nombre, ejecutable, papel.texto()],
            )
            .map_err(|error| si_se_repite(error, "Esa aplicación ya está en la lista."))?;
        Ok(self.conexion.last_insert_rowid())
    }

    /// Cambia el papel de una aplicación.
    pub fn cambiar_papel(&self, id: i64, papel: Papel) -> Resultado<()> {
        self.conexion.execute(
            "UPDATE aplicacion SET papel = ?2 WHERE id = ?1",
            params![id, papel.texto()],
        )?;
        Ok(())
    }

    /// Quita una aplicación. Sus palabras se conservan, pero sin saber de cuál eran.
    pub fn quitar_aplicacion(&self, id: i64) -> Resultado<()> {
        comprobar_sin_objetivos(&self.conexion, "o.aplicacion_id = ?1", id)?;
        self.conexion
            .execute("DELETE FROM aplicacion WHERE id = ?1", [id])?;
        Ok(())
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;

    #[test]
    fn anadir_cambiar_y_quitar() {
        let base = en_memoria();
        let id = base
            .anadir_aplicacion("Obsidian", "Obsidian.exe", Papel::Escritura)
            .unwrap();
        assert!(base
            .anadir_aplicacion("Otro", "Obsidian.exe", Papel::Apoyo)
            .is_err());

        base.cambiar_papel(id, Papel::Apoyo).unwrap();
        assert_eq!(base.aplicaciones().unwrap()[0].papel, Papel::Apoyo);

        base.quitar_aplicacion(id).unwrap();
        assert!(base.aplicaciones().unwrap().is_empty());
    }
}
