//! El widget: qué objetivos enseña, si enseña el calendario, si tiene puesta la chincheta y dónde aparece.
//!
//! La tabla `widget` tiene una sola fila, que crea la migración 009 con el número 1.

use nucleo::Lado;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::{Base, ErrorDatos, Resultado};

/// Una de las piezas que puede enseñar la vista de los objetivos.
///
/// A la interfaz le llega, y de ella viene, como un número: el del objetivo, o vacío si es el
/// calendario. De la conversión se encargan los dos `From` de abajo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "Option<i64>", into = "Option<i64>")]
pub enum Elemento {
    Calendario,
    Objetivo(i64),
}

impl From<Option<i64>> for Elemento {
    fn from(numero: Option<i64>) -> Self {
        numero.map_or(Self::Calendario, Self::Objetivo)
    }
}

impl From<Elemento> for Option<i64> {
    fn from(elemento: Elemento) -> Self {
        match elemento {
            Elemento::Calendario => None,
            Elemento::Objetivo(id) => Some(id),
        }
    }
}

/// Un elemento de los que puede enseñar el widget.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Elegible {
    pub id: Elemento,
    /// Vacío en el calendario: su nombre lo pone la interfaz.
    pub nombre: Option<String>,
    /// Si el widget lo enseña.
    pub elegido: bool,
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
    /// El calendario y los objetivos en marcha: primero lo que enseña el widget, en su orden, y
    /// después lo demás, con el calendario al final.
    pub fn elementos_para_elegir(&self) -> Resultado<Vec<Elegible>> {
        let mut consulta = self.conexion.prepare(
            "SELECT id, nombre, orden IS NOT NULL FROM (
               SELECT o.id, o.nombre, w.orden
               FROM objetivo o
               LEFT JOIN widget_objetivo w ON w.objetivo_id = o.id
               LEFT JOIN proyecto p ON p.id = o.proyecto_id
               WHERE o.archivado = 0 AND o.borrado_en IS NULL AND p.borrado_en IS NULL
               UNION ALL
               SELECT NULL, NULL, orden_calendario FROM widget
             )
             ORDER BY orden IS NULL, orden, id IS NULL, id",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Elegible {
                id: Elemento::from(fila.get::<_, Option<i64>>(0)?),
                nombre: fila.get(1)?,
                elegido: fila.get(2)?,
            })
        })?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Elige qué enseña el widget y en qué orden.
    ///
    /// Los objetivos que están archivados o en la papelera no se pueden elegir, así que siguen como
    /// estaban: si se recuperan, vuelven a salir.
    pub fn elegir_elementos_del_widget(&mut self, elementos: &[Elemento]) -> Resultado<()> {
        let para_elegir = self.elementos_para_elegir()?;
        let transaccion = self.conexion.transaction()?;
        // Primero se quita todo lo que se puede elegir
        for uno in para_elegir {
            match uno.id {
                Elemento::Calendario => {
                    transaccion.execute("UPDATE widget SET orden_calendario = NULL", [])?
                }
                Elemento::Objetivo(id) => transaccion
                    .execute("DELETE FROM widget_objetivo WHERE objetivo_id = ?1", [id])?,
            };
        }
        // Y después se pone lo elegido, numerado desde el 1
        for (orden, elemento) in (1_i64..).zip(elementos) {
            match elemento {
                Elemento::Calendario => {
                    transaccion.execute("UPDATE widget SET orden_calendario = ?1", [orden])?
                }
                Elemento::Objetivo(id) => transaccion.execute(
                    "INSERT INTO widget_objetivo (widget_id, objetivo_id, orden) VALUES (1, ?1, ?2)
                     ON CONFLICT (widget_id, objetivo_id) DO UPDATE SET orden = excluded.orden",
                    [*id, orden],
                )?,
            };
        }
        transaccion.commit()?;
        Ok(())
    }

    /// Si el widget tiene puesta la chincheta.
    pub fn widget_fijado(&self) -> Resultado<bool> {
        Ok(self
            .conexion
            .query_row("SELECT fijado FROM widget", [], |fila| fila.get(0))?)
    }

    /// Pone o quita la chincheta.
    pub fn fijar_widget(&self, fijado: bool) -> Resultado<()> {
        exigir_uno(
            self.conexion
                .execute("UPDATE widget SET fijado = ?1", [fijado])?,
        )
    }

    /// Dónde aparece el widget.
    pub fn lugar_widget(&self) -> Resultado<LugarWidget> {
        let lugar = self.conexion.query_row(
            "SELECT cuadro, monitor, ultimo_monitor, ultimo_x, ultimo_y FROM widget",
            [],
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
    pub fn elegir_lugar_widget(&self, cuadro: Cuadro, monitor: Option<&str>) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE widget SET cuadro = ?1, monitor = ?2",
            params![cuadro.texto(), monitor],
        )?)
    }

    /// Recuerda dónde se ha dejado.
    pub fn recordar_sitio_widget(&self, sitio: &UltimoSitio) -> Resultado<()> {
        exigir_uno(self.conexion.execute(
            "UPDATE widget SET ultimo_monitor = ?1, ultimo_x = ?2, ultimo_y = ?3",
            params![sitio.monitor, sitio.x, sitio.y],
        )?)
    }
}

/// Lo que enseña el widget, en su orden. Salen también los objetivos archivados y los borrados.
pub(crate) fn elementos_elegidos(conexion: &Connection) -> Resultado<Vec<Elemento>> {
    let mut consulta = conexion.prepare(
        "SELECT objetivo_id AS id, orden FROM widget_objetivo
         UNION ALL
         SELECT NULL, orden_calendario FROM widget WHERE orden_calendario IS NOT NULL
         ORDER BY orden, id",
    )?;
    let filas = consulta.query_map([], |fila| {
        Ok(Elemento::from(fila.get::<_, Option<i64>>(0)?))
    })?;
    Ok(filas.collect::<Result<_, _>>()?)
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
    use Elemento::{Calendario, Objetivo};

    #[test]
    fn de_fabrica_aparece_arriba_a_la_izquierda_del_principal() {
        let lugar = en_memoria().lugar_widget().unwrap();
        assert_eq!(lugar.cuadro, Cuadro::ArribaIzquierda);
        assert_eq!((lugar.monitor, lugar.ultimo), (None, None));
    }

    #[test]
    fn recuerda_lo_elegido_y_lo_ultimo_por_separado() {
        let base = en_memoria();
        let sitio = UltimoSitio {
            monitor: "B".into(),
            x: -5,
            y: 300,
        };
        base.recordar_sitio_widget(&sitio).unwrap();
        // Todos los nombres los admite la tabla y vuelven iguales
        for (cuadro, _) in CUADROS {
            base.elegir_lugar_widget(cuadro, Some("A")).unwrap();
            let lugar = base.lugar_widget().unwrap();
            assert_eq!(lugar.cuadro, cuadro);
            assert_eq!(lugar.monitor.as_deref(), Some("A"));
            assert_eq!(lugar.ultimo.as_ref(), Some(&sitio));
        }
    }

    #[test]
    fn la_chincheta_se_recuerda() {
        let base = en_memoria();
        assert!(!base.widget_fijado().unwrap());
        base.fijar_widget(true).unwrap();
        assert!(base.widget_fijado().unwrap());
    }

    #[test]
    fn ensena_los_objetivos_elegidos_en_su_orden() {
        let mut base = en_memoria();
        let diario = ficha(Periodo::Diario, 500.0);
        let [uno, dos, tres] = [0; 3].map(|_| base.guardar_objetivo(None, &diario, 0).unwrap());
        let salen = |base: &Base| -> Vec<i64> {
            let vista = base.vista_del_widget(0).unwrap();
            vista.objetivos.iter().map(|vista| vista.id).collect()
        };
        // Aquí solo se miran los objetivos: el calendario tiene su prueba.
        let para_elegir = |base: &Base| -> Vec<(i64, bool)> {
            let todos = base.elementos_para_elegir().unwrap();
            todos
                .iter()
                .filter_map(|una| Option::from(una.id).map(|id: i64| (id, una.elegido)))
                .collect()
        };
        let elegir = |base: &mut Base, objetivos: &[i64]| {
            let elementos: Vec<_> = objetivos.iter().map(|id| Objetivo(*id)).collect();
            base.elegir_elementos_del_widget(&elementos).unwrap();
        };
        // Uno nuevo no aparece solo.
        assert!(salen(&base).is_empty());

        elegir(&mut base, &[tres, uno]);
        assert_eq!(salen(&base), [tres, uno]);
        assert_eq!(
            para_elegir(&base),
            [(tres, true), (uno, true), (dos, false)]
        );
        elegir(&mut base, &[uno, dos, tres]);
        assert_eq!(salen(&base), [uno, dos, tres]);

        // Archivado no sale ni se puede elegir. Aunque entre medias se cambien los demás,
        // vuelve al sacarlo del archivo.
        base.archivar_objetivo(dos, true).unwrap();
        assert_eq!(para_elegir(&base), [(uno, true), (tres, true)]);
        elegir(&mut base, &[tres]);
        assert_eq!(salen(&base), [tres]);
        base.archivar_objetivo(dos, false).unwrap();
        assert_eq!(salen(&base), [tres, dos]);
    }

    #[test]
    fn el_calendario_se_pone_se_ordena_y_se_quita_como_un_objetivo() {
        let mut base = en_memoria();
        let diario = ficha(Periodo::Diario, 500.0);
        let [uno, dos] = [0; 2].map(|_| base.guardar_objetivo(None, &diario, 0).unwrap());
        let puesto = |base: &Base| base.vista_del_widget(0).unwrap().calendario;
        let para_elegir = |base: &Base| -> Vec<(Elemento, bool)> {
            let todos = base.elementos_para_elegir().unwrap();
            todos.iter().map(|una| (una.id, una.elegido)).collect()
        };
        // De fábrica no sale, pero se puede elegir.
        assert_eq!(puesto(&base), None);
        assert_eq!(
            para_elegir(&base),
            [
                (Objetivo(uno), false),
                (Objetivo(dos), false),
                (Calendario, false)
            ]
        );

        base.elegir_elementos_del_widget(&[Objetivo(dos), Calendario, Objetivo(uno)])
            .unwrap();
        assert_eq!(puesto(&base), Some(1));
        assert_eq!(
            para_elegir(&base),
            [
                (Objetivo(dos), true),
                (Calendario, true),
                (Objetivo(uno), true)
            ]
        );
        // Su puesto se cuenta entre las barras que se ven: la de uno archivado no está.
        base.archivar_objetivo(dos, true).unwrap();
        assert_eq!(puesto(&base), Some(0));
        base.archivar_objetivo(dos, false).unwrap();
        assert_eq!(puesto(&base), Some(1));

        // Puede estar solo.
        base.elegir_elementos_del_widget(&[Calendario]).unwrap();
        let vista = base.vista_del_widget(0).unwrap();
        assert_eq!((vista.objetivos.len(), vista.calendario), (0, Some(0)));
        base.elegir_elementos_del_widget(&[Objetivo(uno)]).unwrap();
        assert_eq!(puesto(&base), None);
    }

    #[test]
    fn la_interfaz_ve_el_calendario_como_un_numero_vacio() {
        for (elemento, numero) in [(Objetivo(4), Some(4)), (Calendario, None)] {
            assert_eq!(Option::<i64>::from(elemento), numero);
            assert_eq!(Elemento::from(numero), elemento);
        }
    }
}
