//! Las cifras del panel: lo hecho en cada día, con los filtros que se elijan.
//!
//! Cada día recibe lo que se hizo en él. Una sesión que cruza la medianoche sale en los dos,
//! con la parte de cada uno.

use std::collections::BTreeMap;

use nucleo::{combinar, nivel, Dia};
use rusqlite::{Connection, OptionalExtension, ToSql};
use serde::{Deserialize, Serialize};

use crate::calendarios::{FichaCalendario, MedidaDeDia};
use crate::historial::FichaSesion;
use crate::objetivos::{leer_dia, CUENTA};
use crate::{Base, ErrorDatos, Resultado};

/// Qué sesiones cuentan. Lo que está vacío no filtra nada.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Filtros {
    pub proyecto: Option<i64>,
    pub plantilla: Option<i64>,
    /// Basta con que la sesión tenga una.
    pub etiquetas: Vec<i64>,
}

/// Lo hecho en un día.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct CifrasDeDia {
    pub escritas: i64,
    pub borradas: i64,
    pub modificadas: i64,
    pub pegadas: i64,
    pub avance: i64,
    /// El tiempo trabajado.
    pub segundos: i64,
    pub sesiones: i64,
    /// Las metas de tiempo y de palabras que se alcanzaron.
    pub metas: i64,
}

impl CifrasDeDia {
    /// Añade lo de otro día. Las sesiones, tal cual: una que esté en los dos se cuenta dos veces.
    pub(crate) fn sumar(&mut self, otras: &Self) {
        self.escritas += otras.escritas;
        self.borradas += otras.borradas;
        self.modificadas += otras.modificadas;
        self.pegadas += otras.pegadas;
        self.avance += otras.avance;
        self.segundos += otras.segundos;
        self.sesiones += otras.sesiones;
        self.metas += otras.metas;
    }

    /// Lo que vale una medida. El tiempo, en minutos. Un objetivo no sale de estas cifras.
    pub(crate) fn de(&self, medida: MedidaDeDia) -> f64 {
        match medida {
            MedidaDeDia::Escritas => self.escritas as f64,
            MedidaDeDia::Avance => self.avance as f64,
            MedidaDeDia::Tiempo => self.segundos as f64 / 60.0,
            MedidaDeDia::Sesiones => self.sesiones as f64,
            MedidaDeDia::Metas => self.metas as f64,
            MedidaDeDia::Objetivo => 0.0,
        }
    }
}

/// Un día en un calendario del panel.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DiaDeCalendario {
    pub dia: Dia,
    /// De 0 a 4.
    pub nivel: u8,
    /// Lo que vale cada medida del calendario, en su orden. El tiempo, en minutos. Vacío si
    /// ese día no se puede saber, como en un objetivo que aún no había empezado.
    pub valores: Vec<Option<f64>>,
    pub escritas: i64,
    pub segundos: i64,
    pub sesiones: i64,
}

/// Una sesión de los días elegidos.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SesionDeDias {
    /// La sesión entera.
    #[serde(flatten)]
    pub ficha: FichaSesion,
    /// Si además siguió, o empezó, en un día que no se ha elegido.
    pub a_medias: bool,
}

/// Las pausas y las salidas de unos días. Cada una va entera al día en el que empezó.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct Interrupciones {
    pub pausas: i64,
    pub pausa_s: i64,
    /// Las veces que se salió a otro programa sin estar en una pausa hecha a mano.
    pub salidas: i64,
    pub fuera_s: i64,
}

/// Lo que se ve al elegir unos días.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DetalleDeDias {
    /// Lo hecho en esos días. Cada sesión se cuenta una vez.
    pub total: CifrasDeDia,
    pub interrupciones: Interrupciones,
    /// Las sesiones, la más reciente primero.
    pub sesiones: Vec<SesionDeDias>,
}

/// Dónde se recuerda cada filtro de la barra del panel.
const PROYECTO: &str = "panel_proyecto";
const PLANTILLA: &str = "panel_plantilla";
const ETIQUETAS: &str = "panel_etiquetas";

impl Base {
    /// Los filtros que se dejaron puestos en el panel, menos los de algo que ya no está.
    pub fn filtros_del_panel(&self) -> Resultado<Filtros> {
        let uno = |clave: &str, tabla: &str| -> Resultado<Option<i64>> {
            let numero = self.conexion.query_row(
                &format!(
                    "SELECT x.id FROM ajuste a JOIN {tabla} x ON x.id = a.valor
                     WHERE a.clave = ?1 AND x.borrado_en IS NULL"
                ),
                [clave],
                |fila| fila.get(0),
            );
            Ok(numero.optional()?)
        };
        let mut consulta = self.conexion.prepare(
            "SELECT e.id FROM ajuste a, json_each(a.valor) j JOIN etiqueta e ON e.id = j.value
             WHERE a.clave = ?1 AND e.borrado_en IS NULL ORDER BY e.id",
        )?;
        let etiquetas = consulta.query_map([ETIQUETAS], |fila| fila.get(0))?;
        Ok(Filtros {
            proyecto: uno(PROYECTO, "proyecto")?,
            plantilla: uno(PLANTILLA, "plantilla")?,
            etiquetas: etiquetas.collect::<Result<_, _>>()?,
        })
    }

    /// Recuerda los filtros del panel.
    pub fn guardar_filtros_del_panel(&self, filtros: &Filtros) -> Resultado<()> {
        let texto = |numero: Option<i64>| numero.map(|n| n.to_string()).unwrap_or_default();
        self.guardar_ajuste(PROYECTO, &texto(filtros.proyecto))?;
        self.guardar_ajuste(PLANTILLA, &texto(filtros.plantilla))?;
        self.guardar_ajuste(ETIQUETAS, &format!("{:?}", filtros.etiquetas))
    }

    /// Los días de un calendario entre dos, ambos incluidos, con su nivel.
    ///
    /// No hace falta que el calendario esté guardado: así se ve cómo queda mientras se cambia.
    /// Sus filtros se suman a los del panel. El porcentaje de un objetivo no se filtra: un
    /// objetivo ya dice qué cuenta en él.
    pub fn dias_de_calendario(
        &self,
        ficha: &FichaCalendario,
        del_panel: &Filtros,
        (desde, hasta): (Dia, Dia),
        ahora: i64,
    ) -> Resultado<Vec<DiaDeCalendario>> {
        ficha.comprobar()?;
        comprobar_tramo(desde, hasta)?;
        let filtros = [del_panel, &ficha.filtros];
        let cifras = cifras_por_dia(&self.conexion, filtros, desde, hasta)?;
        // Lo de los objetivos se lee una vez, no cada día.
        let mut porcentajes = Vec::new();
        for medida in &ficha.medidas {
            porcentajes.push(match medida.objetivo {
                Some(objetivo) => self.porcentajes_de_objetivo(objetivo, desde, hasta, ahora)?,
                None => BTreeMap::new(),
            });
        }
        Ok(desde
            .hasta(hasta)
            .map(|dia| {
                let del_dia = cifras.get(&dia).copied().unwrap_or_default();
                let valores: Vec<Option<f64>> = ficha
                    .medidas
                    .iter()
                    .zip(&porcentajes)
                    .map(|(elegida, porcentajes)| match elegida.medida {
                        MedidaDeDia::Objetivo => porcentajes.get(&dia).copied(),
                        otra => Some(del_dia.de(otra)),
                    })
                    .collect();
                // Lo que no se sabe no sube ni baja el nivel.
                let niveles: Vec<u8> = ficha
                    .medidas
                    .iter()
                    .zip(&valores)
                    .filter_map(|(elegida, valor)| Some(nivel((*valor)?, &elegida.umbrales)))
                    .collect();
                DiaDeCalendario {
                    dia,
                    nivel: combinar(&niveles, ficha.combinacion),
                    valores,
                    escritas: del_dia.escritas,
                    segundos: del_dia.segundos,
                    sesiones: del_dia.sesiones,
                }
            })
            .collect())
    }

    /// Lo hecho en unos días, que no tienen por qué ir seguidos, y sus sesiones.
    pub fn detalle_de_dias(&self, filtros: &Filtros, dias: &[Dia]) -> Resultado<DetalleDeDias> {
        let (Some(primero), Some(ultimo)) = (dias.iter().min(), dias.iter().max()) else {
            return Err(ErrorDatos::NoValido("Elige algún día."));
        };
        comprobar_tramo(*primero, *ultimo)?;
        let filtros = [filtros, &Filtros::default()];
        let cifras = cifras_por_dia(&self.conexion, filtros, *primero, *ultimo)?;
        let mut total = CifrasDeDia::default();
        for (_, del_dia) in cifras.iter().filter(|(dia, _)| dias.contains(dia)) {
            total.sumar(del_dia);
        }

        let mut interrupciones = Interrupciones::default();
        let de_cada_dia = interrupciones_por_dia(&self.conexion, filtros, *primero, *ultimo)?;
        for (_, suyas) in de_cada_dia.iter().filter(|(dia, _)| dias.contains(dia)) {
            interrupciones.pausas += suyas.pausas;
            interrupciones.pausa_s += suyas.pausa_s;
            interrupciones.salidas += suyas.salidas;
            interrupciones.fuera_s += suyas.fuera_s;
        }

        // En qué días estuvo cada sesión: `true` si es uno de los elegidos.
        let mut suyos: BTreeMap<i64, Vec<bool>> = BTreeMap::new();
        for (sesion, dia) in dias_de_sesiones(&self.conexion, filtros, *primero, *ultimo)? {
            suyos.entry(sesion).or_default().push(dias.contains(&dia));
        }
        let mut sesiones = Vec::new();
        for (sesion, dentro) in suyos {
            if dentro.contains(&true) {
                sesiones.push(SesionDeDias {
                    ficha: self.ficha_sesion(sesion)?,
                    a_medias: dentro.contains(&false),
                });
            }
        }
        sesiones.sort_by_key(|sesion| std::cmp::Reverse((sesion.ficha.inicio, sesion.ficha.id)));
        total.sesiones = sesiones.len() as i64;
        Ok(DetalleDeDias {
            total,
            interrupciones,
            sesiones,
        })
    }
}

/// Como mucho, unos años: lo que se puede llegar a ver de una vez.
pub(crate) fn comprobar_tramo(desde: Dia, hasta: Dia) -> Resultado<()> {
    if (0..=36_525).contains(&hasta.desde(desde)) {
        Ok(())
    } else {
        Err(ErrorDatos::NoValido("Esas fechas no son válidas."))
    }
}

/// Si unas palabras `r`, de un proyecto `p`, son de una sesión elegida. Lo añadido a mano no tiene
/// sesión: solo se puede filtrar por proyecto.
pub(crate) const PALABRAS_ELEGIDAS: &str = "(r.sesion_id IN (SELECT id FROM elegida)
    OR (r.sesion_id IS NULL AND r.origen = 'manual' AND p.borrado_en IS NULL
      AND (:proyecto IS NULL OR r.proyecto_id = :proyecto)
      AND (:otro_proyecto IS NULL OR r.proyecto_id = :otro_proyecto)
      AND :plantilla IS NULL AND :otro_plantilla IS NULL
      AND json_array_length(:etiquetas) = 0 AND json_array_length(:otro_etiquetas) = 0))";

/// Las sesiones que pasan los dos juegos de filtros y que tocan alguno de los días pedidos.
///
/// Se usa al principio de cada consulta, con los valores de `con_valores`.
pub(crate) fn elegidas() -> String {
    // La misma regla dos veces, con otros nombres para los valores de la segunda.
    let otra_vez = CUENTA.replace(':', ":otro_");
    format!(
        "WITH elegida AS MATERIALIZED (
           SELECT s.id FROM sesion s JOIN proyecto p ON p.id = s.proyecto_id
           WHERE {CUENTA} AND {otra_vez} AND s.dia_inicio <= :hasta
             AND date(coalesce(s.fin, s.ultima_senal), 'localtime') >= :desde)"
    )
}

/// Ejecuta una consulta que empieza por `elegidas` y lee sus filas.
pub(crate) fn con_valores<T>(
    conexion: &Connection,
    consulta: &str,
    filtros: [&Filtros; 2],
    (desde, hasta): (Dia, Dia),
    leer: impl FnMut(&rusqlite::Row) -> rusqlite::Result<T>,
) -> Resultado<Vec<T>> {
    // «[3, 4]», una lista que SQLite entiende.
    let etiquetas = filtros.map(|filtros| format!("{:?}", filtros.etiquetas));
    let (desde, hasta) = (desde.to_string(), hasta.to_string());
    let aplicacion: Option<i64> = None;
    let valores: [(&str, &dyn ToSql); 10] = [
        (":proyecto", &filtros[0].proyecto),
        (":plantilla", &filtros[0].plantilla),
        (":etiquetas", &etiquetas[0]),
        (":aplicacion", &aplicacion),
        (":otro_proyecto", &filtros[1].proyecto),
        (":otro_plantilla", &filtros[1].plantilla),
        (":otro_etiquetas", &etiquetas[1]),
        (":otro_aplicacion", &aplicacion),
        (":desde", &desde),
        (":hasta", &hasta),
    ];
    let mut consulta = conexion.prepare(consulta)?;
    let filas = consulta.query_map(&valores[..], leer)?;
    Ok(filas.collect::<Result<_, _>>()?)
}

/// En qué días estuvo cada sesión, también en los de alrededor de los pedidos.
pub(crate) fn dias_de_sesiones(
    conexion: &Connection,
    filtros: [&Filtros; 2],
    desde: Dia,
    hasta: Dia,
) -> Resultado<Vec<(i64, Dia)>> {
    let consulta = format!(
        "{} SELECT d.sesion_id, d.dia FROM v_sesion_dia d
         WHERE d.sesion_id IN (SELECT id FROM elegida)",
        elegidas()
    );
    let filas = con_valores(conexion, &consulta, filtros, (desde, hasta), |fila| {
        Ok((fila.get(0)?, fila.get::<_, String>(1)?))
    })?;
    filas
        .into_iter()
        .map(|(sesion, dia)| Ok((sesion, leer_dia(&dia)?)))
        .collect()
}

/// Las pausas y las salidas de cada día. Una salida se cuenta igual que en `v_sesion`: varios
/// programas seguidos son una sola, y en una pausa hecha a mano no se sale de nada.
fn interrupciones_por_dia(
    conexion: &Connection,
    filtros: [&Filtros; 2],
    desde: Dia,
    hasta: Dia,
) -> Resultado<Vec<(Dia, Interrupciones)>> {
    let consulta = format!(
        "{} SELECT date(inicio, 'localtime') AS dia, sum(pausas), sum(pausa_s), sum(salidas),
           sum(fuera_s)
         FROM (
           SELECT p.inicio, 1 AS pausas,
             unixepoch(coalesce(p.fin, s.fin, s.ultima_senal)) - unixepoch(p.inicio) AS pausa_s,
             0 AS salidas, 0 AS fuera_s
           FROM pausa p JOIN sesion s ON s.id = p.sesion_id
           WHERE s.id IN (SELECT id FROM elegida)
           UNION ALL
           SELECT f.inicio, 0, 0,
             coalesce((SELECT a.papel FROM tramo_foco a WHERE a.sesion_id = f.sesion_id
               AND a.id < f.id ORDER BY a.id DESC LIMIT 1) <> 'fuera', 0),
             unixepoch(coalesce(f.fin, s.fin, s.ultima_senal)) - unixepoch(f.inicio)
           FROM tramo_foco f JOIN sesion s ON s.id = f.sesion_id
           WHERE s.id IN (SELECT id FROM elegida) AND f.papel = 'fuera'
             AND NOT EXISTS (SELECT 1 FROM pausa p WHERE p.sesion_id = f.sesion_id
               AND p.origen = 'manual' AND p.inicio <= f.inicio
               AND (p.fin IS NULL OR p.fin > f.inicio))
         )
         GROUP BY dia",
        elegidas()
    );
    let filas = con_valores(conexion, &consulta, filtros, (desde, hasta), |fila| {
        let suyas = Interrupciones {
            pausas: fila.get(1)?,
            pausa_s: fila.get(2)?,
            salidas: fila.get(3)?,
            fuera_s: fila.get(4)?,
        };
        Ok((fila.get::<_, String>(0)?, suyas))
    })?;
    filas
        .into_iter()
        .map(|(dia, suyas)| Ok((leer_dia(&dia)?, suyas)))
        .collect()
}

/// Lo hecho en cada día entre dos. Los días en blanco no salen.
pub(crate) fn cifras_por_dia(
    conexion: &Connection,
    filtros: [&Filtros; 2],
    desde: Dia,
    hasta: Dia,
) -> Resultado<BTreeMap<Dia, CifrasDeDia>> {
    // Lo corregido con el total del editor suma en el avance, pero no son palabras escritas.
    let consulta = format!(
        "{} SELECT dia, sum(escritas), sum(borradas), sum(modificadas), sum(pegadas), sum(avance),
           sum(segundos), sum(sesiones), sum(metas)
         FROM (
           SELECT r.dia, r.escritas * (r.origen <> 'ajuste') AS escritas,
             r.borradas * (r.origen <> 'ajuste') AS borradas, r.modificadas, r.pegadas,
             r.escritas + r.pegadas - r.borradas AS avance, 0 AS segundos, 0 AS sesiones,
             0 AS metas
           FROM registro_palabras r JOIN proyecto p ON p.id = r.proyecto_id
           WHERE r.dia BETWEEN :desde AND :hasta AND {PALABRAS_ELEGIDAS}
           UNION ALL
           SELECT d.dia, 0, 0, 0, 0, 0, d.trabajado_s, 1, 0
           FROM v_sesion_dia d WHERE d.sesion_id IN (SELECT id FROM elegida)
           UNION ALL
           SELECT date(s.meta_tiempo_en, 'localtime'), 0, 0, 0, 0, 0, 0, 0, 1
           FROM sesion s WHERE s.id IN (SELECT id FROM elegida) AND s.meta_tiempo_en IS NOT NULL
           UNION ALL
           SELECT date(s.meta_palabras_en, 'localtime'), 0, 0, 0, 0, 0, 0, 0, 1
           FROM sesion s WHERE s.id IN (SELECT id FROM elegida) AND s.meta_palabras_en IS NOT NULL
         )
         WHERE dia BETWEEN :desde AND :hasta GROUP BY dia",
        elegidas()
    );
    let filas = con_valores(conexion, &consulta, filtros, (desde, hasta), |fila| {
        let cifras = CifrasDeDia {
            escritas: fila.get(1)?,
            borradas: fila.get(2)?,
            modificadas: fila.get(3)?,
            pegadas: fila.get(4)?,
            avance: fila.get(5)?,
            segundos: fila.get(6)?,
            sesiones: fila.get(7)?,
            metas: fila.get(8)?,
        };
        Ok((fila.get::<_, String>(0)?, cifras))
    })?;
    filas
        .into_iter()
        .map(|(dia, cifras)| Ok((leer_dia(&dia)?, cifras)))
        .collect()
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::calendarios::pruebas::calendario;
    use crate::objetivos::pruebas::{dia, ficha, manana, momento, sesion};
    use crate::papelera::Tipo;
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;
    use crate::totales::{Dato, DatoDeTramo};
    use nucleo::Periodo;

    fn cifras(base: &Base, filtros: &Filtros, desde: &str, hasta: &str) -> Vec<CifrasDeDia> {
        let filtros = [filtros, &Filtros::default()];
        cifras_por_dia(&base.conexion, filtros, dia(desde), dia(hasta))
            .unwrap()
            .into_values()
            .collect()
    }

    #[test]
    fn la_sesion_de_2330_a_0030_reparte_600_y_200() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        sesion(
            &mut base,
            novela,
            None,
            ("2026-12-10 23:30:00", "2026-12-11 00:30:00"),
            &[
                ("2026-12-10 23:40:00", None, 600),
                ("2026-12-11 00:10:00", None, 200),
            ],
            &Cierre::default(),
        );
        let todo = Filtros::default();
        let dias = cifras(&base, &todo, "2026-12-01", "2026-12-31");
        let resumen: Vec<_> = dias
            .iter()
            .map(|dia| (dia.escritas, dia.segundos, dia.sesiones))
            .collect();
        assert_eq!(resumen, [(600, 1_800, 1), (200, 1_800, 1)]);

        // Al elegir los dos días se cuenta una vez. Con uno, se dice que está a medias.
        let dos = base
            .detalle_de_dias(&todo, &[dia("2026-12-10"), dia("2026-12-11")])
            .unwrap();
        assert_eq!((dos.total.escritas, dos.total.sesiones), (800, 1));
        assert!(!dos.sesiones[0].a_medias);
        let segundo = base.detalle_de_dias(&todo, &[dia("2026-12-11")]).unwrap();
        assert_eq!((segundo.total.escritas, segundo.total.sesiones), (200, 1));
        assert!(segundo.sesiones[0].a_medias);
        assert!(base.detalle_de_dias(&todo, &[]).is_err());
    }

    #[test]
    fn las_pausas_y_las_salidas_van_al_dia_en_que_empiezan() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let horas = ("2026-12-10 23:30:00", "2026-12-11 00:30:00");
        let nada = Cierre::default();
        sesion(&mut base, novela, None, horas, &[], &nada);
        let hora = |texto: &str| {
            let consulta = "SELECT strftime('%Y-%m-%dT%H:%M:%SZ', ?1, 'utc')";
            let leer = |fila: &rusqlite::Row| fila.get::<_, String>(0);
            base.conexion.query_row(consulta, [texto], leer).unwrap()
        };
        base.conexion.execute("DELETE FROM tramo_foco", []).unwrap();
        for (origen, inicio, fin) in [
            ("manual", "2026-12-10 23:55:00", "2026-12-11 00:05:00"),
            ("salida", "2026-12-11 00:10:00", "2026-12-11 00:12:00"),
        ] {
            base.conexion
                .execute(
                    "INSERT INTO pausa (sesion_id, inicio, fin, origen)
                     SELECT id, ?1, ?2, ?3 FROM sesion",
                    [hora(inicio), hora(fin), origen.into()],
                )
                .unwrap();
        }
        // Dos programas seguidos son una salida. La de la pausa hecha a mano no cuenta.
        for (papel, inicio, fin) in [
            ("escritura", "2026-12-10 23:30:00", "2026-12-10 23:56:00"),
            ("fuera", "2026-12-10 23:56:00", "2026-12-10 23:58:00"),
            ("escritura", "2026-12-10 23:58:00", "2026-12-11 00:10:00"),
            ("fuera", "2026-12-11 00:10:00", "2026-12-11 00:11:00"),
            ("fuera", "2026-12-11 00:11:00", "2026-12-11 00:12:00"),
        ] {
            base.conexion
                .execute(
                    "INSERT INTO tramo_foco (sesion_id, inicio, fin, papel)
                     SELECT id, ?1, ?2, ?3 FROM sesion",
                    [hora(inicio), hora(fin), papel.into()],
                )
                .unwrap();
        }
        let ver = |dias: &[Dia]| {
            let detalle = base.detalle_de_dias(&Filtros::default(), dias).unwrap();
            let suyas = detalle.interrupciones;
            (suyas.pausas, suyas.pausa_s, suyas.salidas, suyas.fuera_s)
        };
        assert_eq!(ver(&[dia("2026-12-10")]), (1, 600, 0, 0));
        assert_eq!(ver(&[dia("2026-12-11")]), (1, 120, 1, 120));
        let los_dos = [dia("2026-12-10"), dia("2026-12-11")];
        assert_eq!(ver(&los_dos), (2, 720, 1, 120));
        // Lo mismo que dice la ficha de la sesión.
        let ficha = &base.historial(1).unwrap()[0];
        assert_eq!((ficha.pausa_s, ficha.salidas), (720, 1));
    }

    #[test]
    fn cada_filtro_deja_pasar_solo_lo_suyo() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let diario = base.crear_proyecto(&proyecto("Diario", 0), 0).unwrap();
        let noche = base.crear_etiqueta("noche", None).unwrap();
        let borrador = base.crear_etiqueta("borrador", None).unwrap();
        let con_etiquetas = Cierre {
            etiquetas: vec![noche, borrador],
            ..Cierre::default()
        };
        let horas = ("2026-12-10 10:00:00", "2026-12-10 10:30:00");
        let escrito = [("2026-12-10 10:00:00", None, 500)];
        sesion(&mut base, novela, None, horas, &escrito, &con_etiquetas);
        manana(&mut base, diario, "2026-12-10", 70);
        let ahora = momento(&base, "2026-12-10 20:00:00");
        base.anadir_a_mano(novela, "2026-12-10", 9, ahora).unwrap();

        let escritas = |base: &Base, filtros: Filtros| -> i64 {
            let dias = cifras(base, &filtros, "2026-12-10", "2026-12-10");
            dias.iter().map(|dia| dia.escritas).sum()
        };
        let de = |proyecto, etiquetas: &[i64]| Filtros {
            proyecto,
            etiquetas: etiquetas.to_vec(),
            ..Filtros::default()
        };
        assert_eq!(escritas(&base, Filtros::default()), 579);
        // Lo añadido a mano cuenta en su proyecto, pero no tiene etiquetas.
        assert_eq!(escritas(&base, de(Some(novela), &[])), 509);
        assert_eq!(escritas(&base, de(None, &[noche])), 500);
        // Con las dos no se cuenta dos veces.
        assert_eq!(escritas(&base, de(None, &[noche, borrador])), 500);
        assert_eq!(escritas(&base, de(Some(diario), &[noche])), 0);

        // Los del calendario se suman a los del panel.
        let mut solo_novela = calendario("Novela");
        solo_novela.filtros = de(Some(novela), &[]);
        let uno = (dia("2026-12-10"), dia("2026-12-10"));
        let ver = |filtros: Filtros| {
            let dias = base.dias_de_calendario(&solo_novela, &filtros, uno, ahora);
            dias.unwrap()[0].escritas
        };
        assert_eq!(ver(Filtros::default()), 509);
        assert_eq!(ver(de(Some(diario), &[])), 0);

        // Y lo que va a la papelera deja de contar.
        base.borrar(Tipo::Proyecto, diario, ahora).unwrap();
        assert_eq!(escritas(&base, Filtros::default()), 509);
    }

    #[test]
    fn la_suma_de_los_dias_es_la_del_historial() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        for (numero, palabras) in [300, 0, 1_200, 45].into_iter().enumerate() {
            let dia = dia("2026-12-05").mas(numero as i64).to_string();
            manana(&mut base, novela, &dia, palabras);
        }
        // Una corrección con el total del editor, que solo suma en el avance.
        let horas = ("2026-12-09 23:50:00", "2026-12-10 00:20:00");
        let cierre = Cierre {
            total: Some(2_000),
            ..Cierre::default()
        };
        let escrito = [("2026-12-09 23:55:00", None, 100)];
        sesion(&mut base, novela, None, horas, &escrito, &cierre);

        let dias = cifras(&base, &Filtros::default(), "2026-12-01", "2026-12-31");
        let historial = base.historial(100).unwrap();
        let de_los_dias = |cual: fn(&CifrasDeDia) -> i64| dias.iter().map(cual).sum::<i64>();
        let de_sesiones = |cual: fn(&FichaSesion) -> i64| historial.iter().map(cual).sum::<i64>();
        assert_eq!(de_los_dias(|d| d.escritas), de_sesiones(|s| s.escritas));
        assert_eq!(de_los_dias(|d| d.avance), de_sesiones(|s| s.avance));
        assert_eq!(de_los_dias(|d| d.avance), 2_000);
        assert_eq!(de_los_dias(|d| d.segundos), de_sesiones(|s| s.trabajado_s));
    }

    #[test]
    fn el_porcentaje_de_un_objetivo_diario_y_de_uno_mensual() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        manana(&mut base, novela, "2026-12-02", 250);
        manana(&mut base, novela, "2026-12-04", 500);
        let ahora = momento(&base, "2026-12-05 12:00:00");
        let mut ver = |periodo, meta| {
            let objetivo = base
                .guardar_objetivo(None, &ficha(periodo, meta), ahora)
                .unwrap();
            let mut del_objetivo = calendario("Objetivo");
            del_objetivo.medidas[0].medida = MedidaDeDia::Objetivo;
            del_objetivo.medidas[0].objetivo = Some(objetivo);
            del_objetivo.medidas[0].umbrales = [1.0, 50.0, 75.0, 100.0];
            let tramo = (dia("2026-11-30"), dia("2026-12-06"));
            base.dias_de_calendario(&del_objetivo, &Filtros::default(), tramo, ahora)
                .unwrap()
                .iter()
                .map(|dia| (dia.valores[0], dia.nivel))
                .collect::<Vec<_>>()
        };
        // Antes de empezar y a partir de mañana no se sabe.
        let diario = ver(Periodo::Diario, 500.0);
        assert_eq!(diario[0], (None, 0));
        assert_eq!(
            diario[2..5],
            [(Some(50.0), 2), (Some(0.0), 0), (Some(100.0), 4)]
        );
        assert_eq!(diario[6], (None, 0));
        // En el mensual, lo que se llevaba al acabar cada día.
        let mensual = ver(Periodo::Mensual, 1_000.0);
        assert_eq!(
            mensual[2..5],
            [(Some(25.0), 1), (Some(25.0), 1), (Some(75.0), 3)]
        );
    }

    #[test]
    fn los_filtros_del_panel_se_recuerdan_sin_lo_borrado() {
        let mut base = en_memoria();
        assert_eq!(base.filtros_del_panel().unwrap(), Filtros::default());
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let noche = base.crear_etiqueta("noche", None).unwrap();
        let tarde = base.crear_etiqueta("tarde", None).unwrap();
        let puestos = Filtros {
            proyecto: Some(novela),
            plantilla: None,
            etiquetas: vec![noche, tarde],
        };
        base.guardar_filtros_del_panel(&puestos).unwrap();
        assert_eq!(base.filtros_del_panel().unwrap(), puestos);
        base.borrar(Tipo::Proyecto, novela, 0).unwrap();
        base.borrar(Tipo::Etiqueta, noche, 0).unwrap();
        let quedan = base.filtros_del_panel().unwrap();
        assert_eq!((quedan.proyecto, quedan.etiquetas), (None, vec![tarde]));
    }

    /// Cinco años con dos sesiones al día. El límite del documento para abrir el panel es de
    /// dos segundos, y aquí se pide mucho menos.
    #[test]
    fn cinco_anos_de_datos_se_leen_deprisa() {
        let mut base = en_memoria();
        base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        base.conexion
            .execute_batch(
                "WITH RECURSIVE n (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 3651)
                 INSERT INTO sesion (id, proyecto_id, estado, inicio, fin, dia_inicio, dia_fin,
                   ultima_senal)
                 SELECT i + 1, 1, 'finalizada', strftime('%Y-%m-%dT%H:%M:%SZ', t, 'unixepoch'),
                   strftime('%Y-%m-%dT%H:%M:%SZ', t + 3600, 'unixepoch'),
                   date(t, 'unixepoch', 'localtime'), date(t + 3600, 'unixepoch', 'localtime'),
                   strftime('%Y-%m-%dT%H:%M:%SZ', t + 3600, 'unixepoch')
                 FROM (SELECT i, unixepoch('2022-01-01 08:00:00') + i * 43200 AS t FROM n);
                 INSERT INTO pausa (sesion_id, inicio, fin, origen)
                 SELECT id, strftime('%Y-%m-%dT%H:%M:%SZ', unixepoch(inicio) + 600, 'unixepoch'),
                   strftime('%Y-%m-%dT%H:%M:%SZ', unixepoch(inicio) + 900, 'unixepoch'), 'manual'
                 FROM sesion;
                 WITH RECURSIVE m (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM m WHERE i < 49)
                 INSERT INTO registro_palabras (proyecto_id, sesion_id, momento, dia, escritas,
                   origen)
                 SELECT 1, id, inicio, dia_inicio, 10, 'teclado' FROM sesion, m;",
            )
            .unwrap();
        let ahora = momento(&base, "2026-12-31 12:00:00");
        let antes = std::time::Instant::now();
        let ver = |desde: &str, hasta: &str| {
            let tramo = (dia(desde), dia(hasta));
            base.dias_de_calendario(&calendario("Todo"), &Filtros::default(), tramo, ahora)
                .unwrap()
        };
        let todo = ver("2022-01-01", "2026-12-31");
        let tardo_todo = antes.elapsed();
        ver("2026-01-01", "2026-12-31");
        let tardo_el_ano = antes.elapsed() - tardo_todo;
        let antes_del_ano = std::time::Instant::now();
        let ano: Vec<Dia> = dia("2026-01-01").hasta(dia("2026-12-31")).collect();
        let detalle = base.detalle_de_dias(&Filtros::default(), &ano).unwrap();
        let tardo_el_detalle = antes_del_ano.elapsed();
        println!("detalle de un año: {tardo_el_detalle:?}");
        // Los datos de al lado de un calendario de un año, con las listas.
        let antes_de_los_datos = std::time::Instant::now();
        let mut con_listas = calendario("Todo");
        con_listas.datos = [Dato::Proyectos, Dato::Etiquetas, Dato::Plantillas]
            .map(|dato| DatoDeTramo { dato, campo: None })
            .to_vec();
        let un_ano = (ano[0], ano[ano.len() - 1]);
        let totales = base.totales_de_calendario(&con_listas, &Filtros::default(), un_ano);
        let tardaron_los_datos = antes_de_los_datos.elapsed();
        println!("datos de un año: {tardaron_los_datos:?}");
        assert_eq!(totales.unwrap().proyectos[0].escritas, 365_000);
        assert!(
            tardaron_los_datos.as_secs_f64() < 2.0,
            "{tardaron_los_datos:?}"
        );
        assert_eq!(detalle.total.sesiones, 730);
        assert!(tardo_el_detalle.as_secs_f64() < 2.0, "{tardo_el_detalle:?}");
        println!("cinco años: {tardo_todo:?}; el último: {tardo_el_ano:?}");
        assert_eq!(
            todo.iter().map(|dia| dia.escritas).sum::<i64>(),
            3_652 * 500
        );
        assert!(tardo_todo.as_secs_f64() < 2.0, "{tardo_todo:?}");
    }
}
