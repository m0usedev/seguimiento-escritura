//! Las etiquetas y a qué se ponen: proyectos, plantillas, sesiones, campos propios y
//! objetivos.

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use crate::{Base, ErrorDatos, Resultado};

/// Una etiqueta.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Etiqueta {
    pub id: i64,
    pub nombre: String,
    /// El único proyecto en el que sale. Vacío si es general.
    pub proyecto_id: Option<i64>,
}

/// Cuántos sitios se nombran al explicar dónde se usa una etiqueta.
const SITIOS_A_LA_VISTA: usize = 4;

impl Base {
    /// Todas las etiquetas, por orden alfabético.
    pub fn etiquetas(&self) -> Resultado<Vec<Etiqueta>> {
        let mut consulta = self.conexion.prepare(
            "SELECT e.id, e.nombre, e.proyecto_id
             FROM etiqueta e LEFT JOIN proyecto p ON p.id = e.proyecto_id
             WHERE e.borrado_en IS NULL AND p.borrado_en IS NULL
             ORDER BY e.nombre COLLATE NOCASE, e.id",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Etiqueta {
                id: fila.get(0)?,
                nombre: fila.get(1)?,
                proyecto_id: fila.get(2)?,
            })
        })?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Crea una etiqueta, general o de un proyecto, y devuelve su número.
    pub fn crear_etiqueta(&self, nombre: &str, proyecto: Option<i64>) -> Resultado<i64> {
        let nombre = nombre_valido(nombre)?;
        comprobar_libre(&self.conexion, nombre, proyecto, None)?;
        self.conexion.execute(
            "INSERT INTO etiqueta (nombre, proyecto_id) VALUES (?1, ?2)",
            params![nombre, proyecto],
        )?;
        Ok(self.conexion.last_insert_rowid())
    }

    /// Cambia el nombre de una etiqueta y dónde sale: en un proyecto o, vacío, en todos.
    ///
    /// No se puede dejar en un proyecto si se usa fuera de él: allí dejaría de verse.
    pub fn editar_etiqueta(
        &mut self,
        id: i64,
        nombre: &str,
        proyecto: Option<i64>,
    ) -> Resultado<()> {
        let nombre = nombre_valido(nombre)?;
        let transaccion = self.conexion.transaction()?;
        comprobar_libre(&transaccion, nombre, proyecto, Some(id))?;
        if let Some(proyecto) = proyecto {
            comprobar_sin_usar_fuera(&transaccion, id, proyecto)?;
        }
        transaccion.execute(
            "UPDATE etiqueta SET nombre = ?2, proyecto_id = ?3 WHERE id = ?1",
            params![id, nombre, proyecto],
        )?;
        transaccion.commit()?;
        Ok(())
    }
}

/// Falla si ese nombre ya lo tiene otra etiqueta que se vería a la vez: una general se ve en
/// todas partes, y una de un proyecto, solo en él. `salvo` es la que se está cambiando.
fn comprobar_libre(
    conexion: &Connection,
    nombre: &str,
    proyecto: Option<i64>,
    salvo: Option<i64>,
) -> Resultado<()> {
    let repetida: Option<(bool, Option<String>)> = conexion
        .query_row(
            "SELECT e.borrado_en IS NOT NULL, p.nombre
             FROM etiqueta e LEFT JOIN proyecto p ON p.id = e.proyecto_id
             WHERE e.nombre = ?1 AND e.id IS NOT ?3
               AND (e.proyecto_id IS NULL OR ?2 IS NULL OR e.proyecto_id = ?2)
             ORDER BY e.borrado_en IS NOT NULL LIMIT 1",
            params![nombre, proyecto, salvo],
            |fila| Ok((fila.get(0)?, fila.get(1)?)),
        )
        .optional()?;
    let Some((en_la_papelera, su_proyecto)) = repetida else {
        return Ok(());
    };
    let de_quien = match su_proyecto {
        Some(nombre) => format!("en «{nombre}»"),
        None => "general".into(),
    };
    Err(ErrorDatos::Explicado(if en_la_papelera {
        format!(
            "Hay una etiqueta {de_quien} con ese nombre en la papelera. Recupérala o elimínala antes."
        )
    } else {
        format!("Ya hay una etiqueta {de_quien} con ese nombre.")
    }))
}

/// Falla si una etiqueta se usa fuera de un proyecto, y dice dónde. Cuenta también lo que
/// está en la papelera, que puede volver.
fn comprobar_sin_usar_fuera(conexion: &Connection, id: i64, proyecto: i64) -> Resultado<()> {
    let mut consulta = conexion.prepare(
        "SELECT 'sesiones de «' || p.nombre || '»' FROM sesion_etiqueta u
           JOIN sesion s ON s.id = u.sesion_id JOIN proyecto p ON p.id = s.proyecto_id
           WHERE u.etiqueta_id = ?1 AND p.id <> ?2
         UNION
         SELECT 'campos de «' || p.nombre || '»' FROM campo_etiqueta u
           JOIN campo c ON c.id = u.campo_id JOIN proyecto p ON p.id = c.proyecto_id
           WHERE u.etiqueta_id = ?1 AND p.id <> ?2
         UNION
         SELECT 'la ficha de «' || p.nombre || '»' FROM proyecto_etiqueta u
           JOIN proyecto p ON p.id = u.proyecto_id WHERE u.etiqueta_id = ?1
         UNION
         SELECT 'la plantilla «' || t.nombre || '»' || coalesce(' de «' || p.nombre || '»', '')
           FROM plantilla_etiqueta u JOIN plantilla t ON t.id = u.plantilla_id
           LEFT JOIN proyecto p ON p.id = t.proyecto_id
           WHERE u.etiqueta_id = ?1 AND t.proyecto_id IS NOT ?2
         UNION
         SELECT 'el objetivo «' || o.nombre || '»' FROM objetivo_etiqueta u
           JOIN objetivo o ON o.id = u.objetivo_id
           WHERE u.etiqueta_id = ?1 AND o.proyecto_id IS NOT ?2",
    )?;
    let sitios: Vec<String> = consulta
        .query_map([id, proyecto], |fila| fila.get(0))?
        .collect::<Result<_, _>>()?;
    if sitios.is_empty() {
        return Ok(());
    }
    let mut lista = sitios[..sitios.len().min(SITIOS_A_LA_VISTA)].join(", ");
    if sitios.len() > SITIOS_A_LA_VISTA {
        lista.push_str(" y más sitios");
    }
    Err(ErrorDatos::Explicado(format!(
        "No puede ser solo de ese proyecto, porque también está en: {lista}."
    )))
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
pub(crate) const ETIQUETAS_DE_OBJETIVO: Union = Union {
    tabla: "objetivo_etiqueta",
    dueno: "objetivo_id",
    elemento: "etiqueta_id",
    visibles: SIN_BORRAR,
};
pub(crate) const ETIQUETAS_DE_CALENDARIO: Union = Union {
    tabla: "calendario_etiqueta",
    dueno: "calendario_id",
    elemento: "etiqueta_id",
    visibles: SIN_BORRAR,
};
pub(crate) const ETIQUETAS_DE_GRAFICA: Union = Union {
    tabla: "grafica_etiqueta",
    dueno: "grafica_id",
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
        let mut consulta = conexion.prepare_cached(&format!(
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

    /// Quita a un dueño las etiquetas que son de otro proyecto: no saldrían en él. Sin
    /// proyecto, solo se queda con las generales. Se usa dentro de una transacción.
    pub fn quitar_ajenas(
        &self,
        conexion: &Connection,
        dueno: i64,
        proyecto: Option<i64>,
    ) -> Resultado<()> {
        conexion.execute(
            &format!(
                "DELETE FROM {} WHERE {} = ?1 AND {} IN (SELECT id FROM etiqueta
                   WHERE proyecto_id IS NOT NULL AND proyecto_id IS NOT ?2)",
                self.tabla, self.dueno, self.elemento
            ),
            params![dueno, proyecto],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod pruebas {
    use crate::base::pruebas::en_memoria;
    use crate::papelera::Tipo;
    use crate::plantillas::pruebas::plantilla;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha;
    use crate::sesiones::Cierre;

    #[test]
    fn se_crean_se_renombran_y_no_se_repiten() {
        let mut base = en_memoria();
        let borrador = base.crear_etiqueta(" borrador ", None).unwrap();
        base.crear_etiqueta("Personajes", None).unwrap();
        assert!(base.crear_etiqueta("borrador", None).is_err());
        assert!(base.crear_etiqueta("  ", None).is_err());
        base.editar_etiqueta(borrador, "revisión", None).unwrap();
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
        let etiqueta = base.crear_etiqueta("borrador", None).unwrap();
        let mut novela = ficha("Novela", 0);
        novela.etiquetas = vec![etiqueta];
        let proyecto = base.crear_proyecto(&novela, 0).unwrap();
        assert_eq!(base.proyectos().unwrap()[0].etiquetas, [etiqueta]);

        base.borrar(Tipo::Etiqueta, etiqueta, 0).unwrap();
        assert!(base.etiquetas().unwrap().is_empty());
        assert!(base.proyectos().unwrap()[0].etiquetas.is_empty());
        assert!(base.crear_etiqueta("borrador", None).is_err());
        // Guardar el proyecto mientras tanto no la pierde.
        base.editar_proyecto(proyecto, &ficha("Novela", 0)).unwrap();

        base.recuperar(Tipo::Etiqueta, etiqueta).unwrap();
        assert_eq!(base.proyectos().unwrap()[0].etiquetas, [etiqueta]);
        base.borrar(Tipo::Etiqueta, etiqueta, 0).unwrap();
        base.eliminar(Tipo::Etiqueta, etiqueta).unwrap();
        assert!(base.crear_etiqueta("borrador", None).is_ok());
        assert!(base.proyectos().unwrap()[0].etiquetas.is_empty());
    }

    #[test]
    fn cada_proyecto_puede_tener_la_suya_con_el_mismo_nombre() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let otro = base.crear_proyecto(&ficha("Otro", 0), 0).unwrap();
        let suya = base.crear_etiqueta("borrador", Some(libro)).unwrap();
        base.crear_etiqueta("borrador", Some(otro)).unwrap();
        assert!(base.crear_etiqueta("borrador", Some(libro)).is_err());
        // Una general se vería junto a ellas.
        let fallo = base.crear_etiqueta("borrador", None).unwrap_err();
        assert_eq!(
            fallo.to_string(),
            "Ya hay una etiqueta en «Libro» con ese nombre."
        );
        base.crear_etiqueta("esquema", None).unwrap();
        assert!(base.crear_etiqueta("esquema", Some(libro)).is_err());
        assert!(base.editar_etiqueta(suya, "borrador", None).is_err());
        base.editar_etiqueta(suya, "borrador-1", None).unwrap();
        assert_eq!(base.etiquetas().unwrap()[1].proyecto_id, None);
    }

    #[test]
    fn solo_pasa_a_un_proyecto_si_no_se_usa_fuera() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let etiqueta = base.crear_etiqueta("borrador", None).unwrap();
        let mut otro = ficha("Otro", 0);
        otro.etiquetas = vec![etiqueta];
        let otro_id = base.crear_proyecto(&otro, 0).unwrap();
        let mut opciones = Opciones::por_defecto(vec![]);
        opciones.etiquetas = vec![etiqueta];
        let mananas = base
            .guardar_plantilla(None, &plantilla("Mañanas", opciones))
            .unwrap();
        let fallo = base
            .editar_etiqueta(etiqueta, "borrador", Some(libro))
            .unwrap_err();
        assert!(fallo
            .to_string()
            .ends_with("está en: la ficha de «Otro», la plantilla «Mañanas»."));

        base.editar_proyecto(otro_id, &ficha("Otro", 0)).unwrap();
        base.borrar(Tipo::Plantilla, mananas, 0).unwrap();
        base.eliminar(Tipo::Plantilla, mananas).unwrap();
        base.editar_etiqueta(etiqueta, "borrador", Some(libro))
            .unwrap();
        assert_eq!(base.etiquetas().unwrap()[0].proyecto_id, Some(libro));
    }

    #[test]
    fn no_sale_fuera_de_su_proyecto() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let otro = base.crear_proyecto(&ficha("Otro", 0), 0).unwrap();
        let suya = base.crear_etiqueta("borrador", Some(libro)).unwrap();
        let general = base.crear_etiqueta("esquema", None).unwrap();
        let mut opciones = Opciones::por_defecto(vec![]);
        opciones.etiquetas = vec![suya, general];

        // Una plantilla sin proyecto fijo solo se queda con las generales.
        let mut mananas = plantilla("Mañanas", opciones.clone());
        base.guardar_plantilla(None, &mananas).unwrap();
        mananas.proyecto_id = Some(libro);
        mananas.nombre = "Tardes".into();
        base.guardar_plantilla(None, &mananas).unwrap();
        let plantillas = base.plantillas().unwrap();
        assert_eq!(plantillas[0].ficha.opciones.etiquetas, [general]);
        assert_eq!(plantillas[1].ficha.opciones.etiquetas, [suya, general]);

        // Una sesión que cambia de proyecto la pierde.
        let sesion = base.iniciar_sesion(libro, None, &opciones, 1_000).unwrap();
        let cierre = Cierre {
            etiquetas: vec![suya, general],
            ..Cierre::default()
        };
        base.finalizar_sesion(sesion, 1_060, &cierre, 1_060)
            .unwrap();
        assert_eq!(
            base.ficha_sesion(sesion).unwrap().etiquetas,
            [suya, general]
        );
        base.editar_sesion(sesion, otro, &cierre).unwrap();
        assert_eq!(base.ficha_sesion(sesion).unwrap().etiquetas, [general]);
    }

    #[test]
    fn va_y_vuelve_con_su_proyecto() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let suya = base.crear_etiqueta("borrador", Some(libro)).unwrap();
        base.borrar(Tipo::Proyecto, libro, 0).unwrap();
        assert!(base.etiquetas().unwrap().is_empty());
        base.recuperar(Tipo::Proyecto, libro).unwrap();
        assert_eq!(base.etiquetas().unwrap().len(), 1);

        base.borrar(Tipo::Etiqueta, suya, 0).unwrap();
        base.borrar(Tipo::Proyecto, libro, 0).unwrap();
        assert!(base.recuperar(Tipo::Etiqueta, suya).is_err());
        base.eliminar(Tipo::Proyecto, libro).unwrap();
        assert!(base.papelera(5).unwrap().is_empty());
    }
}
