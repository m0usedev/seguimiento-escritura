//! La pizarra del widget: sus pestañas y los paneles que hay en cada una.
//!
//! Se lee y se guarda entera. Mover un panel puede cambiar a la vez su grupo, su columna y hasta
//! las pestañas que quedan, así que es más sencillo volver a escribirla que buscar qué ha cambiado.

use rusqlite::{params, Connection, Row, Transaction};
use serde::{Deserialize, Serialize};

use crate::graficas::Periodo;
use crate::{Base, ErrorDatos, Resultado};

/// Lo ancho que puede ser el widget, en píxeles.
const ANCHOS: [i64; 4] = [280, 440, 600, 840];

/// Lo que enseña un panel. A la interfaz le llega con el campo `tipo` y los datos que lleve:
/// `{ "tipo": "objetivo", "objetivo": 3 }`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "tipo", rename_all = "snake_case")]
pub enum Contenido {
    /// Solo puede haber uno, entre todos los widgets.
    Sesion,
    Objetivo {
        objetivo: i64,
    },
    /// El calendario de los objetivos.
    Calendario,
    CifrasHoy,
    /// Una gráfica del panel de la aplicación, con sus propias fechas.
    Grafica {
        grafica: i64,
        periodo: Periodo,
    },
    /// Un calendario del panel de la aplicación.
    CalendarioPanel {
        calendario: i64,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Panel {
    #[serde(flatten)]
    pub contenido: Contenido,
    /// Si ahora no se puede enseñar: su objetivo está archivado o lo suyo está borrado. Sigue en
    /// su sitio, para que vuelva a salir si se recupera.
    #[serde(default)]
    pub oculto: bool,
}

/// Uno o varios paneles que se mueven juntos.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Grupo {
    /// Vacío: lo pone la interfaz, según lo que lleve.
    pub nombre: Option<String>,
    /// Si van uno al lado de otro, en vez de uno debajo de otro.
    pub en_fila: bool,
    pub paneles: Vec<Panel>,
}

/// Una pestaña. Las columnas van de izquierda a derecha, y sus grupos, de arriba abajo.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pagina {
    pub nombre: String,
    pub columnas: Vec<Vec<Grupo>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pizarra {
    pub ancho: i64,
    pub paginas: Vec<Pagina>,
}

/// Algo que se puede poner en la pizarra.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Opcion {
    #[serde(flatten)]
    pub contenido: Contenido,
    /// Vacío en lo que no tiene nombre propio, como la sesión: lo pone la interfaz.
    pub nombre: Option<String>,
}

impl Contenido {
    /// Cómo se guarda su tipo.
    fn tipo(self) -> &'static str {
        match self {
            Self::Sesion => "sesion",
            Self::Objetivo { .. } => "objetivo",
            Self::Calendario => "calendario",
            Self::CifrasHoy => "cifras_hoy",
            Self::Grafica { .. } => "grafica",
            Self::CalendarioPanel { .. } => "calendario_panel",
        }
    }

    /// Lo lee de las columnas `tipo`, `objetivo_id`, `grafica_id`, `calendario_id` y `periodo`.
    fn leer(fila: &Row) -> rusqlite::Result<Self> {
        let tipo: String = fila.get("tipo")?;
        Ok(match tipo.as_str() {
            "objetivo" => Self::Objetivo {
                objetivo: fila.get("objetivo_id")?,
            },
            "calendario" => Self::Calendario,
            "cifras_hoy" => Self::CifrasHoy,
            "grafica" => Self::Grafica {
                grafica: fila.get("grafica_id")?,
                periodo: Periodo::leer(&fila.get::<_, String>("periodo")?),
            },
            "calendario_panel" => Self::CalendarioPanel {
                calendario: fila.get("calendario_id")?,
            },
            _ => Self::Sesion,
        })
    }
}

impl Pizarra {
    /// Todos los paneles, de todas las pestañas.
    fn paneles(&self) -> impl Iterator<Item = &Panel> {
        let grupos = self
            .paginas
            .iter()
            .flat_map(|una| una.columnas.iter().flatten());
        grupos.flat_map(|grupo| &grupo.paneles)
    }

    /// Si tiene el panel de la sesión.
    pub fn tiene_sesion(&self) -> bool {
        self.paneles()
            .any(|panel| panel.contenido == Contenido::Sesion)
    }

    /// Falla si no se puede guardar.
    fn comprobar(&self) -> Resultado<()> {
        if !ANCHOS.contains(&self.ancho) {
            return Err(ErrorDatos::NoValido("Ese ancho no existe."));
        }
        if self.paginas.is_empty() {
            return Err(ErrorDatos::NoValido("El widget necesita una pestaña."));
        }
        if self.paginas.iter().any(|una| una.nombre.trim().is_empty()) {
            return Err(ErrorDatos::NoValido("La pestaña necesita un nombre."));
        }
        let sesiones = self
            .paneles()
            .filter(|panel| panel.contenido == Contenido::Sesion);
        if sesiones.count() > 1 {
            return Err(ErrorDatos::NoValido("La sesión solo puede estar una vez."));
        }
        let entre_dos_fechas = self.paneles().any(|panel| {
            matches!(
                panel.contenido,
                Contenido::Grafica {
                    periodo: Periodo::Entre,
                    ..
                }
            )
        });
        if entre_dos_fechas {
            return Err(ErrorDatos::NoValido("Elige otras fechas para el widget."));
        }
        Ok(())
    }
}

impl Base {
    /// La pizarra de un widget, con todo lo que tiene puesto.
    pub fn pizarra(&self, widget: i64) -> Resultado<Pizarra> {
        let ancho = self.conexion.query_row(
            "SELECT ancho FROM widget WHERE id = ?1",
            [widget],
            |fila| fila.get(0),
        )?;
        let mut consulta = self
            .conexion
            .prepare("SELECT id, nombre FROM widget_pagina WHERE widget_id = ?1 ORDER BY orden")?;
        let guardadas = consulta
            .query_map([widget], |fila| Ok((fila.get(0)?, fila.get(1)?)))?
            .collect::<Result<Vec<(i64, String)>, _>>()?;
        let mut paginas = Vec::new();
        for (id, nombre) in guardadas {
            paginas.push(Pagina {
                nombre,
                columnas: self.columnas_de_pagina(id)?,
            });
        }
        Ok(Pizarra { ancho, paginas })
    }

    /// Las columnas de una pestaña, con sus grupos.
    fn columnas_de_pagina(&self, pagina: i64) -> Resultado<Vec<Vec<Grupo>>> {
        // Una fila por panel: los del mismo grupo salen seguidos, y los grupos de la misma
        // columna, también. Una tabla o una dispersión no se leen en tan poco sitio.
        let mut consulta = self.conexion.prepare(
            "SELECT g.id AS grupo, g.columna, g.nombre, g.en_fila,
               w.tipo, w.objetivo_id, w.grafica_id, w.calendario_id, w.periodo,
               coalesce(o.archivado OR o.borrado_en IS NOT NULL OR p.borrado_en IS NOT NULL, 0)
                 OR coalesce(f.borrado_en IS NOT NULL OR f.tipo IN ('tabla', 'dispersion'), 0)
                 OR c.borrado_en IS NOT NULL AS oculto
             FROM widget_grupo g
             JOIN widget_panel w ON w.grupo_id = g.id
             LEFT JOIN objetivo o ON o.id = w.objetivo_id
             LEFT JOIN proyecto p ON p.id = o.proyecto_id
             LEFT JOIN grafica f ON f.id = w.grafica_id
             LEFT JOIN calendario c ON c.id = w.calendario_id
             WHERE g.pagina_id = ?1
             ORDER BY g.columna, g.orden, g.id, w.orden, w.id",
        )?;
        let mut filas = consulta.query([pagina])?;
        let mut columnas: Vec<Vec<Grupo>> = Vec::new();
        // El número de la columna y del grupo que se están llenando
        let mut columna_abierta = None;
        let mut grupo_abierto = None;
        while let Some(fila) = filas.next()? {
            let columna: i64 = fila.get("columna")?;
            let grupo: i64 = fila.get("grupo")?;
            if columna_abierta != Some(columna) {
                columna_abierta = Some(columna);
                columnas.push(Vec::new());
            }
            let Some(suyos) = columnas.last_mut() else {
                continue;
            };
            if grupo_abierto != Some(grupo) {
                grupo_abierto = Some(grupo);
                suyos.push(Grupo {
                    nombre: fila.get("nombre")?,
                    en_fila: fila.get("en_fila")?,
                    paneles: Vec::new(),
                });
            }
            if let Some(ultimo) = suyos.last_mut() {
                ultimo.paneles.push(Panel {
                    contenido: Contenido::leer(fila)?,
                    oculto: fila.get("oculto")?,
                });
            }
        }
        Ok(columnas)
    }

    /// Cambia la pizarra de un widget por otra.
    ///
    /// Los paneles ocultos tienen que venir también: lo que no esté aquí, se quita.
    pub fn guardar_pizarra(&mut self, widget: i64, pizarra: &Pizarra) -> Resultado<()> {
        pizarra.comprobar()?;
        let transaccion = self.conexion.transaction()?;
        let cambiados = transaccion.execute(
            "UPDATE widget SET ancho = ?2 WHERE id = ?1",
            params![widget, pizarra.ancho],
        )?;
        if cambiados == 0 {
            return Err(ErrorDatos::NoValido("No se encuentra el widget."));
        }
        // Con cada pestaña se van sus grupos y sus paneles
        transaccion.execute("DELETE FROM widget_pagina WHERE widget_id = ?1", [widget])?;
        for (orden, pagina) in (1_i64..).zip(&pizarra.paginas) {
            transaccion.execute(
                "INSERT INTO widget_pagina (widget_id, nombre, orden) VALUES (?1, ?2, ?3)",
                params![widget, pagina.nombre.trim(), orden],
            )?;
            let id = transaccion.last_insert_rowid();
            for (columna, grupos) in (1_i64..).zip(&pagina.columnas) {
                for (orden, grupo) in (1_i64..).zip(grupos) {
                    guardar_grupo(&transaccion, id, (columna, orden), grupo)?;
                }
            }
        }
        transaccion.commit()?;
        Ok(())
    }

    /// Lo que se puede poner en la pizarra: primero la sesión, luego los objetivos y su
    /// calendario, y al final las estadísticas, en el orden que tienen en el panel.
    pub fn opciones_de_la_pizarra(&self) -> Resultado<Vec<Opcion>> {
        let mut consulta = self.conexion.prepare(
            "SELECT tipo, objetivo_id, grafica_id, calendario_id, periodo, nombre FROM (
               SELECT 1 AS parte, 0 AS orden, 'sesion' AS tipo, NULL AS objetivo_id,
                 NULL AS grafica_id, NULL AS calendario_id, NULL AS periodo, NULL AS nombre
               UNION ALL
               SELECT 2, o.id, 'objetivo', o.id, NULL, NULL, NULL, o.nombre
               FROM objetivo o LEFT JOIN proyecto p ON p.id = o.proyecto_id
               WHERE o.archivado = 0 AND o.borrado_en IS NULL AND p.borrado_en IS NULL
               UNION ALL
               SELECT 3, 0, 'calendario', NULL, NULL, NULL, NULL, NULL
               UNION ALL
               SELECT 4, 0, 'cifras_hoy', NULL, NULL, NULL, NULL, NULL
               UNION ALL
               SELECT 5, orden, 'grafica', NULL, id, NULL, 'ultimos30', nombre
               FROM grafica WHERE borrado_en IS NULL AND tipo NOT IN ('tabla', 'dispersion')
               UNION ALL
               SELECT 5, orden, 'calendario_panel', NULL, NULL, id, NULL, nombre
               FROM calendario WHERE borrado_en IS NULL
             )
             ORDER BY parte, orden",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Opcion {
                contenido: Contenido::leer(fila)?,
                nombre: fila.get("nombre")?,
            })
        })?;
        Ok(filas.collect::<Result<_, _>>()?)
    }
}

/// Los objetivos que tienen panel, una vez cada uno.
pub(crate) fn objetivos_en_la_pizarra(conexion: &Connection) -> Resultado<Vec<i64>> {
    let mut consulta = conexion
        .prepare("SELECT DISTINCT objetivo_id FROM widget_panel WHERE objetivo_id IS NOT NULL")?;
    let filas = consulta.query_map([], |fila| fila.get(0))?;
    Ok(filas.collect::<Result<_, _>>()?)
}

/// Guarda un grupo en su columna y en su puesto. Uno sin paneles no se guarda.
fn guardar_grupo(
    transaccion: &Transaction,
    pagina: i64,
    (columna, orden): (i64, i64),
    grupo: &Grupo,
) -> Resultado<()> {
    if grupo.paneles.is_empty() {
        return Ok(());
    }
    // Un nombre en blanco es como no tener ninguno
    let nombre = grupo.nombre.as_deref().map(str::trim);
    let nombre = nombre.filter(|nombre| !nombre.is_empty());
    transaccion.execute(
        "INSERT INTO widget_grupo (pagina_id, columna, orden, nombre, en_fila)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![pagina, columna, orden, nombre, grupo.en_fila],
    )?;
    let id = transaccion.last_insert_rowid();
    for (orden, panel) in (1_i64..).zip(&grupo.paneles) {
        // Cada tipo rellena solo lo suyo
        let (mut objetivo, mut grafica, mut fechas, mut calendario) = (None, None, None, None);
        match panel.contenido {
            Contenido::Objetivo { objetivo: suyo } => objetivo = Some(suyo),
            Contenido::Grafica {
                grafica: suya,
                periodo,
            } => {
                grafica = Some(suya);
                fechas = Some(periodo.texto());
            }
            Contenido::CalendarioPanel { calendario: suyo } => calendario = Some(suyo),
            Contenido::Sesion | Contenido::Calendario | Contenido::CifrasHoy => {}
        }
        transaccion.execute(
            "INSERT INTO widget_panel
               (grupo_id, orden, tipo, objetivo_id, grafica_id, calendario_id, periodo)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                id,
                orden,
                panel.contenido.tipo(),
                objetivo,
                grafica,
                calendario,
                fechas
            ],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::objetivos::pruebas::ficha;
    use crate::tarjetas::{Clase, Tarjeta};
    use Contenido::{Calendario, CalendarioPanel, CifrasHoy, Grafica, Objetivo, Sesion};

    /// Un grupo sin nombre y apilado, con todo a la vista.
    fn grupo(contenidos: &[Contenido]) -> Grupo {
        let panel = |contenido: &Contenido| Panel {
            contenido: *contenido,
            oculto: false,
        };
        Grupo {
            nombre: None,
            en_fila: false,
            paneles: contenidos.iter().map(panel).collect(),
        }
    }

    fn pagina(nombre: &str, columnas: Vec<Vec<Grupo>>) -> Pagina {
        Pagina {
            nombre: nombre.into(),
            columnas,
        }
    }

    fn nuevo_objetivo(base: &mut Base) -> i64 {
        let suya = ficha(nucleo::Periodo::Diario, 500.0);
        base.guardar_objetivo(None, &suya, 0).unwrap()
    }

    /// Los que no se pueden enseñar, en su orden.
    fn ocultos(base: &Base) -> Vec<bool> {
        let pizarra = base.pizarra(1).unwrap();
        pizarra.paneles().map(|panel| panel.oculto).collect()
    }

    #[test]
    fn de_fabrica_hay_dos_pestanas_y_la_sesion_esta_en_la_segunda() {
        let pizarra = en_memoria().pizarra(1).unwrap();
        assert_eq!(pizarra.ancho, 280);
        assert_eq!(
            pizarra.paginas,
            [
                pagina("Objetivos", vec![]),
                pagina("Sesión", vec![vec![grupo(&[Sesion])]])
            ]
        );
    }

    #[test]
    fn vuelve_como_se_guardo() {
        let mut base = en_memoria();
        let objetivo = nuevo_objetivo(&mut base);
        let calendario = base.calendarios().unwrap()[0].id;
        let barras = Grafica {
            grafica: 1,
            periodo: Periodo::Ultimos7,
        };
        let con_nombre = Grupo {
            nombre: Some("Mis cifras".into()),
            en_fila: true,
            // Lo que no es la sesión se puede repetir
            paneles: grupo(&[CifrasHoy, barras, barras]).paneles,
        };
        let pizarra = Pizarra {
            ancho: 600,
            paginas: vec![
                pagina(
                    "Todo",
                    vec![
                        vec![
                            grupo(&[Sesion]),
                            grupo(&[Objetivo { objetivo }, Calendario]),
                        ],
                        vec![con_nombre, grupo(&[CalendarioPanel { calendario }])],
                    ],
                ),
                pagina("En blanco", vec![]),
            ],
        };
        // Dos veces: la segunda escribe encima de la primera
        for _ in 0..2 {
            base.guardar_pizarra(1, &pizarra).unwrap();
            assert_eq!(base.pizarra(1).unwrap(), pizarra);
        }
    }

    #[test]
    fn los_objetivos_puestos_salen_una_vez_y_sin_los_archivados() {
        let mut base = en_memoria();
        let [uno, dos, tres] = [0; 3].map(|_| nuevo_objetivo(&mut base));
        let salen = |base: &Base| -> Vec<i64> {
            let todos = base.objetivos_del_widget(0).unwrap();
            todos.iter().map(|objetivo| objetivo.id).collect()
        };
        // Uno nuevo no aparece solo
        assert!(salen(&base).is_empty());
        let con = |objetivo| vec![vec![grupo(&[Objetivo { objetivo }])]];
        let pizarra = Pizarra {
            ancho: 280,
            paginas: vec![
                pagina("Una", con(tres)),
                pagina("Otra", con(uno)),
                pagina("Repetido", con(tres)),
            ],
        };
        assert!(!pizarra.tiene_sesion());
        base.guardar_pizarra(1, &pizarra).unwrap();
        assert_eq!(salen(&base), [uno, tres]);
        base.archivar_objetivo(uno, true).unwrap();
        base.archivar_objetivo(dos, true).unwrap();
        assert_eq!(salen(&base), [tres]);
        base.archivar_objetivo(uno, false).unwrap();
        assert_eq!(salen(&base), [uno, tres]);
    }

    #[test]
    fn los_grupos_vacios_no_se_guardan_y_los_nombres_se_limpian() {
        let mut base = en_memoria();
        let en_blanco = Grupo {
            nombre: Some("  ".into()),
            ..grupo(&[CifrasHoy])
        };
        let pizarra = Pizarra {
            ancho: 280,
            paginas: vec![pagina(
                " Hoy ",
                vec![vec![grupo(&[])], vec![en_blanco, grupo(&[])]],
            )],
        };
        base.guardar_pizarra(1, &pizarra).unwrap();
        assert_eq!(
            base.pizarra(1).unwrap().paginas,
            [pagina("Hoy", vec![vec![grupo(&[CifrasHoy])]])]
        );
    }

    #[test]
    fn lo_que_no_vale_no_cambia_nada() {
        let mut base = en_memoria();
        let antes = base.pizarra(1).unwrap();
        let con = |ancho, paginas| Pizarra { ancho, paginas };
        let una = |contenidos: &[Contenido]| vec![pagina("Una", vec![vec![grupo(contenidos)]])];
        let entre = Grafica {
            grafica: 1,
            periodo: Periodo::Entre,
        };
        let casos = [
            con(300, una(&[Sesion])),
            con(280, vec![]),
            con(280, vec![pagina(" ", vec![])]),
            con(280, una(&[Sesion, Sesion])),
            con(280, una(&[entre])),
            // Un objetivo que no existe lo para la base de datos
            con(280, una(&[Objetivo { objetivo: 99 }])),
        ];
        for caso in casos {
            assert!(base.guardar_pizarra(1, &caso).is_err(), "{caso:?}");
            assert_eq!(base.pizarra(1).unwrap(), antes);
        }
        assert!(base.guardar_pizarra(2, &antes).is_err());
    }

    #[test]
    fn la_base_no_deja_poner_la_sesion_en_dos_widgets() {
        let mut base = en_memoria();
        let conexion = &base.conexion;
        conexion
            .execute("INSERT INTO widget (id, tipo) VALUES (2, 'sesion')", [])
            .unwrap();
        let otra = base.pizarra(1).unwrap();
        assert!(base.guardar_pizarra(2, &otra).is_err());
        // Si se quita del primero, ya cabe en el segundo
        let vacia = Pizarra {
            ancho: 280,
            paginas: vec![pagina("Una", vec![])],
        };
        base.guardar_pizarra(1, &vacia).unwrap();
        base.guardar_pizarra(2, &otra).unwrap();
        assert_eq!(base.pizarra(2).unwrap(), otra);
    }

    #[test]
    fn lo_archivado_y_lo_borrado_se_ocultan_sin_perder_su_sitio() {
        let mut base = en_memoria();
        let objetivo = nuevo_objetivo(&mut base);
        let calendario = base.calendarios().unwrap()[0].id;
        let grafica = Grafica {
            grafica: 1,
            periodo: Periodo::Todo,
        };
        let puestos = [
            Objetivo { objetivo },
            grafica,
            CalendarioPanel { calendario },
        ];
        let pizarra = Pizarra {
            ancho: 280,
            paginas: vec![pagina("Una", vec![vec![grupo(&puestos)]])],
        };
        base.guardar_pizarra(1, &pizarra).unwrap();
        assert_eq!(ocultos(&base), [false, false, false]);

        let tarjetas = [(Clase::Grafica, 1), (Clase::Calendario, calendario)]
            .map(|(clase, id)| Tarjeta { clase, id });
        base.archivar_objetivo(objetivo, true).unwrap();
        for tarjeta in tarjetas {
            base.borrar_tarjeta(tarjeta, 0).unwrap();
        }
        assert_eq!(ocultos(&base), [true, true, true]);
        // Tampoco se ofrecen
        let opciones = base.opciones_de_la_pizarra().unwrap();
        assert!(opciones.iter().all(|una| !puestos.contains(&una.contenido)));

        // Guardarla otra vez no los pierde, y al recuperarlos vuelven
        let leida = base.pizarra(1).unwrap();
        base.guardar_pizarra(1, &leida).unwrap();
        base.archivar_objetivo(objetivo, false).unwrap();
        for tarjeta in tarjetas {
            base.recuperar_tarjeta(tarjeta).unwrap();
        }
        assert_eq!(base.pizarra(1).unwrap(), pizarra);
    }

    #[test]
    fn una_grafica_que_pasa_a_ser_una_tabla_deja_de_salir() {
        let mut base = en_memoria();
        let barras = Grafica {
            grafica: 1,
            periodo: Periodo::Ultimos30,
        };
        let pizarra = Pizarra {
            ancho: 280,
            paginas: vec![pagina("Una", vec![vec![grupo(&[barras])]])],
        };
        base.guardar_pizarra(1, &pizarra).unwrap();
        let se_ofrece = |base: &Base| {
            let opciones = base.opciones_de_la_pizarra().unwrap();
            opciones.iter().any(|una| una.contenido == barras)
        };
        assert!(se_ofrece(&base));
        base.conexion
            .execute("UPDATE grafica SET tipo = 'tabla' WHERE id = 1", [])
            .unwrap();
        assert_eq!(ocultos(&base), [true]);
        assert!(!se_ofrece(&base));
    }
}
