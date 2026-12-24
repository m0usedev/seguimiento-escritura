//! Preferencias generales, como pares de clave y valor.

use rusqlite::{params, OptionalExtension};

use crate::{Base, Resultado};

/// Proyecto con el que empieza la próxima sesión.
const PROYECTO_ACTUAL: &str = "proyecto_actual";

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
