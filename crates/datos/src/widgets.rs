//! Los widgets que hay: el de la sesión y los de objetivos, y dónde aparece cada uno.

use nucleo::Lado;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::{Base, ErrorDatos, Resultado};

/// El número del widget de la sesión: la migración 009 lo crea el primero.
pub const DE_SESION: i64 = 1;

/// Un widget guardado. El de la sesión está siempre; los demás los crea el usuario.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Widget {
    pub id: i64,
    /// Si es el de la sesión. Los demás son de objetivos.
    pub de_sesion: bool,
    /// Si tiene puesta la chincheta.
    pub fijado: bool,
    /// Los objetivos que enseña, aunque alguno esté archivado.
    pub objetivos: Vec<i64>,
}

/// En qué parte del monitor aparece.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Cuadro {
    ArribaIzquierda,
    Arriba,
    ArribaDerecha,
    Izquierda,
    Centro,
    Derecha,
    AbajoIzquierda,
    Abajo,
    AbajoDerecha,
    /// Donde estaba la última vez.
    DondeLoDeje,
}

/// Cada cuadro con el nombre con el que se guarda, que es el mismo que recibe la interfaz.
const CUADROS: [(Cuadro, &str); 10] = [
    (Cuadro::ArribaIzquierda, "arriba_izquierda"),
    (Cuadro::Arriba, "arriba"),
    (Cuadro::ArribaDerecha, "arriba_derecha"),
    (Cuadro::Izquierda, "izquierda"),
    (Cuadro::Centro, "centro"),
    (Cuadro::Derecha, "derecha"),
    (Cuadro::AbajoIzquierda, "abajo_izquierda"),
    (Cuadro::Abajo, "abajo"),
    (Cuadro::AbajoDerecha, "abajo_derecha"),
    (Cuadro::DondeLoDeje, "donde_lo_deje"),
];

impl Cuadro {
    fn texto(self) -> &'static str {
        CUADROS
            .iter()
            .find(|(cuadro, _)| *cuadro == self)
            .map_or("", |(_, texto)| texto)
    }

    /// A qué lados se arrima, a lo ancho y a lo alto. `None` en «donde lo dejé».
    pub fn lados(self) -> Option<(Lado, Lado)> {
        use Lado::{Centro, Final, Principio};
        Some(match self {
            Self::ArribaIzquierda => (Principio, Principio),
            Self::Arriba => (Centro, Principio),
            Self::ArribaDerecha => (Final, Principio),
            Self::Izquierda => (Principio, Centro),
            Self::Centro => (Centro, Centro),
            Self::Derecha => (Final, Centro),
            Self::AbajoIzquierda => (Principio, Final),
            Self::Abajo => (Centro, Final),
            Self::AbajoDerecha => (Final, Final),
            Self::DondeLoDeje => return None,
        })
    }
}

/// El último sitio en el que se dejó.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UltimoSitio {
    pub monitor: String,
    /// Píxeles desde la esquina del monitor. Así vale aunque cambie la posición de este.
    pub x: i32,
    pub y: i32,
}

/// Lo elegido en los ajustes y lo último que se sabe de él.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LugarWidget {
    pub cuadro: Cuadro,
    /// El monitor elegido. Vacío si es el principal.
    pub monitor: Option<String>,
    pub ultimo: Option<UltimoSitio>,
}

impl Base {
    /// Los widgets, primero el de la sesión.
    pub fn widgets(&self) -> Resultado<Vec<Widget>> {
        let mut consulta = self.conexion.prepare(
            "SELECT id, tipo = 'sesion', fijado FROM widget
             WHERE tipo IN ('sesion', 'objetivos') ORDER BY tipo <> 'sesion', id",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Widget {
                id: fila.get(0)?,
                de_sesion: fila.get(1)?,
                fijado: fila.get(2)?,
                objetivos: Vec::new(),
            })
        })?;
        let mut widgets: Vec<Widget> = filas.collect::<Result<_, _>>()?;
        for widget in &mut widgets {
            widget.objetivos = objetivos_del_widget(&self.conexion, widget.id)?;
        }
        Ok(widgets)
    }

    /// Crea un widget con esos objetivos. Devuelve su número.
    pub fn crear_widget(&mut self, objetivos: &[i64]) -> Resultado<i64> {
        let transaccion = self.conexion.transaction()?;
        transaccion.execute("INSERT INTO widget (tipo) VALUES ('objetivos')", [])?;
        let id = transaccion.last_insert_rowid();
        poner_objetivos(&transaccion, id, objetivos)?;
        transaccion.commit()?;
        Ok(id)
    }

    /// Cambia los objetivos que enseña un widget.
    pub fn cambiar_widget(&mut self, id: i64, objetivos: &[i64]) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        let es_suyo = transaccion
            .prepare("SELECT 1 FROM widget WHERE id = ?1 AND tipo = 'objetivos'")?
            .exists([id])?;
        exigir_uno(es_suyo.into())?;
        transaccion.execute("DELETE FROM widget_objetivo WHERE widget_id = ?1", [id])?;
        poner_objetivos(&transaccion, id, objetivos)?;
        transaccion.commit()?;
        Ok(())
    }

    /// Borra un widget de objetivos. Los objetivos se quedan como están. El de la sesión no
    /// se puede borrar.
    pub fn borrar_widget(&self, id: i64) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "DELETE FROM widget WHERE id = ?1 AND tipo = 'objetivos'",
            [id],
        )?)
    }

    /// Pone o quita la chincheta de un widget.
    pub fn fijar_widget(&self, id: i64, fijado: bool) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE widget SET fijado = ?2 WHERE id = ?1",
            params![id, fijado],
        )?)
    }

    /// Dónde aparece un widget.
    pub fn lugar_widget(&self, id: i64) -> Resultado<LugarWidget> {
        let lugar = self.conexion.query_row(
            "SELECT cuadro, monitor, ultimo_monitor, ultimo_x, ultimo_y FROM widget
             WHERE id = ?1",
            [id],
            |fila| {
                let cuadro: String = fila.get(0)?;
                let monitor: Option<String> = fila.get(2)?;
                let ultimo = match monitor {
                    Some(monitor) => Some(UltimoSitio {
                        monitor,
                        x: fila.get(3)?,
                        y: fila.get(4)?,
                    }),
                    None => None,
                };
                Ok(LugarWidget {
                    cuadro: CUADROS
                        .iter()
                        .find(|(_, texto)| *texto == cuadro)
                        .map_or(Cuadro::ArribaIzquierda, |(cuadro, _)| *cuadro),
                    monitor: fila.get(1)?,
                    ultimo,
                })
            },
        )?;
        Ok(lugar)
    }

    /// Elige en qué cuadro y en qué monitor aparece.
    pub fn elegir_lugar_widget(
        &self,
        id: i64,
        cuadro: Cuadro,
        monitor: Option<&str>,
    ) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE widget SET cuadro = ?2, monitor = ?3 WHERE id = ?1",
            params![id, cuadro.texto(), monitor],
        )?)
    }

    /// Recuerda dónde se ha dejado.
    pub fn recordar_sitio_widget(&self, id: i64, sitio: &UltimoSitio) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE widget SET ultimo_monitor = ?2, ultimo_x = ?3, ultimo_y = ?4
             WHERE id = ?1",
            params![id, sitio.monitor, sitio.x, sitio.y],
        )?)
    }
}

/// Los números de los objetivos que enseña un widget.
pub(crate) fn objetivos_del_widget(conexion: &Connection, id: i64) -> Resultado<Vec<i64>> {
    let mut consulta = conexion.prepare(
        "SELECT objetivo_id FROM widget_objetivo WHERE widget_id = ?1 ORDER BY objetivo_id",
    )?;
    let filas = consulta.query_map([id], |fila| fila.get(0))?;
    Ok(filas.collect::<Result<_, _>>()?)
}

fn poner_objetivos(conexion: &Connection, widget: i64, objetivos: &[i64]) -> Resultado<()> {
    for objetivo in objetivos {
        conexion.execute(
            "INSERT OR IGNORE INTO widget_objetivo (widget_id, objetivo_id) VALUES (?1, ?2)",
            [widget, *objetivo],
        )?;
    }
    Ok(())
}

/// Comprueba que había un widget que cambiar.
fn exigir_uno(cambiados: usize) -> Resultado<()> {
    if cambiados == 0 {
        return Err(ErrorDatos::NoValido("No se encuentra el widget."));
    }
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::objetivos::pruebas::ficha;
    use nucleo::Periodo;

    /// El número del widget de la sesión, el único que hay de fábrica.
    fn el_de_la_sesion(base: &Base) -> i64 {
        let widgets = base.widgets().unwrap();
        assert!(widgets[0].de_sesion);
        assert_eq!(widgets[0].id, DE_SESION);
        widgets[0].id
    }

    #[test]
    fn de_fabrica_aparece_arriba_a_la_izquierda_del_principal() {
        let base = en_memoria();
        let lugar = base.lugar_widget(el_de_la_sesion(&base)).unwrap();
        assert_eq!(lugar.cuadro, Cuadro::ArribaIzquierda);
        assert_eq!((lugar.monitor, lugar.ultimo), (None, None));
    }

    #[test]
    fn recuerda_lo_elegido_y_lo_ultimo_por_separado() {
        let mut base = en_memoria();
        let id = el_de_la_sesion(&base);
        let otro = base.crear_widget(&[]).unwrap();
        let sitio = UltimoSitio {
            monitor: "B".into(),
            x: -5,
            y: 300,
        };
        base.recordar_sitio_widget(id, &sitio).unwrap();
        // Todos los nombres los admite la tabla y vuelven iguales
        for (cuadro, _) in CUADROS {
            base.elegir_lugar_widget(id, cuadro, Some("A")).unwrap();
            let lugar = base.lugar_widget(id).unwrap();
            assert_eq!(lugar.cuadro, cuadro);
            assert_eq!(lugar.monitor.as_deref(), Some("A"));
            assert_eq!(lugar.ultimo.as_ref(), Some(&sitio));
        }
        // El otro sigue en el suyo
        assert_eq!(base.lugar_widget(otro).unwrap().ultimo, None);
    }

    #[test]
    fn se_crean_se_cambian_y_se_borran_sin_tocar_los_objetivos() {
        let mut base = en_memoria();
        let sesion = el_de_la_sesion(&base);
        let diario = ficha(Periodo::Diario, 500.0);
        let uno = base.guardar_objetivo(None, &diario, 0).unwrap();
        let dos = base.guardar_objetivo(None, &diario, 0).unwrap();

        let id = base.crear_widget(&[dos, uno]).unwrap();
        base.fijar_widget(id, true).unwrap();
        let widgets = base.widgets().unwrap();
        assert_eq!(widgets.len(), 2);
        assert_eq!(widgets[1].objetivos, [uno, dos]);
        assert_eq!((widgets[0].fijado, widgets[1].fijado), (false, true));

        base.cambiar_widget(id, &[dos]).unwrap();
        let salen = |base: &Base| -> Vec<i64> {
            let vistas = base.objetivos_de_widget(id, 0).unwrap();
            vistas.iter().map(|vista| vista.id).collect()
        };
        assert_eq!(salen(&base), [dos]);
        // Archivado no sale, pero vuelve al sacarlo del archivo.
        base.archivar_objetivo(dos, true).unwrap();
        assert!(salen(&base).is_empty());
        base.archivar_objetivo(dos, false).unwrap();
        assert_eq!(salen(&base), [dos]);

        // El de la sesión ni enseña objetivos ni se borra.
        assert!(base.cambiar_widget(sesion, &[uno]).is_err());
        assert!(base.borrar_widget(sesion).is_err());
        base.borrar_widget(id).unwrap();
        assert_eq!(base.widgets().unwrap().len(), 1);
        assert_eq!(base.objetivos(0).unwrap().len(), 2);
    }
}
