//! Las sesiones ya hechas, para consultarlas.

use nucleo::{bloques, partes, Bloque, OrigenPausa, PausaPasada, Tramo};
use rusqlite::{Connection, Row};
use serde::Serialize;

use crate::campos::{leer_valores, Valor};
use crate::etiquetas::ETIQUETAS_DE_SESION;
use crate::plantillas::MetaPrincipal;
use crate::sesiones::total_al_acabar;
use crate::{Base, Resultado};

/// Una sesión con sus totales. Las horas van en segundos desde 1970.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FichaSesion {
    pub id: i64,
    pub proyecto_id: i64,
    pub proyecto: String,
    pub color: String,
    pub plantilla: Option<String>,
    pub inicio: i64,
    /// En una sesión abierta, la última señal de vida.
    pub fin: i64,
    pub trabajado_s: i64,
    pub pausa_s: i64,
    pub salidas: i64,
    pub escritas: i64,
    pub borradas: i64,
    pub modificadas: i64,
    pub pegadas: i64,
    pub ajuste: i64,
    pub avance: i64,
    pub meta_minutos: Option<i64>,
    pub meta_palabras: Option<i64>,
    /// La que da la sesión por cumplida. Si está sin rellenar, manda la otra.
    pub meta_principal: MetaPrincipal,
    pub meta_tiempo_en: Option<i64>,
    pub meta_palabras_en: Option<i64>,
    pub nota: Option<String>,
    pub etiquetas: Vec<i64>,
    /// Los campos propios que se rellenaron.
    pub campos: Vec<Valor>,
}

/// Una pausa.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PausaHecha {
    pub inicio: i64,
    pub fin: Option<i64>,
    pub origen: String,
    pub motivo: Option<String>,
}

/// Cómo se enseña un programa: «Google Chrome · youtube.com» si consta la web.
const PROGRAMA_Y_WEB: &str = "programa || coalesce(' · ' || web, '')";

/// Una salida a otro programa.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Salida {
    pub inicio: i64,
    pub fin: Option<i64>,
    /// Vacío si no se conoce o se ha pedido no guardarlo.
    pub programa: Option<String>,
}

/// Lo que ha durado un programa, por separado con el tiempo corriendo y en pausa.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TiempoPorPrograma {
    /// Nombre, o una marca que empieza por «@» si no es un programa. Las marcas están en
    /// `crates/nucleo/src/reparto.rs`.
    pub nombre: String,
    pub trabajando: bool,
    pub segundos: i64,
}

/// Un trozo de la línea de tiempo de una sesión.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BloqueDeSesion {
    pub inicio: i64,
    pub fin: i64,
    /// Si el tiempo corría.
    pub trabajando: bool,
    /// Nombre o marca, como en `TiempoPorPrograma`.
    pub nombre: String,
}

/// Las palabras hechas en una aplicación.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PalabrasPorAplicacion {
    /// Vacío si contaba cualquier programa o la aplicación ya no está en la lista.
    pub aplicacion: Option<String>,
    pub avance: i64,
}

/// Lo que se ve al abrir una sesión.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DetalleSesion {
    pub pausas: Vec<PausaHecha>,
    /// Los programas de fuera, en orden.
    pub salidas: Vec<Salida>,
    /// La sesión de principio a fin, en orden y sin huecos.
    pub bloques: Vec<BloqueDeSesion>,
    /// En qué se ha ido el tiempo: los bloques, sumados por programa.
    pub reparto: Vec<TiempoPorPrograma>,
    pub aplicaciones: Vec<PalabrasPorAplicacion>,
    /// Lo que llevaba el proyecto al acabar la sesión.
    pub total: i64,
}

/// Las columnas de una ficha. Cada consulta añade qué sesiones quiere.
const FICHA: &str = "SELECT v.*, p.nombre AS proyecto, p.color, pl.nombre AS plantilla, s.nota,
    s.meta_principal,
    unixepoch(v.inicio) AS inicio_s, unixepoch(coalesce(v.fin, s.ultima_senal)) AS fin_s,
    unixepoch(v.meta_tiempo_en) AS tiempo_en_s,
    unixepoch(v.meta_palabras_en) AS palabras_en_s
  FROM v_sesion v JOIN sesion s ON s.id = v.id JOIN proyecto p ON p.id = v.proyecto_id
  LEFT JOIN plantilla pl ON pl.id = s.plantilla_id AND pl.borrado_en IS NULL";

impl Base {
    /// Las últimas sesiones finalizadas, la más reciente primero.
    pub fn historial(&self, cuantas: i64) -> Resultado<Vec<FichaSesion>> {
        let mut consulta = self.conexion.prepare(&format!(
            "{FICHA} WHERE v.estado = 'finalizada' ORDER BY v.inicio DESC, v.id DESC LIMIT ?1"
        ))?;
        let filas = consulta.query_map([cuantas], leer_ficha)?;
        let mut fichas: Vec<FichaSesion> = filas.collect::<Result<_, _>>()?;
        for ficha in &mut fichas {
            ficha.etiquetas = ETIQUETAS_DE_SESION.leer(&self.conexion, ficha.id)?;
            ficha.campos = leer_valores(&self.conexion, ficha.id)?;
        }
        Ok(fichas)
    }

    /// Los totales de una sesión, aunque no haya terminado.
    pub fn ficha_sesion(&self, sesion: i64) -> Resultado<FichaSesion> {
        // Al elegir muchos días se piden cientos seguidas: la consulta se prepara una sola vez.
        let mut ficha = self
            .conexion
            .prepare_cached(&format!("{FICHA} WHERE v.id = ?1"))?
            .query_row([sesion], leer_ficha)?;
        ficha.etiquetas = ETIQUETAS_DE_SESION.leer(&self.conexion, sesion)?;
        ficha.campos = leer_valores(&self.conexion, sesion)?;
        Ok(ficha)
    }

    /// Las pausas, las salidas y el reparto de palabras de una sesión.
    pub fn detalle_sesion(&self, sesion: i64) -> Resultado<DetalleSesion> {
        let bloques = self.bloques_de_sesion(sesion)?;
        Ok(DetalleSesion {
            pausas: leer_lista(
                &self.conexion,
                "SELECT unixepoch(inicio), unixepoch(fin), origen, motivo FROM pausa
                 WHERE sesion_id = ?1 ORDER BY inicio, id",
                sesion,
                |fila| {
                    Ok(PausaHecha {
                        inicio: fila.get(0)?,
                        fin: fila.get(1)?,
                        origen: fila.get(2)?,
                        motivo: fila.get(3)?,
                    })
                },
            )?,
            salidas: leer_lista(
                &self.conexion,
                &format!(
                    "SELECT unixepoch(inicio), unixepoch(fin), {PROGRAMA_Y_WEB} FROM tramo_foco
                 WHERE sesion_id = ?1 AND papel = 'fuera' ORDER BY inicio, id"
                ),
                sesion,
                |fila| {
                    Ok(Salida {
                        inicio: fila.get(0)?,
                        fin: fila.get(1)?,
                        programa: fila.get(2)?,
                    })
                },
            )?,
            aplicaciones: leer_lista(
                &self.conexion,
                "SELECT a.nombre, sum(r.escritas + r.pegadas - r.borradas) AS avance
                 FROM registro_palabras r LEFT JOIN aplicacion a ON a.id = r.aplicacion_id
                 WHERE r.sesion_id = ?1 AND r.origen = 'teclado'
                 GROUP BY r.aplicacion_id ORDER BY avance DESC",
                sesion,
                |fila| {
                    Ok(PalabrasPorAplicacion {
                        aplicacion: fila.get(0)?,
                        avance: fila.get(1)?,
                    })
                },
            )?,
            reparto: partes(&bloques)
                .into_iter()
                .map(|parte| TiempoPorPrograma {
                    nombre: parte.nombre,
                    trabajando: parte.trabajando,
                    segundos: parte.segundos,
                })
                .collect(),
            bloques: bloques
                .into_iter()
                .map(|bloque| BloqueDeSesion {
                    inicio: bloque.inicio,
                    fin: bloque.fin,
                    trabajando: bloque.trabajando,
                    nombre: bloque.nombre,
                })
                .collect(),
            total: total_al_acabar(&self.conexion, sesion)?,
        })
    }

    /// La sesión dividida en bloques, en orden. La suma es lo que ha durado.
    fn bloques_de_sesion(&self, sesion: i64) -> Resultado<Vec<Bloque>> {
        let (inicio, fin) = self.conexion.query_row(
            "SELECT unixepoch(inicio), unixepoch(coalesce(fin, ultima_senal))
             FROM sesion WHERE id = ?1",
            [sesion],
            |fila| Ok((fila.get(0)?, fila.get(1)?)),
        )?;
        // Lo que sigue abierto llega hasta el final de la sesión.
        let pausas = leer_lista(
            &self.conexion,
            "SELECT unixepoch(inicio), unixepoch(fin), origen FROM pausa
             WHERE sesion_id = ?1 ORDER BY inicio, id",
            sesion,
            |fila| {
                let origen: String = fila.get(2)?;
                Ok(PausaPasada {
                    inicio: fila.get(0)?,
                    fin: fila.get::<_, Option<i64>>(1)?.unwrap_or(fin),
                    origen: match origen.as_str() {
                        "salida" => OrigenPausa::Salida,
                        "suspension" => OrigenPausa::Suspension,
                        "cierre" => OrigenPausa::Cierre,
                        _ => OrigenPausa::Manual,
                    },
                })
            },
        )?;
        let tramos = leer_lista(
            &self.conexion,
            &format!(
                "SELECT unixepoch(inicio), unixepoch(fin), {PROGRAMA_Y_WEB} FROM tramo_foco
             WHERE sesion_id = ?1 ORDER BY inicio, id"
            ),
            sesion,
            |fila| {
                Ok(Tramo {
                    inicio: fila.get(0)?,
                    fin: fila.get::<_, Option<i64>>(1)?.unwrap_or(fin),
                    programa: fila.get(2)?,
                })
            },
        )?;
        Ok(bloques(inicio, fin, &pausas, &tramos))
    }
}

/// Lee todas las filas de una consulta sobre una sesión.
fn leer_lista<T>(
    conexion: &Connection,
    consulta: &str,
    sesion: i64,
    leer: impl FnMut(&Row) -> rusqlite::Result<T>,
) -> Resultado<Vec<T>> {
    let mut consulta = conexion.prepare(consulta)?;
    let filas = consulta.query_map([sesion], leer)?;
    Ok(filas.collect::<Result<_, _>>()?)
}

fn leer_ficha(fila: &Row) -> rusqlite::Result<FichaSesion> {
    Ok(FichaSesion {
        id: fila.get("id")?,
        proyecto_id: fila.get("proyecto_id")?,
        proyecto: fila.get("proyecto")?,
        color: fila.get("color")?,
        plantilla: fila.get("plantilla")?,
        inicio: fila.get("inicio_s")?,
        fin: fila.get("fin_s")?,
        trabajado_s: fila.get("trabajado_s")?,
        pausa_s: fila.get("pausa_s")?,
        salidas: fila.get("salidas")?,
        escritas: fila.get("escritas")?,
        borradas: fila.get("borradas")?,
        modificadas: fila.get("modificadas")?,
        pegadas: fila.get("pegadas")?,
        ajuste: fila.get("ajuste")?,
        avance: fila.get("avance")?,
        meta_minutos: fila.get("meta_minutos")?,
        meta_palabras: fila.get("meta_palabras")?,
        meta_principal: MetaPrincipal::de_fila(fila)?,
        meta_tiempo_en: fila.get("tiempo_en_s")?,
        meta_palabras_en: fila.get("palabras_en_s")?,
        nota: fila.get("nota")?,
        etiquetas: Vec::new(),
        campos: Vec::new(),
    })
}

#[cfg(test)]
mod pruebas {
    use crate::base::pruebas::en_memoria;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha;
    use crate::sesiones::Cierre;

    #[test]
    fn las_ultimas_primero_y_solo_las_finalizadas() {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let etiqueta = base.crear_etiqueta("borrador", None).unwrap();
        let opciones = Opciones::por_defecto(vec![]);
        for inicio in [1_000, 2_000, 3_000] {
            let sesion = base
                .iniciar_sesion(proyecto, None, &opciones, inicio)
                .unwrap();
            let cierre = Cierre {
                etiquetas: vec![etiqueta],
                ..Cierre::default()
            };
            base.finalizar_sesion(sesion, inicio + 60, &cierre, inicio + 60)
                .unwrap();
        }
        let abierta = base
            .iniciar_sesion(proyecto, None, &opciones, 4_000)
            .unwrap();

        let historial = base.historial(2).unwrap();
        let inicios: Vec<i64> = historial.iter().map(|sesion| sesion.inicio).collect();
        assert_eq!(inicios, [3_000, 2_000]);
        assert_eq!(historial[0].etiquetas, [etiqueta]);
        assert_eq!(historial[0].trabajado_s, 60);
        assert_eq!(base.ficha_sesion(abierta).unwrap().fin, 4_000);
    }
}
