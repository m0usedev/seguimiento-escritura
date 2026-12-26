//! Los proyectos y sus totales.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::error::si_se_repite;
use crate::etiquetas::ETIQUETAS_DE_PROYECTO;
use crate::{Base, ErrorDatos, Resultado};

/// Un proyecto con su total ya calculado.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Proyecto {
    pub id: i64,
    pub nombre: String,
    pub color: String,
    pub archivado: bool,
    pub palabras_iniciales: i64,
    /// Palabras iniciales más todo el avance.
    pub total: i64,
    pub etiquetas: Vec<i64>,
}

/// Lo que se rellena al crear o editar un proyecto.
#[derive(Debug, Clone, Deserialize)]
pub struct FichaProyecto {
    pub nombre: String,
    pub color: String,
    pub palabras_iniciales: i64,
    pub etiquetas: Vec<i64>,
}

impl FichaProyecto {
    /// Comprueba la ficha y devuelve el nombre sin espacios a los lados.
    fn nombre_valido(&self) -> Resultado<&str> {
        let nombre = self.nombre.trim();
        if nombre.is_empty() {
            return Err(ErrorDatos::NoValido("El proyecto necesita un nombre."));
        }
        if self.palabras_iniciales < 0 {
            return Err(ErrorDatos::NoValido(
                "Las palabras iniciales no pueden ser negativas.",
            ));
        }
        let cifras = self.color.strip_prefix('#').unwrap_or_default();
        if cifras.len() != 6 || !cifras.chars().all(|cifra| cifra.is_ascii_hexdigit()) {
            return Err(ErrorDatos::NoValido("El color no es válido."));
        }
        Ok(nombre)
    }
}

const NOMBRE_REPETIDO: &str = "Ya hay un proyecto con ese nombre.";
const NOMBRE_EN_LA_PAPELERA: &str =
    "Hay un proyecto con ese nombre en la papelera. Recupéralo o elimínalo antes.";

impl Base {
    /// Todos los proyectos por orden alfabético, los archivados al final.
    pub fn proyectos(&self) -> Resultado<Vec<Proyecto>> {
        let mut consulta = self.conexion.prepare(
            "SELECT p.id, p.nombre, p.color, p.archivado, p.palabras_iniciales,
               p.palabras_iniciales
                 + coalesce(sum(r.escritas + r.pegadas - r.borradas), 0)
             FROM proyecto p
             LEFT JOIN v_registro r ON r.proyecto_id = p.id
             WHERE p.borrado_en IS NULL
             GROUP BY p.id
             ORDER BY p.archivado, p.nombre COLLATE NOCASE",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Proyecto {
                id: fila.get(0)?,
                nombre: fila.get(1)?,
                color: fila.get(2)?,
                archivado: fila.get(3)?,
                palabras_iniciales: fila.get(4)?,
                total: fila.get(5)?,
                etiquetas: Vec::new(),
            })
        })?;
        let mut proyectos: Vec<Proyecto> = filas.collect::<Result<_, _>>()?;
        for proyecto in &mut proyectos {
            proyecto.etiquetas = ETIQUETAS_DE_PROYECTO.leer(&self.conexion, proyecto.id)?;
        }
        Ok(proyectos)
    }

    /// Crea un proyecto y devuelve su número.
    pub fn crear_proyecto(&mut self, ficha: &FichaProyecto, ahora: i64) -> Resultado<i64> {
        let nombre = ficha.nombre_valido()?;
        let transaccion = self.conexion.transaction()?;
        let motivo = motivo_repetido(&transaccion, nombre)?;
        transaccion
            .execute(
                "INSERT INTO proyecto (nombre, color, palabras_iniciales, creado_en)
                 VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%SZ', ?4, 'unixepoch'))",
                params![nombre, ficha.color, ficha.palabras_iniciales, ahora],
            )
            .map_err(|error| si_se_repite(error, motivo))?;
        let numero = transaccion.last_insert_rowid();
        ETIQUETAS_DE_PROYECTO.cambiar(&transaccion, numero, &ficha.etiquetas)?;
        ETIQUETAS_DE_PROYECTO.quitar_ajenas(&transaccion, numero, None)?;
        transaccion.commit()?;
        Ok(numero)
    }

    /// Cambia los datos de un proyecto.
    pub fn editar_proyecto(&mut self, id: i64, ficha: &FichaProyecto) -> Resultado<()> {
        let nombre = ficha.nombre_valido()?;
        let transaccion = self.conexion.transaction()?;
        let motivo = motivo_repetido(&transaccion, nombre)?;
        transaccion
            .execute(
                "UPDATE proyecto SET nombre = ?2, color = ?3, palabras_iniciales = ?4
                 WHERE id = ?1",
                params![id, nombre, ficha.color, ficha.palabras_iniciales],
            )
            .map_err(|error| si_se_repite(error, motivo))?;
        ETIQUETAS_DE_PROYECTO.cambiar(&transaccion, id, &ficha.etiquetas)?;
        ETIQUETAS_DE_PROYECTO.quitar_ajenas(&transaccion, id, None)?;
        transaccion.commit()?;
        Ok(())
    }

    /// Archiva o recupera un proyecto. Sus registros no se tocan.
    pub fn archivar_proyecto(&self, id: i64, archivado: bool) -> Resultado<()> {
        self.conexion.execute(
            "UPDATE proyecto SET archivado = ?2 WHERE id = ?1",
            params![id, archivado],
        )?;
        Ok(())
    }
}

/// Qué decir si ese nombre ya existe: el otro puede estar a la vista o en la papelera.
fn motivo_repetido(conexion: &Connection, nombre: &str) -> Resultado<&'static str> {
    let en_la_papelera: bool = conexion.query_row(
        "SELECT EXISTS (SELECT 1 FROM proyecto WHERE nombre = ?1 AND borrado_en IS NOT NULL)",
        [nombre],
        |fila| fila.get(0),
    )?;
    Ok(if en_la_papelera {
        NOMBRE_EN_LA_PAPELERA
    } else {
        NOMBRE_REPETIDO
    })
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::papelera::Tipo;

    pub fn ficha(nombre: &str, palabras_iniciales: i64) -> FichaProyecto {
        FichaProyecto {
            nombre: nombre.into(),
            color: "#1f6f5c".into(),
            palabras_iniciales,
            etiquetas: Vec::new(),
        }
    }

    #[test]
    fn el_total_incluye_las_palabras_iniciales() {
        let mut base = en_memoria();
        base.crear_proyecto(&ficha("  Novela  ", 100), 0).unwrap();
        let proyectos = base.proyectos().unwrap();
        assert_eq!(proyectos[0].nombre, "Novela");
        assert_eq!(proyectos[0].total, 100);
    }

    #[test]
    fn no_acepta_fichas_mal_rellenas_ni_nombres_repetidos() {
        let mut base = en_memoria();
        base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        assert!(base.crear_proyecto(&ficha(" ", 0), 0).is_err());
        assert!(base.crear_proyecto(&ficha("Otra", -1), 0).is_err());
        let mut sin_color = ficha("Otra", 0);
        sin_color.color = "verde".into();
        assert!(base.crear_proyecto(&sin_color, 0).is_err());

        let repetido = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap_err();
        assert_eq!(repetido.to_string(), NOMBRE_REPETIDO);

        let novela = base.proyectos().unwrap()[0].id;
        base.borrar(Tipo::Proyecto, novela, 0).unwrap();
        let repetido = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap_err();
        assert_eq!(repetido.to_string(), NOMBRE_EN_LA_PAPELERA);
    }

    #[test]
    fn editar_y_archivar() {
        let mut base = en_memoria();
        let id = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        base.elegir_proyecto(id).unwrap();
        base.editar_proyecto(id, &ficha("Cuento", 50)).unwrap();
        assert_eq!(base.proyectos().unwrap()[0].nombre, "Cuento");
        assert_eq!(base.proyecto_actual().unwrap(), Some(id));

        base.archivar_proyecto(id, true).unwrap();
        assert!(base.proyectos().unwrap()[0].archivado);
        assert_eq!(base.proyecto_actual().unwrap(), None);
    }
}
