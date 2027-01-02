//! Los calendarios del panel: qué mide cada uno, desde dónde empieza cada nivel y sus filtros.

use nucleo::{Combinacion, Umbrales};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::etiquetas::ETIQUETAS_DE_CALENDARIO;
use crate::panel::Filtros;
use crate::{Base, ErrorDatos, Resultado};

/// Lo que se puede medir de un día.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MedidaDeDia {
    Escritas,
    Avance,
    /// En minutos.
    Tiempo,
    Sesiones,
    Metas,
    /// El porcentaje de un objetivo.
    Objetivo,
}

/// Una de las medidas de un calendario.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MedidaElegida {
    pub medida: MedidaDeDia,
    /// Cuál, si es un objetivo.
    pub objetivo: Option<i64>,
    pub umbrales: Umbrales,
}

/// Cuántos días se ven a la vez.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VistaCalendario {
    Semana,
    Mes,
    Anio,
}

/// Lo que se rellena al crear o cambiar un calendario.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FichaCalendario {
    pub nombre: String,
    /// Vacío: el de la aplicación.
    pub color: Option<String>,
    pub vista: VistaCalendario,
    pub medidas: Vec<MedidaElegida>,
    pub combinacion: Combinacion,
    /// Se suman a los del panel.
    pub filtros: Filtros,
}

/// Un calendario guardado.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Calendario {
    pub id: i64,
    #[serde(flatten)]
    pub ficha: FichaCalendario,
}

impl MedidaDeDia {
    /// Cómo se guarda.
    fn texto(self) -> &'static str {
        match self {
            Self::Escritas => "escritas",
            Self::Avance => "avance",
            Self::Tiempo => "tiempo",
            Self::Sesiones => "sesiones",
            Self::Metas => "metas",
            Self::Objetivo => "objetivo",
        }
    }

    fn leer(texto: &str) -> Self {
        match texto {
            "avance" => Self::Avance,
            "tiempo" => Self::Tiempo,
            "sesiones" => Self::Sesiones,
            "metas" => Self::Metas,
            "objetivo" => Self::Objetivo,
            _ => Self::Escritas,
        }
    }
}

impl VistaCalendario {
    fn texto(self) -> &'static str {
        match self {
            Self::Semana => "semana",
            Self::Mes => "mes",
            Self::Anio => "anio",
        }
    }

    fn leer(texto: &str) -> Self {
        match texto {
            "semana" => Self::Semana,
            "anio" => Self::Anio,
            _ => Self::Mes,
        }
    }
}

fn texto_de_combinacion(combinacion: Combinacion) -> &'static str {
    match combinacion {
        Combinacion::Media => "media",
        Combinacion::MasBaja => "mas_baja",
        Combinacion::MasAlta => "mas_alta",
    }
}

fn leer_combinacion(texto: &str) -> Combinacion {
    match texto {
        "mas_baja" => Combinacion::MasBaja,
        "mas_alta" => Combinacion::MasAlta,
        _ => Combinacion::Media,
    }
}

impl FichaCalendario {
    /// Falla si con lo rellenado no se puede pintar nada. El nombre se mira al guardar.
    pub(crate) fn comprobar(&self) -> Resultado<()> {
        if self.medidas.is_empty() {
            return Err(ErrorDatos::NoValido("Elige al menos una medida."));
        }
        for elegida in &self.medidas {
            if (elegida.medida == MedidaDeDia::Objetivo) != elegida.objetivo.is_some() {
                return Err(ErrorDatos::NoValido("Elige el objetivo que se mide."));
            }
            let [primero, ..] = elegida.umbrales;
            let crecen = elegida.umbrales.windows(2).all(|par| par[0] < par[1]);
            let finitos = elegida.umbrales.iter().all(|umbral| umbral.is_finite());
            if primero <= 0.0 || !crecen || !finitos {
                return Err(ErrorDatos::NoValido(
                    "Cada nivel tiene que empezar más arriba que el anterior.",
                ));
            }
        }
        if let Some(color) = &self.color {
            let cifras = color.strip_prefix('#').unwrap_or_default();
            if cifras.len() != 6 || !cifras.chars().all(|cifra| cifra.is_ascii_hexdigit()) {
                return Err(ErrorDatos::NoValido("El color no es válido."));
            }
        }
        Ok(())
    }
}

/// Falla si una orden no ha cambiado ningún calendario.
fn exigir_uno(cambiados: usize) -> Resultado<()> {
    if cambiados == 0 {
        return Err(ErrorDatos::NoValido("Ese calendario ya no existe."));
    }
    Ok(())
}

impl Base {
    /// Los calendarios del panel, en su orden.
    pub fn calendarios(&self) -> Resultado<Vec<Calendario>> {
        let mut consulta = self.conexion.prepare(
            "SELECT id, nombre, color, vista, combinacion, proyecto_id, plantilla_id
             FROM calendario WHERE borrado_en IS NULL ORDER BY orden, id",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Calendario {
                id: fila.get(0)?,
                ficha: FichaCalendario {
                    nombre: fila.get(1)?,
                    color: fila.get(2)?,
                    vista: VistaCalendario::leer(&fila.get::<_, String>(3)?),
                    combinacion: leer_combinacion(&fila.get::<_, String>(4)?),
                    filtros: Filtros {
                        proyecto: fila.get(5)?,
                        plantilla: fila.get(6)?,
                        etiquetas: Vec::new(),
                    },
                    medidas: Vec::new(),
                },
            })
        })?;
        let mut calendarios: Vec<Calendario> = filas.collect::<Result<_, _>>()?;
        for Calendario { id, ficha } in &mut calendarios {
            ficha.medidas = leer_medidas(&self.conexion, *id)?;
            ficha.filtros.etiquetas = ETIQUETAS_DE_CALENDARIO.leer(&self.conexion, *id)?;
        }
        Ok(calendarios)
    }

    /// Crea un calendario, al final, o cambia el que se indique. Devuelve su número.
    pub fn guardar_calendario(
        &mut self,
        id: Option<i64>,
        ficha: &FichaCalendario,
    ) -> Resultado<i64> {
        ficha.comprobar()?;
        let nombre = ficha.nombre.trim();
        if nombre.is_empty() {
            return Err(ErrorDatos::NoValido("El calendario necesita un nombre."));
        }
        let transaccion = self.conexion.transaction()?;
        let id = match id {
            Some(id) => id,
            None => {
                transaccion.execute(
                    "INSERT INTO calendario (nombre, orden)
                     SELECT '', coalesce(max(orden), 0) + 1 FROM calendario",
                    [],
                )?;
                transaccion.last_insert_rowid()
            }
        };
        exigir_uno(transaccion.execute(
            "UPDATE calendario SET nombre = ?2, color = ?3, vista = ?4, combinacion = ?5,
               proyecto_id = ?6, plantilla_id = ?7 WHERE id = ?1 AND borrado_en IS NULL",
            params![
                id,
                nombre,
                ficha.color,
                ficha.vista.texto(),
                texto_de_combinacion(ficha.combinacion),
                ficha.filtros.proyecto,
                ficha.filtros.plantilla
            ],
        )?)?;
        transaccion.execute(
            "DELETE FROM calendario_medida WHERE calendario_id = ?1",
            [id],
        )?;
        for (orden, elegida) in ficha.medidas.iter().enumerate() {
            let [uno, dos, tres, cuatro] = elegida.umbrales;
            transaccion.execute(
                "INSERT INTO calendario_medida VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    id,
                    orden as i64 + 1,
                    elegida.medida.texto(),
                    elegida.objetivo,
                    uno,
                    dos,
                    tres,
                    cuatro
                ],
            )?;
        }
        ETIQUETAS_DE_CALENDARIO.cambiar(&transaccion, id, &ficha.filtros.etiquetas)?;
        transaccion.commit()?;
        Ok(id)
    }

    /// Cambia solo la vista, que se elige en el propio calendario.
    pub fn cambiar_vista_de_calendario(&self, id: i64, vista: VistaCalendario) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE calendario SET vista = ?2 WHERE id = ?1",
            params![id, vista.texto()],
        )?)
    }

    /// Pone los calendarios en ese orden. Los que no estén en la lista van detrás.
    pub fn ordenar_calendarios(&mut self, ids: &[i64]) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        transaccion.execute(
            "UPDATE calendario SET orden = orden + ?1",
            [ids.len() as i64],
        )?;
        for (orden, id) in ids.iter().enumerate() {
            transaccion.execute(
                "UPDATE calendario SET orden = ?2 WHERE id = ?1",
                params![id, orden as i64 + 1],
            )?;
        }
        transaccion.commit()?;
        Ok(())
    }

    /// Quita un calendario del panel. Se puede recuperar con «Deshacer».
    ///
    /// No sale en la papelera: no tiene datos, solo lo que se eligió para verlos. Se elimina
    /// del todo cuando caduca lo de la papelera.
    pub fn borrar_calendario(&self, id: i64, ahora: i64) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE calendario SET borrado_en = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
             WHERE id = ?1 AND borrado_en IS NULL",
            params![id, ahora],
        )?)
    }

    /// Devuelve al panel un calendario borrado, en el sitio en el que estaba.
    pub fn recuperar_calendario(&self, id: i64) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE calendario SET borrado_en = NULL WHERE id = ?1",
            [id],
        )?)
    }
}

/// Lo que mide un calendario. Un objetivo en la papelera se salta hasta que vuelva.
fn leer_medidas(conexion: &Connection, calendario: i64) -> Resultado<Vec<MedidaElegida>> {
    let mut consulta = conexion.prepare(
        "SELECT medida, objetivo_id, nivel_1, nivel_2, nivel_3, nivel_4
         FROM calendario_medida WHERE calendario_id = ?1 ORDER BY orden",
    )?;
    let filas = consulta.query_map([calendario], |fila| {
        Ok(MedidaElegida {
            medida: MedidaDeDia::leer(&fila.get::<_, String>(0)?),
            objetivo: fila.get(1)?,
            umbrales: [fila.get(2)?, fila.get(3)?, fila.get(4)?, fila.get(5)?],
        })
    })?;
    Ok(filas.collect::<Result<_, _>>()?)
}

/// Si un objetivo existe y no está en la papelera, ni él ni su proyecto.
pub(crate) fn objetivo_a_la_vista(conexion: &Connection, objetivo: i64) -> Resultado<bool> {
    let encontrado: Option<i64> = conexion
        .query_row(
            "SELECT o.id FROM objetivo o LEFT JOIN proyecto p ON p.id = o.proyecto_id
             WHERE o.id = ?1 AND o.borrado_en IS NULL AND p.borrado_en IS NULL",
            [objetivo],
            |fila| fila.get(0),
        )
        .optional()?;
    Ok(encontrado.is_some())
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::papelera::Tipo;
    use crate::proyectos::pruebas::ficha as proyecto;

    /// Uno de palabras, como el de fábrica.
    pub fn calendario(nombre: &str) -> FichaCalendario {
        FichaCalendario {
            nombre: nombre.into(),
            color: None,
            vista: VistaCalendario::Mes,
            medidas: vec![MedidaElegida {
                medida: MedidaDeDia::Escritas,
                objetivo: None,
                umbrales: [1.0, 250.0, 500.0, 1_000.0],
            }],
            combinacion: Combinacion::Media,
            filtros: Filtros::default(),
        }
    }

    fn nombres(base: &Base) -> Vec<String> {
        let todos = base.calendarios().unwrap();
        todos.into_iter().map(|uno| uno.ficha.nombre).collect()
    }

    #[test]
    fn de_fabrica_hay_uno_de_palabras_y_otro_de_tiempo() {
        let base = en_memoria();
        let todos = base.calendarios().unwrap();
        assert_eq!(todos[0].ficha, calendario("Palabras"));
        assert_eq!(todos[1].ficha.medidas[0].medida, MedidaDeDia::Tiempo);
        assert_eq!(todos[1].ficha.medidas[0].umbrales, [1.0, 15.0, 30.0, 60.0]);
    }

    #[test]
    fn se_guarda_todo_y_se_puede_cambiar() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let noche = base.crear_etiqueta("noche", None).unwrap();
        let mut ficha = calendario("De noche");
        ficha.color = Some("#AA3366".into());
        ficha.vista = VistaCalendario::Anio;
        ficha.combinacion = Combinacion::MasBaja;
        ficha.filtros.proyecto = Some(novela);
        ficha.filtros.etiquetas = vec![noche];
        ficha.medidas.push(MedidaElegida {
            medida: MedidaDeDia::Sesiones,
            objetivo: None,
            umbrales: [1.0, 2.0, 3.0, 4.0],
        });
        let id = base.guardar_calendario(None, &ficha).unwrap();
        assert_eq!(base.calendarios().unwrap()[2].ficha, ficha);

        ficha.medidas.remove(0);
        ficha.filtros = Filtros::default();
        base.guardar_calendario(Some(id), &ficha).unwrap();
        base.cambiar_vista_de_calendario(id, VistaCalendario::Semana)
            .unwrap();
        ficha.vista = VistaCalendario::Semana;
        assert_eq!(base.calendarios().unwrap()[2].ficha, ficha);
        assert!(base.guardar_calendario(Some(99), &ficha).is_err());
    }

    #[test]
    fn se_ordenan_se_borran_y_vuelven_a_su_sitio() {
        let mut base = en_memoria();
        let tercero = base.guardar_calendario(None, &calendario("Otro")).unwrap();
        base.ordenar_calendarios(&[tercero, 2, 1]).unwrap();
        assert_eq!(nombres(&base), ["Otro", "Tiempo", "Palabras"]);
        base.borrar_calendario(2, 1_000).unwrap();
        assert_eq!(nombres(&base), ["Otro", "Palabras"]);
        base.recuperar_calendario(2).unwrap();
        assert_eq!(nombres(&base), ["Otro", "Tiempo", "Palabras"]);
        // Cuando caduca ya no se puede recuperar.
        base.borrar_calendario(2, 1_000).unwrap();
        base.eliminar_caducados(1, 1_000 + 86_400).unwrap();
        assert!(base.recuperar_calendario(2).is_err());
    }

    #[test]
    fn no_guarda_lo_que_no_se_puede_pintar() {
        let mut base = en_memoria();
        let mut falla = |cambiar: fn(&mut FichaCalendario)| {
            let mut ficha = calendario("Malo");
            cambiar(&mut ficha);
            assert!(base.guardar_calendario(None, &ficha).is_err());
        };
        falla(|ficha| ficha.nombre = "  ".into());
        falla(|ficha| ficha.medidas.clear());
        falla(|ficha| ficha.medidas[0].umbrales = [1.0, 250.0, 250.0, 1_000.0]);
        falla(|ficha| ficha.medidas[0].umbrales = [0.0, 250.0, 500.0, 1_000.0]);
        falla(|ficha| ficha.medidas[0].medida = MedidaDeDia::Objetivo);
        falla(|ficha| ficha.color = Some("rojo".into()));
        assert_eq!(nombres(&base), ["Palabras", "Tiempo"]);
    }

    #[test]
    fn al_eliminar_su_proyecto_se_va_con_el() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let mut ficha = calendario("Novela");
        ficha.filtros.proyecto = Some(novela);
        base.guardar_calendario(None, &ficha).unwrap();
        base.borrar(Tipo::Proyecto, novela, 0).unwrap();
        assert_eq!(nombres(&base).len(), 3);
        base.eliminar(Tipo::Proyecto, novela).unwrap();
        assert_eq!(nombres(&base), ["Palabras", "Tiempo"]);
    }
}
