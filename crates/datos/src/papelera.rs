//! La papelera: lo borrado deja de verse y de contar, pero se puede recuperar unos días.
//!
//! Borrar solo escribe la hora en la columna `borrado_en`. Las vistas `v_sesion` y
//! `v_registro` y las listas se saltan lo que la tiene. Un proyecto se lleva sus sesiones y
//! sus palabras sin tocarlas: por eso, al recuperarlo, vuelve todo como estaba.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::graficas::eliminar_las_vacias;
use crate::objetivos::comprobar_sin_objetivos;
use crate::sesiones::{conservar_el_siguiente_total, fin_de};
use crate::{Base, ErrorDatos, Resultado};

/// Segundos de un día.
const DIA: i64 = 86_400;

/// Lo que se puede mandar a la papelera.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tipo {
    Sesion,
    Plantilla,
    Etiqueta,
    Campo,
    Objetivo,
    Proyecto,
}

/// Todos los tipos en el orden en que se eliminan. Los proyectos van al final, porque se
/// llevan las sesiones que les queden.
const TIPOS: [Tipo; 6] = [
    Tipo::Objetivo,
    Tipo::Sesion,
    Tipo::Plantilla,
    Tipo::Etiqueta,
    Tipo::Campo,
    Tipo::Proyecto,
];

impl Tipo {
    /// Su tabla. Son nombres fijos: por eso se pueden escribir dentro del SQL.
    fn tabla(self) -> &'static str {
        match self {
            Self::Sesion => "sesion",
            Self::Plantilla => "plantilla",
            Self::Etiqueta => "etiqueta",
            Self::Campo => "campo",
            Self::Objetivo => "objetivo",
            Self::Proyecto => "proyecto",
        }
    }
}

/// Algo que está en la papelera. Las horas van en segundos desde 1970.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Borrado {
    pub tipo: Tipo,
    pub id: i64,
    /// El suyo o, en una sesión, el de su proyecto.
    pub nombre: String,
    pub color: Option<String>,
    /// De qué proyecto es, si es un campo, o una etiqueta, una plantilla o un objetivo de uno.
    pub proyecto: Option<String>,
    pub borrado_en: i64,
    /// Desde cuándo se elimina para siempre.
    pub caduca_en: i64,
    /// Cuándo empezó, si es una sesión.
    pub inicio: Option<i64>,
    /// Las palabras que volverían, en sesiones y proyectos.
    pub palabras: Option<i64>,
    /// Las sesiones que volverían, en un proyecto.
    pub sesiones: Option<i64>,
}

/// Todo lo que hay, con las mismas columnas para todos los tipos.
const TODO: &str = "
    SELECT 1 AS tipo, s.id, p.nombre, p.color, unixepoch(s.borrado_en) AS borrado_s,
      unixepoch(s.inicio) AS inicio_s,
      (SELECT coalesce(sum(r.escritas + r.pegadas - r.borradas), 0)
        FROM registro_palabras r WHERE r.sesion_id = s.id) AS palabras,
      NULL AS sesiones, NULL AS proyecto
    FROM sesion s JOIN proyecto p ON p.id = s.proyecto_id WHERE s.borrado_en IS NOT NULL
    UNION ALL
    SELECT 2, t.id, t.nombre, p.color, unixepoch(t.borrado_en), NULL, NULL, NULL, p.nombre
    FROM plantilla t LEFT JOIN proyecto p ON p.id = t.proyecto_id WHERE t.borrado_en IS NOT NULL
    UNION ALL
    SELECT 3, e.id, e.nombre, p.color, unixepoch(e.borrado_en), NULL, NULL, NULL, p.nombre
    FROM etiqueta e LEFT JOIN proyecto p ON p.id = e.proyecto_id WHERE e.borrado_en IS NOT NULL
    UNION ALL
    SELECT 4, c.id, c.nombre, p.color, unixepoch(c.borrado_en), NULL, NULL, NULL, p.nombre
    FROM campo c JOIN proyecto p ON p.id = c.proyecto_id WHERE c.borrado_en IS NOT NULL
    UNION ALL
    SELECT 0, o.id, o.nombre, coalesce(o.color, p.color), unixepoch(o.borrado_en), NULL, NULL,
      NULL, p.nombre
    FROM objetivo o LEFT JOIN proyecto p ON p.id = o.proyecto_id WHERE o.borrado_en IS NOT NULL
    UNION ALL
    SELECT 5, p.id, p.nombre, p.color, unixepoch(p.borrado_en), NULL,
      p.palabras_iniciales + (SELECT coalesce(sum(r.escritas + r.pegadas - r.borradas), 0)
        FROM registro_palabras r LEFT JOIN sesion s ON s.id = r.sesion_id
        WHERE r.proyecto_id = p.id AND s.borrado_en IS NULL),
      (SELECT count(*) FROM sesion s WHERE s.proyecto_id = p.id AND s.borrado_en IS NULL),
      NULL
    FROM proyecto p WHERE p.borrado_en IS NOT NULL
    ORDER BY borrado_s DESC, tipo, id";

impl Base {
    /// Lo que hay en la papelera, lo último borrado primero. `dias` es lo que dura ahí.
    pub fn papelera(&self, dias: i64) -> Resultado<Vec<Borrado>> {
        let mut consulta = self.conexion.prepare(TODO)?;
        let filas = consulta.query_map([], |fila| {
            let borrado_en: i64 = fila.get("borrado_s")?;
            let tipo: usize = fila.get::<_, i64>("tipo")? as usize;
            Ok(Borrado {
                // El número lo pone la consulta de arriba: es su lugar en `TIPOS`.
                tipo: TIPOS[tipo],
                id: fila.get("id")?,
                nombre: fila.get("nombre")?,
                color: fila.get("color")?,
                proyecto: fila.get("proyecto")?,
                borrado_en,
                caduca_en: borrado_en + dias * DIA,
                inicio: fila.get("inicio_s")?,
                palabras: fila.get("palabras")?,
                sesiones: fila.get("sesiones")?,
            })
        })?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Manda algo a la papelera. Deja de verse y de sumar en todas partes.
    pub fn borrar(&self, tipo: Tipo, id: i64, ahora: i64) -> Resultado<()> {
        match tipo {
            // Falla si no está finalizada.
            Tipo::Sesion => {
                fin_de(&self.conexion, id)?;
            }
            Tipo::Proyecto => comprobar_sin_abiertas(&self.conexion, id)?,
            Tipo::Plantilla => {
                comprobar_sin_objetivos(&self.conexion, "o.plantilla_id = ?1", id)?;
            }
            Tipo::Etiqueta => comprobar_sin_objetivos(
                &self.conexion,
                "o.id IN (SELECT objetivo_id FROM objetivo_etiqueta WHERE etiqueta_id = ?1)",
                id,
            )?,
            Tipo::Campo => comprobar_sin_objetivos(&self.conexion, "o.campo_id = ?1", id)?,
            Tipo::Objetivo => {}
        }
        self.conexion.execute(
            &format!(
                "UPDATE {} SET borrado_en = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
                 WHERE id = ?1 AND borrado_en IS NULL",
                tipo.tabla()
            ),
            params![id, ahora],
        )?;
        Ok(())
    }

    /// Saca algo de la papelera y lo deja como estaba.
    pub fn recuperar(&mut self, tipo: Tipo, id: i64) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        let borrado_en = borrado_en(&transaccion, tipo, id)?;
        if tipo != Tipo::Proyecto {
            comprobar_su_proyecto(&transaccion, tipo, id)?;
        }
        transaccion.execute(
            &format!(
                "UPDATE {} SET borrado_en = NULL WHERE id = ?1",
                tipo.tabla()
            ),
            [id],
        )?;
        if tipo == Tipo::Sesion {
            // Si mientras tanto se escribió el total del editor, ya incluía estas palabras.
            let avance = transaccion.query_row(
                "SELECT coalesce(sum(escritas + pegadas - borradas), 0) FROM registro_palabras
                 WHERE sesion_id = ?1",
                [id],
                |fila| fila.get(0),
            )?;
            conservar_el_siguiente_total(&transaccion, id, avance, borrado_en)?;
        }
        transaccion.commit()?;
        Ok(())
    }

    /// Elimina para siempre algo que está en la papelera.
    pub fn eliminar(&mut self, tipo: Tipo, id: i64) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        borrado_en(&transaccion, tipo, id)?;
        eliminar_uno(&transaccion, tipo, id)?;
        transaccion.commit()?;
        Ok(())
    }

    /// Elimina para siempre todo lo que hay en la papelera.
    pub fn vaciar_papelera(&mut self) -> Resultado<()> {
        self.eliminar_hasta(i64::MAX)
    }

    /// Elimina para siempre lo que lleva en la papelera `dias` o más.
    pub fn eliminar_caducados(&mut self, dias: i64, ahora: i64) -> Resultado<()> {
        self.eliminar_hasta(ahora - dias * DIA)
    }

    /// Elimina lo que se borró en ese momento o antes.
    fn eliminar_hasta(&mut self, momento: i64) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        for tipo in TIPOS {
            let caducados: Vec<i64> = transaccion
                .prepare(&format!(
                    "SELECT id FROM {} WHERE unixepoch(borrado_en) <= ?1",
                    tipo.tabla()
                ))?
                .query_map([momento], |fila| fila.get(0))?
                .collect::<Result<_, _>>()?;
            for id in caducados {
                eliminar_uno(&transaccion, tipo, id)?;
            }
        }
        // Los calendarios y las gráficas del panel no salen en la papelera, pero caducan igual.
        for tabla in ["calendario", "grafica"] {
            transaccion.execute(
                &format!("DELETE FROM {tabla} WHERE unixepoch(borrado_en) <= ?1"),
                [momento],
            )?;
        }
        transaccion.commit()?;
        Ok(())
    }
}

/// Cuándo se borró algo. Falla si no está en la papelera.
fn borrado_en(conexion: &Connection, tipo: Tipo, id: i64) -> Resultado<i64> {
    conexion
        .query_row(
            &format!(
                "SELECT unixepoch(borrado_en) FROM {}
                 WHERE id = ?1 AND borrado_en IS NOT NULL",
                tipo.tabla()
            ),
            [id],
            |fila| fila.get(0),
        )
        .optional()?
        .ok_or(ErrorDatos::NoValido("Eso ya no está en la papelera."))
}

/// Un proyecto con una sesión sin finalizar no se puede borrar.
fn comprobar_sin_abiertas(conexion: &Connection, proyecto: i64) -> Resultado<()> {
    let abiertas: i64 = conexion.query_row(
        "SELECT count(*) FROM sesion WHERE proyecto_id = ?1 AND estado <> 'finalizada'",
        [proyecto],
        |fila| fila.get(0),
    )?;
    if abiertas > 0 {
        return Err(ErrorDatos::NoValido(
            "Este proyecto tiene una sesión sin finalizar.",
        ));
    }
    Ok(())
}

/// Lo que es de un proyecto solo se recupera si el proyecto está a la vista: si no, seguiría
/// oculto. Una etiqueta o una plantilla general no es de ninguno.
fn comprobar_su_proyecto(conexion: &Connection, tipo: Tipo, id: i64) -> Resultado<()> {
    let borrado: bool = conexion.query_row(
        &format!(
            "SELECT p.borrado_en IS NOT NULL FROM {} x LEFT JOIN proyecto p ON p.id = x.proyecto_id
             WHERE x.id = ?1",
            tipo.tabla()
        ),
        [id],
        |fila| fila.get(0),
    )?;
    if borrado {
        return Err(ErrorDatos::NoValido(
            "Su proyecto también está en la papelera. Recupéralo antes.",
        ));
    }
    Ok(())
}

/// Elimina algo con todo lo que depende de ello. Se usa dentro de una transacción.
fn eliminar_uno(conexion: &Connection, tipo: Tipo, id: i64) -> Resultado<()> {
    // Las palabras no se van solas con su sesión: hay que eliminarlas antes. Las pausas,
    // los tramos, las etiquetas y los campos sí, porque sus tablas llevan «ON DELETE CASCADE».
    let antes: &[&str] = match tipo {
        Tipo::Sesion => &["DELETE FROM registro_palabras WHERE sesion_id = ?1"],
        Tipo::Proyecto => &[
            "DELETE FROM registro_palabras WHERE proyecto_id = ?1",
            "DELETE FROM sesion WHERE proyecto_id = ?1",
            // Antes que las plantillas, porque pueden depender de una.
            "DELETE FROM objetivo WHERE proyecto_id = ?1",
            "DELETE FROM plantilla WHERE proyecto_id = ?1",
        ],
        Tipo::Plantilla | Tipo::Etiqueta | Tipo::Campo | Tipo::Objetivo => &[],
    };
    for orden in antes {
        conexion.execute(orden, [id])?;
    }
    conexion.execute(&format!("DELETE FROM {} WHERE id = ?1", tipo.tabla()), [id])?;
    eliminar_las_vacias(conexion)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::plantillas::pruebas::plantilla;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha;
    use crate::sesiones::Cierre;
    use nucleo::{Cifras, Lote};

    /// Una sesión finalizada de un minuto con esas palabras.
    fn sesion(
        base: &mut Base,
        proyecto: i64,
        inicio: i64,
        escritas: u32,
        total: Option<i64>,
    ) -> i64 {
        let opciones = Opciones::por_defecto(vec![]);
        let sesion = base
            .iniciar_sesion(proyecto, None, &opciones, inicio)
            .unwrap();
        let lote = Lote {
            momento: inicio + 1,
            aplicacion: None,
            cifras: Cifras {
                escritas,
                ..Cifras::default()
            },
        };
        base.guardar_avance(sesion, &[lote], &[], inicio + 60)
            .unwrap();
        let cierre = Cierre {
            total,
            ..Cierre::default()
        };
        base.finalizar_sesion(sesion, inicio + 60, &cierre, inicio + 60)
            .unwrap();
        sesion
    }

    fn total(base: &Base) -> i64 {
        base.proyectos().unwrap()[0].total
    }

    fn filas(base: &Base, tabla: &str) -> i64 {
        base.conexion
            .query_row(&format!("SELECT count(*) FROM {tabla}"), [], |fila| {
                fila.get(0)
            })
            .unwrap()
    }

    #[test]
    fn una_sesion_borrada_no_se_ve_ni_suma_y_vuelve_igual() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&ficha("Novela", 100), 0).unwrap();
        let primera = sesion(&mut base, novela, 1_000, 50, None);
        sesion(&mut base, novela, 2_000, 30, None);
        let antes = base.historial(10).unwrap();
        assert_eq!(total(&base), 180);

        base.borrar(Tipo::Sesion, primera, 5_000).unwrap();
        assert_eq!(total(&base), 130);
        assert_eq!(base.historial(10).unwrap().len(), 1);
        let papelera = base.papelera(5).unwrap();
        assert_eq!(papelera.len(), 1);
        assert_eq!(papelera[0].nombre, "Novela");
        assert_eq!(papelera[0].palabras, Some(50));
        assert_eq!(papelera[0].caduca_en, 5_000 + 5 * DIA);

        base.recuperar(Tipo::Sesion, primera).unwrap();
        assert_eq!(total(&base), 180);
        assert_eq!(base.historial(10).unwrap(), antes);
        assert!(base.papelera(5).unwrap().is_empty());
        assert!(base.recuperar(Tipo::Sesion, primera).is_err());
    }

    #[test]
    fn el_total_del_editor_sigue_siendo_cierto_al_recuperar_una_sesion() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let primera = sesion(&mut base, novela, 1_000, 50, None);
        base.borrar(Tipo::Sesion, primera, 2_000).unwrap();
        // El editor sigue teniendo las 50 de antes y las 30 nuevas.
        sesion(&mut base, novela, 3_000, 30, Some(80));
        assert_eq!(total(&base), 80);
        base.recuperar(Tipo::Sesion, primera).unwrap();
        assert_eq!(total(&base), 80);
    }

    #[test]
    fn un_proyecto_se_lleva_lo_suyo_y_lo_trae_de_vuelta() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&ficha("Novela", 100), 0).unwrap();
        base.elegir_proyecto(novela).unwrap();
        let suelta = sesion(&mut base, novela, 1_000, 50, None);
        sesion(&mut base, novela, 2_000, 30, None);
        base.anadir_a_mano(novela, "2026-12-20", 7, 1_800_000_000)
            .unwrap();
        base.borrar(Tipo::Sesion, suelta, 5_000).unwrap();

        base.borrar(Tipo::Proyecto, novela, 6_000).unwrap();
        assert!(base.proyectos().unwrap().is_empty());
        assert!(base.historial(10).unwrap().is_empty());
        assert_eq!(base.proyecto_actual().unwrap(), None);
        let borrado = &base.papelera(5).unwrap()[0];
        assert_eq!((borrado.tipo, borrado.sesiones), (Tipo::Proyecto, Some(1)));
        assert_eq!(borrado.palabras, Some(137));
        // La sesión suelta no puede volver a un proyecto que no se ve.
        assert!(base.recuperar(Tipo::Sesion, suelta).is_err());

        base.recuperar(Tipo::Proyecto, novela).unwrap();
        assert_eq!(total(&base), 137);
        assert_eq!(base.historial(10).unwrap().len(), 1);
        assert_eq!(base.papelera(5).unwrap().len(), 1);
    }

    #[test]
    fn no_se_borra_lo_que_esta_en_marcha() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let abierta = base
            .iniciar_sesion(novela, None, &Opciones::por_defecto(vec![]), 1_000)
            .unwrap();
        assert!(base.borrar(Tipo::Sesion, abierta, 2_000).is_err());
        assert!(base.borrar(Tipo::Proyecto, novela, 2_000).is_err());
        assert!(base.papelera(5).unwrap().is_empty());
    }

    #[test]
    fn caduca_a_los_dias_elegidos_y_no_antes() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&ficha("Novela", 100), 0).unwrap();
        let vieja = sesion(&mut base, novela, 1_000, 50, None);
        let nueva = sesion(&mut base, novela, 2_000, 30, None);
        base.borrar(Tipo::Sesion, vieja, 10_000).unwrap();
        base.borrar(Tipo::Sesion, nueva, 10_001).unwrap();

        base.eliminar_caducados(5, 10_000 + 5 * DIA - 1).unwrap();
        assert_eq!(base.papelera(5).unwrap().len(), 2);
        base.eliminar_caducados(5, 10_000 + 5 * DIA).unwrap();
        assert_eq!(base.papelera(5).unwrap()[0].id, nueva);
        assert_eq!(filas(&base, "sesion"), 1);
        assert_eq!(filas(&base, "registro_palabras"), 1);
        assert_eq!(total(&base), 100);
    }

    #[test]
    fn eliminar_un_proyecto_no_deja_restos_y_respeta_lo_demas() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let cuento = base.crear_proyecto(&ficha("Cuento", 0), 0).unwrap();
        let suelta = sesion(&mut base, novela, 1_000, 50, None);
        sesion(&mut base, novela, 2_000, 30, None);
        sesion(&mut base, cuento, 3_000, 20, None);
        let mut mananas = plantilla("Mañanas", Opciones::por_defecto(vec![]));
        mananas.proyecto_id = Some(novela);
        base.guardar_plantilla(None, &mananas).unwrap();

        // Fuera de la papelera no se puede eliminar nada.
        assert!(base.eliminar(Tipo::Proyecto, novela).is_err());
        base.borrar(Tipo::Sesion, suelta, 5_000).unwrap();
        base.borrar(Tipo::Proyecto, novela, 5_000).unwrap();
        base.eliminar(Tipo::Proyecto, novela).unwrap();
        assert!(base.papelera(5).unwrap().is_empty());
        assert_eq!(filas(&base, "sesion"), 1);
        assert_eq!(filas(&base, "registro_palabras"), 1);
        assert_eq!(total(&base), 20);
        assert!(base.plantillas().unwrap().is_empty());
    }

    #[test]
    fn vaciar_elimina_todo_lo_borrado_y_solo_eso() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        base.crear_proyecto(&ficha("Cuento", 0), 0).unwrap();
        let borrada = sesion(&mut base, novela, 1_000, 50, None);
        let etiqueta = base.crear_etiqueta("borrador", None).unwrap();
        base.crear_etiqueta("personajes", None).unwrap();
        base.borrar(Tipo::Sesion, borrada, 5_000).unwrap();
        base.borrar(Tipo::Etiqueta, etiqueta, 5_000).unwrap();
        base.borrar(Tipo::Proyecto, novela, 5_000).unwrap();
        base.vaciar_papelera().unwrap();
        assert!(base.papelera(5).unwrap().is_empty());
        assert_eq!(base.proyectos().unwrap()[0].nombre, "Cuento");
        assert_eq!(base.etiquetas().unwrap()[0].nombre, "personajes");
    }
}
