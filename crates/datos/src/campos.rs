//! Los campos propios: datos que se apuntan a mano en cada sesión, como las páginas.
//!
//! Un campo es de un proyecto y puede salir solo con ciertas etiquetas. Lo apuntado es lo
//! hecho en esa sesión, así que se puede sumar.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::error::si_se_repite;
use crate::etiquetas::ETIQUETAS_DE_CAMPO;
use crate::{Base, ErrorDatos, Resultado};

/// Un campo con sus totales.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Campo {
    pub id: i64,
    pub proyecto_id: i64,
    pub nombre: String,
    /// Las etiquetas con las que sale. Sin ninguna, sale siempre.
    pub etiquetas: Vec<i64>,
    /// Cada sesión cuenta una vez, aunque tenga varias de sus etiquetas.
    pub total: i64,
    pub por_etiqueta: Vec<TotalPorEtiqueta>,
    /// Lo de las sesiones que no tienen ninguna de esas etiquetas.
    pub resto: i64,
}

/// Lo que suma un campo en las sesiones con una etiqueta.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TotalPorEtiqueta {
    pub nombre: String,
    pub total: i64,
}

/// Lo que se rellena al crear o editar un campo.
#[derive(Debug, Clone, Deserialize)]
pub struct FichaCampo {
    pub nombre: String,
    pub etiquetas: Vec<i64>,
}

/// Lo apuntado en una sesión.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Valor {
    pub campo: i64,
    pub valor: i64,
}

const NOMBRE_REPETIDO: &str = "Este proyecto ya tiene un campo con ese nombre.";
const NOMBRE_EN_LA_PAPELERA: &str =
    "Este proyecto tiene un campo con ese nombre en la papelera. Recupéralo o elimínalo antes.";

/// Las etiquetas por las que se separa el campo `?1`: las suyas o, si no tiene, cualquiera.
const SEPARAN: &str = "SELECT e.id FROM etiqueta e
     WHERE e.borrado_en IS NULL AND (
       e.id IN (SELECT etiqueta_id FROM campo_etiqueta WHERE campo_id = ?1)
       OR NOT EXISTS (SELECT 1 FROM campo_etiqueta ce JOIN etiqueta suya
         ON suya.id = ce.etiqueta_id AND suya.borrado_en IS NULL WHERE ce.campo_id = ?1))";

impl Base {
    /// Los campos de todos los proyectos, por orden alfabético.
    pub fn campos(&self) -> Resultado<Vec<Campo>> {
        let mut consulta = self.conexion.prepare(
            "SELECT c.id, c.proyecto_id, c.nombre, coalesce(sum(v.valor), 0)
             FROM campo c JOIN proyecto p ON p.id = c.proyecto_id AND p.borrado_en IS NULL
             LEFT JOIN v_valor v ON v.campo_id = c.id
             WHERE c.borrado_en IS NULL
             GROUP BY c.id ORDER BY c.nombre COLLATE NOCASE, c.id",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Campo {
                id: fila.get(0)?,
                proyecto_id: fila.get(1)?,
                nombre: fila.get(2)?,
                etiquetas: Vec::new(),
                total: fila.get(3)?,
                por_etiqueta: Vec::new(),
                resto: 0,
            })
        })?;
        let mut campos: Vec<Campo> = filas.collect::<Result<_, _>>()?;
        for campo in &mut campos {
            campo.etiquetas = ETIQUETAS_DE_CAMPO.leer(&self.conexion, campo.id)?;
            campo.por_etiqueta = por_etiqueta(&self.conexion, campo.id)?;
            campo.resto = resto(&self.conexion, campo.id)?;
        }
        Ok(campos)
    }

    /// Crea un campo en un proyecto y devuelve su número.
    pub fn crear_campo(&mut self, proyecto: i64, ficha: &FichaCampo) -> Resultado<i64> {
        let nombre = nombre_valido(&ficha.nombre)?;
        let transaccion = self.conexion.transaction()?;
        let motivo = motivo_repetido(&transaccion, proyecto, nombre)?;
        transaccion
            .execute(
                "INSERT INTO campo (proyecto_id, nombre) VALUES (?1, ?2)",
                params![proyecto, nombre],
            )
            .map_err(|error| si_se_repite(error, motivo))?;
        let numero = transaccion.last_insert_rowid();
        ETIQUETAS_DE_CAMPO.cambiar(&transaccion, numero, &ficha.etiquetas)?;
        ETIQUETAS_DE_CAMPO.quitar_ajenas(&transaccion, numero, Some(proyecto))?;
        transaccion.commit()?;
        Ok(numero)
    }

    /// Cambia el nombre de un campo o cuándo sale. Lo ya apuntado se conserva.
    pub fn editar_campo(&mut self, id: i64, ficha: &FichaCampo) -> Resultado<()> {
        let nombre = nombre_valido(&ficha.nombre)?;
        let transaccion = self.conexion.transaction()?;
        let proyecto = transaccion.query_row(
            "SELECT proyecto_id FROM campo WHERE id = ?1",
            [id],
            |fila| fila.get(0),
        )?;
        let motivo = motivo_repetido(&transaccion, proyecto, nombre)?;
        transaccion
            .execute(
                "UPDATE campo SET nombre = ?2 WHERE id = ?1",
                params![id, nombre],
            )
            .map_err(|error| si_se_repite(error, motivo))?;
        ETIQUETAS_DE_CAMPO.cambiar(&transaccion, id, &ficha.etiquetas)?;
        ETIQUETAS_DE_CAMPO.quitar_ajenas(&transaccion, id, Some(proyecto))?;
        transaccion.commit()?;
        Ok(())
    }
}

/// Lo apuntado en una sesión, sin los campos que están en la papelera.
pub(crate) fn leer_valores(conexion: &Connection, sesion: i64) -> Resultado<Vec<Valor>> {
    let mut consulta = conexion.prepare_cached(
        "SELECT sc.campo_id, sc.valor FROM sesion_campo sc
         JOIN campo c ON c.id = sc.campo_id AND c.borrado_en IS NULL
         WHERE sc.sesion_id = ?1 ORDER BY c.nombre COLLATE NOCASE, c.id",
    )?;
    let filas = consulta.query_map([sesion], |fila| {
        Ok(Valor {
            campo: fila.get(0)?,
            valor: fila.get(1)?,
        })
    })?;
    Ok(filas.collect::<Result<_, _>>()?)
}

/// Sustituye lo apuntado en una sesión. Se usa dentro de una transacción.
///
/// Lo de un campo que está en la papelera se queda, por si se recupera. Lo de los campos de
/// otro proyecto se quita: pasa cuando la sesión ha cambiado de proyecto.
pub(crate) fn cambiar_valores(
    conexion: &Connection,
    sesion: i64,
    valores: &[Valor],
) -> Resultado<()> {
    conexion.execute(
        "DELETE FROM sesion_campo WHERE sesion_id = ?1 AND campo_id IN (
           SELECT c.id FROM campo c JOIN sesion s ON s.id = ?1
           WHERE c.borrado_en IS NULL OR c.proyecto_id <> s.proyecto_id)",
        [sesion],
    )?;
    for Valor { campo, valor } in valores {
        if *valor < 0 {
            return Err(ErrorDatos::NoValido("Los campos no admiten negativos."));
        }
        let apuntados = conexion.execute(
            "INSERT OR REPLACE INTO sesion_campo (sesion_id, campo_id, valor)
             SELECT s.id, c.id, ?3 FROM sesion s
             JOIN campo c ON c.proyecto_id = s.proyecto_id AND c.borrado_en IS NULL
             WHERE s.id = ?1 AND c.id = ?2",
            params![sesion, campo, valor],
        )?;
        if apuntados == 0 {
            return Err(ErrorDatos::NoValido(
                "Uno de los campos ya no está en este proyecto.",
            ));
        }
    }
    Ok(())
}

/// Lo que suma un campo con cada etiqueta. Una sesión con dos cuenta en las dos.
fn por_etiqueta(conexion: &Connection, campo: i64) -> Resultado<Vec<TotalPorEtiqueta>> {
    let mut consulta = conexion.prepare(&format!(
        "SELECT e.nombre, sum(v.valor) FROM v_valor v
         JOIN sesion_etiqueta se ON se.sesion_id = v.sesion_id
         JOIN etiqueta e ON e.id = se.etiqueta_id
         WHERE v.campo_id = ?1 AND e.id IN ({SEPARAN})
         GROUP BY e.id ORDER BY e.nombre COLLATE NOCASE"
    ))?;
    let filas = consulta.query_map([campo], |fila| {
        Ok(TotalPorEtiqueta {
            nombre: fila.get(0)?,
            total: fila.get(1)?,
        })
    })?;
    Ok(filas.collect::<Result<_, _>>()?)
}

/// Lo que suma un campo en las sesiones que no salen en `por_etiqueta`.
fn resto(conexion: &Connection, campo: i64) -> Resultado<i64> {
    Ok(conexion.query_row(
        &format!(
            "SELECT coalesce(sum(v.valor), 0) FROM v_valor v
             WHERE v.campo_id = ?1 AND NOT EXISTS (SELECT 1 FROM sesion_etiqueta se
               WHERE se.sesion_id = v.sesion_id AND se.etiqueta_id IN ({SEPARAN}))"
        ),
        [campo],
        |fila| fila.get(0),
    )?)
}

fn nombre_valido(nombre: &str) -> Resultado<&str> {
    let nombre = nombre.trim();
    if nombre.is_empty() {
        return Err(ErrorDatos::NoValido("El campo necesita un nombre."));
    }
    Ok(nombre)
}

/// Qué decir si ese nombre ya existe: el otro puede estar a la vista o en la papelera.
fn motivo_repetido(conexion: &Connection, proyecto: i64, nombre: &str) -> Resultado<&'static str> {
    let en_la_papelera: bool = conexion.query_row(
        "SELECT EXISTS (SELECT 1 FROM campo
           WHERE proyecto_id = ?1 AND nombre = ?2 AND borrado_en IS NOT NULL)",
        params![proyecto, nombre],
        |fila| fila.get(0),
    )?;
    Ok(if en_la_papelera {
        NOMBRE_EN_LA_PAPELERA
    } else {
        NOMBRE_REPETIDO
    })
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::papelera::Tipo;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha;
    use crate::sesiones::Cierre;

    fn campo(nombre: &str, etiquetas: &[i64]) -> FichaCampo {
        FichaCampo {
            nombre: nombre.into(),
            etiquetas: etiquetas.to_vec(),
        }
    }

    /// Lo que se rellena al acabar, con un solo campo.
    fn cierre(etiquetas: &[i64], campo: i64, valor: i64) -> Cierre {
        Cierre {
            etiquetas: etiquetas.to_vec(),
            campos: vec![Valor { campo, valor }],
            ..Cierre::default()
        }
    }

    /// Una sesión finalizada de un minuto.
    fn sesion(base: &mut Base, proyecto: i64, inicio: i64, cierre: &Cierre) -> i64 {
        let opciones = Opciones::por_defecto(vec![]);
        let numero = base
            .iniciar_sesion(proyecto, None, &opciones, inicio)
            .unwrap();
        base.finalizar_sesion(numero, inicio + 60, cierre, inicio + 60)
            .unwrap();
        numero
    }

    fn total(nombre: &str, total: i64) -> TotalPorEtiqueta {
        TotalPorEtiqueta {
            nombre: nombre.into(),
            total,
        }
    }

    #[test]
    fn se_suma_por_etiqueta_y_el_total_no_repite_sesiones() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let primero = base.crear_etiqueta("borrador-1", None).unwrap();
        let segundo = base.crear_etiqueta("borrador-2", None).unwrap();
        let esquema = base.crear_etiqueta("esquema", None).unwrap();
        let paginas = base
            .crear_campo(libro, &campo(" Páginas ", &[primero, segundo]))
            .unwrap();
        sesion(&mut base, libro, 1_000, &cierre(&[primero], paginas, 6));
        sesion(
            &mut base,
            libro,
            2_000,
            &cierre(&[primero, segundo], paginas, 4),
        );
        sesion(&mut base, libro, 3_000, &cierre(&[esquema], paginas, 1));

        let leido = &base.campos().unwrap()[0];
        assert_eq!((leido.nombre.as_str(), leido.total), ("Páginas", 11));
        assert_eq!(leido.etiquetas, [primero, segundo]);
        assert_eq!(
            leido.por_etiqueta,
            [total("borrador-1", 10), total("borrador-2", 4)]
        );
        assert_eq!(leido.resto, 1);

        // Sin etiquetas propias, se separa por las que tengan las sesiones.
        base.editar_campo(paginas, &campo("Hojas", &[])).unwrap();
        let leido = &base.campos().unwrap()[0];
        assert_eq!(leido.por_etiqueta.len(), 3);
        assert_eq!((leido.total, leido.resto), (11, 0));
    }

    #[test]
    fn el_nombre_no_se_repite_en_un_proyecto_y_si_en_otro() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let otro = base.crear_proyecto(&ficha("Otro", 0), 0).unwrap();
        base.crear_campo(libro, &campo("Páginas", &[])).unwrap();
        assert!(base.crear_campo(libro, &campo("Páginas", &[])).is_err());
        assert!(base.crear_campo(libro, &campo("  ", &[])).is_err());
        assert!(base.crear_campo(otro, &campo("Páginas", &[])).is_ok());
    }

    #[test]
    fn se_corrige_se_vacia_y_se_quita_al_cambiar_de_proyecto() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let otro = base.crear_proyecto(&ficha("Otro", 0), 0).unwrap();
        let paginas = base.crear_campo(libro, &campo("Páginas", &[])).unwrap();
        let numero = sesion(&mut base, libro, 1_000, &cierre(&[], paginas, 6));
        assert_eq!(
            base.ficha_sesion(numero).unwrap().campos,
            [Valor {
                campo: paginas,
                valor: 6
            }]
        );

        let corregido = cierre(&[], paginas, 8);
        base.editar_sesion(numero, libro, &corregido).unwrap();
        assert_eq!(base.campos().unwrap()[0].total, 8);
        // Un campo de otro proyecto o un negativo no se admiten, y no cambia nada.
        assert!(base.editar_sesion(numero, otro, &corregido).is_err());
        assert!(base
            .editar_sesion(numero, libro, &cierre(&[], paginas, -1))
            .is_err());
        assert_eq!(base.campos().unwrap()[0].total, 8);

        base.editar_sesion(numero, otro, &Cierre::default())
            .unwrap();
        assert_eq!(base.campos().unwrap()[0].total, 0);
        base.editar_sesion(numero, libro, &Cierre::default())
            .unwrap();
        assert!(base.ficha_sesion(numero).unwrap().campos.is_empty());
    }

    #[test]
    fn va_a_la_papelera_con_lo_apuntado_y_vuelve_igual() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let paginas = base.crear_campo(libro, &campo("Páginas", &[])).unwrap();
        let numero = sesion(&mut base, libro, 1_000, &cierre(&[], paginas, 6));

        base.borrar(Tipo::Campo, paginas, 2_000).unwrap();
        assert!(base.campos().unwrap().is_empty());
        assert!(base.ficha_sesion(numero).unwrap().campos.is_empty());
        assert!(base.crear_campo(libro, &campo("Páginas", &[])).is_err());
        let borrado = &base.papelera(5).unwrap()[0];
        assert_eq!(borrado.nombre, "Páginas");
        assert_eq!(borrado.proyecto.as_deref(), Some("Libro"));
        // Corregir la sesión mientras tanto no lo pierde.
        base.editar_sesion(numero, libro, &Cierre::default())
            .unwrap();
        base.recuperar(Tipo::Campo, paginas).unwrap();
        assert_eq!(base.campos().unwrap()[0].total, 6);

        // Una sesión borrada deja de sumar en él.
        base.borrar(Tipo::Sesion, numero, 3_000).unwrap();
        assert_eq!(base.campos().unwrap()[0].total, 0);
        base.borrar(Tipo::Campo, paginas, 3_000).unwrap();
        base.vaciar_papelera().unwrap();
        assert!(base.crear_campo(libro, &campo("Páginas", &[])).is_ok());
    }

    #[test]
    fn eliminar_un_proyecto_se_lleva_sus_campos() {
        let mut base = en_memoria();
        let libro = base.crear_proyecto(&ficha("Libro", 0), 0).unwrap();
        let paginas = base.crear_campo(libro, &campo("Páginas", &[])).unwrap();
        base.borrar(Tipo::Campo, paginas, 1_000).unwrap();
        base.borrar(Tipo::Proyecto, libro, 1_000).unwrap();
        // No puede volver a un proyecto que no se ve.
        assert!(base.recuperar(Tipo::Campo, paginas).is_err());
        base.eliminar(Tipo::Proyecto, libro).unwrap();
        assert!(base.papelera(5).unwrap().is_empty());
    }
}
