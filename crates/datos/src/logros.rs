//! Los logros: los hitos de una sesión, los objetivos que se completan en ella y sus metas.
//!
//! Solo nacen de una sesión. Las palabras añadidas a mano y las correcciones no los crean ni
//! los quitan, porque se guardan sin pasar por `con_logros`.

use nucleo::{completados, nuevos, Completado, Dia, Medida, Parcial};
use rusqlite::{params, Row, ToSql};
use serde::{Deserialize, Serialize};

use crate::objetivos::{leer_dia, una_medida};
use crate::{Base, Resultado};

/// Qué se ha conseguido.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum TipoLogro {
    Hito,
    MetaTiempo,
    MetaPalabras,
    /// Lo que tocaba en el día.
    ObjetivoHoy,
    /// La meta de un objetivo, entera o la de su periodo.
    ObjetivoMeta,
}

/// El objetivo de un logro, con lo que hace falta para decir su cantidad.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ObjetivoLogrado {
    pub id: i64,
    pub nombre: String,
    pub medida: Medida,
    pub nombre_campo: Option<String>,
}

/// Un logro, como se enseña.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Logro {
    pub tipo: TipoLogro,
    /// Palabras, minutos o la unidad del objetivo.
    pub valor: f64,
    /// En segundos desde 1970.
    pub momento: i64,
    pub sesion: i64,
    /// El de la sesión.
    pub proyecto: String,
    pub objetivo: Option<ObjetivoLogrado>,
}

/// Un hito que todavía no se ha guardado: sus palabras y cuándo se llegó.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Hito {
    pub palabras: i64,
    pub momento: i64,
}

/// De qué se quieren ver los logros. Llega como `{ "tipo": "sesion", "id": 3 }`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(tag = "tipo", content = "id", rename_all = "snake_case")]
pub enum DeLogros {
    Sesion(i64),
    Objetivo(i64),
    /// Las sesiones que pasan de la medianoche son del día en que empezaron.
    Dia(Dia),
}

/// Cada lista añade cuáles quiere. Lo que está en la papelera no sale.
const LOGROS: &str = "SELECT l.tipo, l.valor, unixepoch(l.momento), l.sesion_id, p.nombre,
    o.id, o.nombre, o.medida, c.nombre
  FROM v_logro l
  JOIN sesion s ON s.id = l.sesion_id AND s.borrado_en IS NULL
  JOIN proyecto p ON p.id = s.proyecto_id AND p.borrado_en IS NULL
  LEFT JOIN objetivo o ON o.id = l.objetivo_id
  LEFT JOIN proyecto po ON po.id = o.proyecto_id
  LEFT JOIN campo c ON c.id = o.campo_id
  WHERE o.borrado_en IS NULL AND po.borrado_en IS NULL";

impl Base {
    /// Guarda algo de una sesión y devuelve los objetivos que se han completado con ello.
    ///
    /// Un fallo al mirar los objetivos no impide guardar lo escrito: solo se pierde el logro.
    pub fn con_logros(
        &mut self,
        sesion: i64,
        momento: i64,
        guardar: impl FnOnce(&mut Self) -> Resultado<()>,
    ) -> Resultado<Vec<Logro>> {
        let antes = self.completados_en(sesion);
        guardar(self)?;
        let logrados = antes.and_then(|antes| self.apuntar_objetivos(sesion, momento, &antes));
        Ok(logrados.unwrap_or_else(|error| {
            eprintln!("no se pudieron mirar los objetivos: {error}");
            Vec::new()
        }))
    }

    /// Apunta los hitos de una sesión. Los que ya estaban no se repiten.
    pub fn apuntar_hitos(&self, sesion: i64, hitos: &[Hito]) -> Resultado<()> {
        for hito in hitos {
            self.conexion.execute(
                "INSERT OR IGNORE INTO logro (sesion_id, tipo, valor, momento)
                 VALUES (?1, 'hito', ?2, strftime('%Y-%m-%dT%H:%M:%SZ', ?3, 'unixepoch'))",
                params![sesion, hito.palabras, hito.momento],
            )?;
        }
        Ok(())
    }

    /// Enseña o no los logros de una sesión. No cambia su plantilla.
    pub fn mostrar_logros(&self, sesion: i64, mostrar: bool) -> Resultado<()> {
        self.conexion.execute(
            "UPDATE sesion SET logros = ?2 WHERE id = ?1",
            params![sesion, mostrar],
        )?;
        Ok(())
    }

    /// Si los logros de una sesión salen en la pantalla y si suenan.
    pub fn avisos_de_logros(&self, sesion: i64) -> Resultado<(bool, bool)> {
        let avisos = self.conexion.query_row(
            "SELECT logros, sonido_logros FROM sesion WHERE id = ?1",
            [sesion],
            |fila| Ok((fila.get(0)?, fila.get(1)?)),
        )?;
        Ok(avisos)
    }

    /// Los logros de una sesión, de un objetivo o de un día, del primero al último.
    pub fn logros(&self, de: DeLogros) -> Resultado<Vec<Logro>> {
        match de {
            DeLogros::Sesion(id) => self.leer_logros("AND l.sesion_id = ?1", &[&id]),
            DeLogros::Objetivo(id) => self.leer_logros("AND l.objetivo_id = ?1", &[&id]),
            DeLogros::Dia(dia) => self.leer_logros("AND s.dia_inicio = ?1", &[&dia.to_string()]),
        }
    }

    fn leer_logros(&self, cuales: &str, valores: &[&dyn ToSql]) -> Resultado<Vec<Logro>> {
        let mut consulta = self
            .conexion
            .prepare(&format!("{LOGROS} {cuales} ORDER BY l.momento, l.valor"))?;
        let filas = consulta.query_map(valores, leer_logro)?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Lo que tienen completado los objetivos el día de una sesión, que es al que se apunta lo
    /// que se hace en ella aunque pase de la medianoche.
    fn completados_en(&self, sesion: i64) -> Resultado<Vec<Completado>> {
        let dia: String = self.conexion.query_row(
            "SELECT dia_inicio FROM sesion WHERE id = ?1",
            [sesion],
            |fila| fila.get(0),
        )?;
        let dia = leer_dia(&dia)?;
        Ok(self
            .situaciones(dia)?
            .iter()
            .flat_map(|(id, periodo, situacion)| completados(*id, *periodo, situacion, dia))
            .collect())
    }

    /// Guarda los objetivos que se han completado desde `antes` y devuelve los que no constaban.
    fn apuntar_objetivos(
        &self,
        sesion: i64,
        momento: i64,
        antes: &[Completado],
    ) -> Resultado<Vec<Logro>> {
        let mut logrados = Vec::new();
        for uno in nuevos(antes, &self.completados_en(sesion)?) {
            let tipo = match uno.parte {
                Parcial::Hoy => "objetivo_hoy",
                Parcial::Meta => "objetivo_meta",
            };
            let periodo = uno.periodo.map(|dia| dia.to_string()).unwrap_or_default();
            let apuntados = self.conexion.execute(
                "INSERT OR IGNORE INTO logro
                   (sesion_id, objetivo_id, tipo, valor, momento, periodo)
                 VALUES (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%SZ', ?5, 'unixepoch'), ?6)",
                params![sesion, uno.objetivo, tipo, uno.valor, momento, periodo],
            )?;
            if apuntados > 0 {
                logrados.extend(self.leer_logros(
                    "AND l.objetivo_id = ?1 AND l.tipo = ?2 AND l.valor = ?3
                     AND unixepoch(l.momento) = ?4",
                    &[&uno.objetivo, &tipo, &uno.valor, &momento],
                )?);
            }
        }
        Ok(logrados)
    }
}

fn leer_logro(fila: &Row) -> rusqlite::Result<Logro> {
    let tipo: String = fila.get(0)?;
    let objetivo = match fila.get::<_, Option<i64>>(5)? {
        Some(id) => Some(ObjetivoLogrado {
            id,
            nombre: fila.get(6)?,
            medida: una_medida(&fila.get::<_, String>(7)?),
            nombre_campo: fila.get(8)?,
        }),
        None => None,
    };
    Ok(Logro {
        tipo: match tipo.as_str() {
            "meta_tiempo" => TipoLogro::MetaTiempo,
            "meta_palabras" => TipoLogro::MetaPalabras,
            "objetivo_hoy" => TipoLogro::ObjetivoHoy,
            "objetivo_meta" => TipoLogro::ObjetivoMeta,
            _ => TipoLogro::Hito,
        },
        valor: fila.get(1)?,
        momento: fila.get(2)?,
        sesion: fila.get(3)?,
        proyecto: fila.get(4)?,
        objetivo,
    })
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::objetivos::pruebas::{dia, ficha, momento};
    use crate::papelera::Tipo;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;
    use nucleo::{Cifras, Hecho, Lote, Meta, Periodo};

    fn tipos(logros: &[Logro]) -> Vec<(TipoLogro, f64)> {
        logros.iter().map(|uno| (uno.tipo, uno.valor)).collect()
    }

    /// Una base con un proyecto y una sesión empezada a esa hora.
    fn con_sesion(inicio: &str) -> (Base, i64, i64) {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let sesion = empezar(&mut base, novela, inicio);
        (base, novela, sesion)
    }

    fn empezar(base: &mut Base, novela: i64, inicio: &str) -> i64 {
        let inicio = momento(base, inicio);
        base.iniciar_sesion(novela, None, &Opciones::por_defecto(vec![]), inicio)
            .unwrap()
    }

    /// Guarda palabras como lo hace la aplicación y devuelve lo logrado.
    fn escribir(base: &mut Base, sesion: i64, hora: &str, escritas: u32) -> Vec<Logro> {
        let momento = momento(base, hora);
        let lote = Lote {
            momento,
            aplicacion: None,
            cifras: Cifras {
                escritas,
                ..Cifras::default()
            },
        };
        base.con_logros(sesion, momento, |base| {
            base.guardar_avance(sesion, &[lote], &[], momento)
        })
        .unwrap()
    }

    #[test]
    fn un_diario_se_logra_una_sola_vez_al_dia() {
        let (mut base, novela, sesion) = con_sesion("2026-12-23 10:00:00");
        let ahora = momento(&base, "2026-12-23 10:00:00");
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Diario, 500.0), ahora)
            .unwrap();
        assert!(escribir(&mut base, sesion, "2026-12-23 10:05:00", 400).is_empty());
        let logrado = escribir(&mut base, sesion, "2026-12-23 10:10:00", 100);
        assert_eq!(tipos(&logrado), [(TipoLogro::ObjetivoMeta, 500.0)]);
        assert_eq!(logrado[0].objetivo.as_ref().unwrap().id, id);
        assert_eq!(logrado[0].proyecto, "Novela");
        assert!(escribir(&mut base, sesion, "2026-12-23 10:15:00", 300).is_empty());
        let fin = momento(&base, "2026-12-23 11:00:00");
        base.finalizar_sesion(sesion, fin, &Cierre::default(), fin)
            .unwrap();

        // En otra sesión del mismo día ya estaba cumplido. Al día siguiente, de nuevo.
        let otra = empezar(&mut base, novela, "2026-12-23 12:00:00");
        assert!(escribir(&mut base, otra, "2026-12-23 12:05:00", 600).is_empty());
        let fin = momento(&base, "2026-12-23 12:30:00");
        base.finalizar_sesion(otra, fin, &Cierre::default(), fin)
            .unwrap();
        let siguiente = empezar(&mut base, novela, "2026-12-24 10:00:00");
        assert_eq!(
            escribir(&mut base, siguiente, "2026-12-24 10:05:00", 500).len(),
            1
        );
        assert_eq!(base.logros(DeLogros::Objetivo(id)).unwrap().len(), 2);
        assert_eq!(
            base.logros(DeLogros::Dia(dia("2026-12-23"))).unwrap().len(),
            1
        );
    }

    /// Lo escrito pasada la medianoche es del día en que empezó la sesión, y su logro también.
    #[test]
    fn pasada_la_medianoche_se_logra_lo_del_dia_de_la_sesion() {
        let (mut base, _, sesion) = con_sesion("2026-12-24 23:30:00");
        let ahora = momento(&base, "2026-12-24 23:30:00");
        base.guardar_objetivo(None, &ficha(Periodo::Diario, 700.0), ahora)
            .unwrap();
        assert!(escribir(&mut base, sesion, "2026-12-24 23:45:00", 600).is_empty());
        assert_eq!(
            escribir(&mut base, sesion, "2026-12-25 00:10:00", 200).len(),
            1
        );
        assert_eq!(
            base.logros(DeLogros::Dia(dia("2026-12-24"))).unwrap().len(),
            1
        );
        assert!(base
            .logros(DeLogros::Dia(dia("2026-12-25")))
            .unwrap()
            .is_empty());
    }

    #[test]
    fn el_hito_y_el_objetivo_a_la_vez_se_guardan_los_dos() {
        let (mut base, _, sesion) = con_sesion("2026-12-23 10:00:00");
        let ahora = momento(&base, "2026-12-23 10:00:00");
        base.guardar_objetivo(None, &ficha(Periodo::Unico, 100.0), ahora)
            .unwrap();
        let hito = Hito {
            palabras: 100,
            momento: momento(&base, "2026-12-23 10:05:00"),
        };
        base.apuntar_hitos(sesion, &[hito]).unwrap();
        base.apuntar_hitos(sesion, &[hito]).unwrap();
        escribir(&mut base, sesion, "2026-12-23 10:05:00", 100);
        let suyos = base.logros(DeLogros::Sesion(sesion)).unwrap();
        assert_eq!(suyos.len(), 2);
        assert!(suyos.iter().any(|uno| uno.tipo == TipoLogro::Hito));
    }

    #[test]
    fn las_palabras_a_mano_no_crean_ni_dejan_pendiente_un_logro() {
        let (mut base, novela, sesion) = con_sesion("2026-12-23 10:00:00");
        let ahora = momento(&base, "2026-12-23 10:00:00");
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Unico, 500.0), ahora)
            .unwrap();
        base.conexion
            .execute(
                "INSERT INTO registro_palabras (proyecto_id, momento, dia, escritas, origen)
                 VALUES (?1, '2026-12-23T10:01:00Z', '2026-12-23', 600, 'manual')",
                [novela],
            )
            .unwrap();
        assert!(escribir(&mut base, sesion, "2026-12-23 10:05:00", 50).is_empty());
        assert!(base.logros(DeLogros::Objetivo(id)).unwrap().is_empty());
    }

    #[test]
    fn al_finalizar_se_logran_los_de_sesiones_y_continuar_no_los_repite() {
        let (mut base, _, sesion) = con_sesion("2026-12-23 10:00:00");
        let fin = momento(&base, "2026-12-23 10:30:00");
        let sesiones = crate::objetivos::FichaObjetivo {
            medida: Medida::Sesiones,
            ..ficha(Periodo::Diario, 1.0)
        };
        base.guardar_objetivo(None, &sesiones, fin).unwrap();
        let finalizar = |base: &mut Base| {
            base.con_logros(sesion, fin, |base| {
                base.finalizar_sesion(sesion, fin, &Cierre::default(), fin)
            })
            .unwrap()
            .len()
        };
        assert_eq!(finalizar(&mut base), 1);
        base.reabrir_sesion(sesion).unwrap();
        assert_eq!(finalizar(&mut base), 0);
        assert_eq!(base.logros(DeLogros::Sesion(sesion)).unwrap().len(), 1);
    }

    /// Si se dice que acabó antes, lo que se logró después con el tiempo sobra.
    #[test]
    fn acabar_antes_quita_los_objetivos_de_despues() {
        let (mut base, _, sesion) = con_sesion("2026-12-23 10:00:00");
        let ahora = momento(&base, "2026-12-23 10:20:00");
        let de_tiempo = crate::objetivos::FichaObjetivo {
            medida: Medida::Tiempo,
            ..ficha(Periodo::Diario, 20.0)
        };
        base.guardar_objetivo(None, &de_tiempo, ahora).unwrap();
        let logrado = base
            .con_logros(sesion, ahora, |base| {
                base.guardar_avance(sesion, &[], &[], ahora)
            })
            .unwrap();
        assert_eq!(logrado.len(), 1);
        let fin = momento(&base, "2026-12-23 10:10:00");
        base.finalizar_sesion(sesion, fin, &Cierre::default(), ahora)
            .unwrap();
        assert!(base.logros(DeLogros::Sesion(sesion)).unwrap().is_empty());
    }

    #[test]
    fn las_metas_de_la_sesion_salen_y_lo_borrado_no() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let inicio = momento(&base, "2026-12-23 10:00:00");
        let opciones = Opciones {
            meta_minutos: Some(25),
            ..Opciones::por_defecto(vec![])
        };
        let sesion = base
            .iniciar_sesion(novela, None, &opciones, inicio)
            .unwrap();
        let alcanzada = Hecho::MetaAlcanzada {
            meta: Meta::Tiempo,
            momento: inicio + 1_500,
        };
        base.guardar_avance(sesion, &[], &[alcanzada], inicio + 1_500)
            .unwrap();
        let fin = inicio + 1_800;
        base.finalizar_sesion(sesion, fin, &Cierre::default(), fin)
            .unwrap();
        let suyos = base.logros(DeLogros::Sesion(sesion)).unwrap();
        assert_eq!(tipos(&suyos), [(TipoLogro::MetaTiempo, 25.0)]);
        assert_eq!(suyos[0].momento, inicio + 1_500);

        base.borrar(Tipo::Sesion, sesion, fin).unwrap();
        assert!(base
            .logros(DeLogros::Dia(dia("2026-12-23")))
            .unwrap()
            .is_empty());
    }

    #[test]
    fn el_boton_de_la_sesion_sigue_igual_al_continuarla() {
        let (base, _, sesion) = con_sesion("2026-12-23 10:00:00");
        let muestra = |base: &Base| base.sesion_abierta().unwrap().unwrap().opciones.logros;
        assert!(muestra(&base));
        assert_eq!(base.avisos_de_logros(sesion).unwrap(), (true, true));
        base.mostrar_logros(sesion, false).unwrap();
        base.marcar_interrumpida().unwrap();
        assert!(!muestra(&base));
        assert_eq!(base.avisos_de_logros(sesion).unwrap(), (false, true));
    }
}
