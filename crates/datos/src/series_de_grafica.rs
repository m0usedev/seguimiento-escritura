//! Las cifras que pinta una gráfica del panel.
//!
//! Se hace en dos pasos. SQLite suma lo de cada sesión en cada día y dice de qué grupo es. Con
//! eso, aquí se juntan los días de cada grupo: se suman, se hace la media o se busca el mayor.

use std::collections::{BTreeMap, BTreeSet};

use nucleo::Dia;
use rusqlite::Connection;
use serde::Serialize;

use crate::graficas::{Agrupacion, Calculo, Fechas, FichaGrafica, MedidaGrafica, TipoGrafica};
use crate::objetivos::leer_dia;
use crate::panel::{comprobar_tramo, con_valores, elegidas, Filtros, PALABRAS_ELEGIDAS};
use crate::{Base, ErrorDatos, Resultado};

/// Una barra, un punto de la línea o una fila de la tabla.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Punto {
    /// El primer día del grupo, la hora, el día de la semana (0 es lunes) o el número de lo que
    /// sea. Vacío: lo que no tiene etiqueta, plantilla o aplicación.
    pub clave: Option<String>,
    /// Solo lo llevan los proyectos, las etiquetas, las plantillas y las aplicaciones.
    pub nombre: Option<String>,
    pub color: Option<String>,
    /// Vacío si no se puede saber, como el ritmo de una hora en la que no se ha trabajado. Los
    /// tiempos, en segundos; el ritmo, en palabras por hora; y las metas, en porcentaje.
    pub valor: Option<f64>,
}

/// Lo que pinta una gráfica.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Serie {
    pub puntos: Vec<Punto>,
    /// De todo lo que se ve, sin agrupar. Cada sesión cuenta una vez.
    pub total: Option<f64>,
    pub desde: Dia,
    pub hasta: Dia,
}

/// Lo de una sesión en un día, dentro de un grupo. Lo añadido a mano no tiene sesión.
struct Hecho {
    dia: Dia,
    sesion: Option<i64>,
    clave: Option<i64>,
    nombre: Option<String>,
    color: Option<String>,
    valor: f64,
    /// Entre qué se divide, si es una proporción. En el avance, las palabras escritas.
    otro: f64,
}

/// Lo que se va juntando de un grupo.
#[derive(Default)]
struct Grupo {
    nombre: Option<String>,
    color: Option<String>,
    por_dia: BTreeMap<Dia, (f64, f64)>,
    sesiones: BTreeSet<i64>,
}

impl Grupo {
    fn anadir(&mut self, hecho: &Hecho) {
        let (valor, otro) = self.por_dia.entry(hecho.dia).or_default();
        *valor += hecho.valor;
        *otro += hecho.otro;
        self.sesiones.extend(hecho.sesion);
    }

    /// El valor del grupo. `None` si no hay con qué calcularlo.
    fn valor(&self, medida: MedidaGrafica, calculo: Calculo) -> Option<f64> {
        let suma: f64 = self.por_dia.values().map(|(valor, _)| valor).sum();
        let otro: f64 = self.por_dia.values().map(|(_, otro)| otro).sum();
        match medida {
            MedidaGrafica::Ritmo => return (otro > 0.0).then_some(suma * 3_600.0 / otro),
            MedidaGrafica::Metas => return (otro > 0.0).then_some(suma * 100.0 / otro),
            _ => {}
        }
        match calculo {
            // Una sesión que cruza la medianoche está en dos días, pero es una.
            Calculo::Suma | Calculo::Acumulado if medida == MedidaGrafica::Sesiones => {
                Some(self.sesiones.len() as f64)
            }
            Calculo::Suma | Calculo::Acumulado => Some(suma),
            Calculo::Media => {
                // Como en los calendarios, el avance se reparte entre los días escritos.
                let con_algo = |(valor, otro): &&(f64, f64)| match medida {
                    MedidaGrafica::Avance => *otro > 0.0,
                    _ => *valor != 0.0,
                };
                let dias = self.por_dia.values().filter(con_algo).count();
                (dias > 0).then_some(suma / dias as f64)
            }
            Calculo::Maximo => {
                let valores = self.por_dia.values().map(|(valor, _)| *valor);
                Some(valores.reduce(f64::max).unwrap_or(0.0))
            }
        }
    }
}

impl Base {
    /// Lo que pinta una gráfica. Vale también para una que aún no se ha guardado.
    ///
    /// Si hay días elegidos en un calendario, mandan sobre las fechas.
    pub fn serie_de_grafica(
        &self,
        ficha: &FichaGrafica,
        del_panel: &Filtros,
        fechas: &Fechas,
        elegidos: &[Dia],
        ahora: i64,
    ) -> Resultado<Serie> {
        ficha.comprobar()?;
        let (desde, hasta) = match (elegidos.iter().min(), elegidos.iter().max()) {
            (Some(primero), Some(ultimo)) => (*primero, *ultimo),
            _ => self.tramo_de_fechas(fechas, ahora)?,
        };
        comprobar_tramo(desde, hasta)?;
        let se_ve = |dia: &Dia| elegidos.is_empty() || elegidos.contains(dia);
        let dias: Vec<Dia> = desde.hasta(hasta).filter(se_ve).collect();

        let ninguno = Filtros::default();
        let del_panel = if ficha.desvinculada {
            &ninguno
        } else {
            del_panel
        };
        let leer = |agrupacion: Agrupacion| -> Resultado<Vec<Hecho>> {
            let filtros = [del_panel, &ficha.filtros];
            let mut hechos = leer_hechos(
                &self.conexion,
                (ficha.medida, ficha.campo),
                agrupacion,
                filtros,
                (desde, hasta),
            )?;
            hechos.retain(|hecho| se_ve(&hecho.dia));
            Ok(hechos)
        };

        let hechos = leer(ficha.agrupacion)?;
        let mut todo = Grupo::default();
        if ficha.agrupacion == Agrupacion::Etiqueta {
            // Una sesión con dos etiquetas está dos veces: el total se lee aparte.
            leer(Agrupacion::Dia)?
                .iter()
                .for_each(|hecho| todo.anadir(hecho));
        } else {
            hechos.iter().for_each(|hecho| todo.anadir(hecho));
        }
        let puntos = if ficha.tipo == TipoGrafica::Cifra {
            Vec::new()
        } else {
            puntos(ficha, &dias, &hechos)
        };
        Ok(Serie {
            puntos,
            total: todo.valor(ficha.medida, ficha.calculo),
            desde,
            hasta,
        })
    }
}

/// Junta lo hecho en los grupos de la gráfica, en el orden en el que se pintan.
fn puntos(ficha: &FichaGrafica, dias: &[Dia], hechos: &[Hecho]) -> Vec<Punto> {
    match ficha.agrupacion {
        Agrupacion::Dia | Agrupacion::Semana | Agrupacion::Mes => {
            let primero = |dia: Dia| match ficha.agrupacion {
                Agrupacion::Semana => dia.lunes(),
                Agrupacion::Mes => dia.primero_de_mes(),
                _ => dia,
            };
            // Los que están en blanco también salen: un hueco se tiene que ver.
            let mut grupos: BTreeMap<Dia, Grupo> = BTreeMap::new();
            for dia in dias {
                grupos.entry(primero(*dia)).or_default();
            }
            for hecho in hechos {
                grupos.entry(primero(hecho.dia)).or_default().anadir(hecho);
            }
            con_sus_valores(ficha, grupos)
        }
        Agrupacion::DiaSemana | Agrupacion::Hora => {
            let cuantos = if ficha.agrupacion == Agrupacion::Hora {
                24
            } else {
                7
            };
            let mut grupos: BTreeMap<i64, Grupo> =
                (0..cuantos).map(|n| (n, Grupo::default())).collect();
            for hecho in hechos {
                let cual = match ficha.agrupacion {
                    Agrupacion::Hora => hecho.clave.unwrap_or_default(),
                    _ => hecho.dia.de_la_semana() as i64,
                };
                grupos.entry(cual).or_default().anadir(hecho);
            }
            con_sus_valores(ficha, grupos)
        }
        _ => {
            let mut grupos: BTreeMap<Option<i64>, Grupo> = BTreeMap::new();
            for hecho in hechos {
                let grupo = grupos.entry(hecho.clave).or_default();
                grupo.nombre.clone_from(&hecho.nombre);
                grupo.color.clone_from(&hecho.color);
                grupo.anadir(hecho);
            }
            let mut puntos: Vec<Punto> = grupos
                .into_iter()
                .map(|(clave, grupo)| Punto {
                    clave: clave.map(|clave| clave.to_string()),
                    valor: grupo.valor(ficha.medida, ficha.calculo),
                    nombre: grupo.nombre,
                    color: grupo.color,
                })
                .filter(|punto| punto.valor.is_some_and(|valor| valor != 0.0))
                .collect();
            // El mayor, primero. Con dos iguales, por orden alfabético.
            puntos.sort_by(|uno, otro| {
                let por_valor = otro.valor.partial_cmp(&uno.valor);
                por_valor
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| uno.nombre.cmp(&otro.nombre))
            });
            puntos
        }
    }
}

/// Los grupos que van en orden. En el acumulado, cada uno lleva también lo de los anteriores.
fn con_sus_valores<C: ToString>(ficha: &FichaGrafica, grupos: BTreeMap<C, Grupo>) -> Vec<Punto> {
    let mut sesiones: BTreeSet<i64> = BTreeSet::new();
    let mut llevado = 0.0;
    let mut puntos = Vec::new();
    for (clave, grupo) in grupos {
        let mut valor = grupo.valor(ficha.medida, ficha.calculo);
        if ficha.calculo == Calculo::Acumulado {
            llevado += valor.unwrap_or_default();
            sesiones.extend(&grupo.sesiones);
            valor = Some(match ficha.medida {
                MedidaGrafica::Sesiones => sesiones.len() as f64,
                _ => llevado,
            });
        }
        puntos.push(Punto {
            clave: Some(clave.to_string()),
            nombre: None,
            color: None,
            valor,
        });
    }
    puntos
}

/// Lo de cada sesión en cada día, con el grupo al que va.
fn leer_hechos(
    conexion: &Connection,
    (medida, campo): (MedidaGrafica, Option<i64>),
    agrupacion: Agrupacion,
    filtros: [&Filtros; 2],
    tramo: (Dia, Dia),
) -> Resultado<Vec<Hecho>> {
    let por_horas = agrupacion == Agrupacion::Hora;
    // De dónde sale el grupo. Lo que no tiene ninguno se queda con la clave vacía.
    let (union, clave, nombre, color) = match agrupacion {
        Agrupacion::Hora => ("", "h.hora", "NULL", "NULL"),
        Agrupacion::Proyecto => (
            "JOIN proyecto x ON x.id = h.proyecto_id",
            "x.id",
            "x.nombre",
            "x.color",
        ),
        Agrupacion::Etiqueta => (
            "LEFT JOIN (SELECT se.sesion_id, e.* FROM sesion_etiqueta se
               JOIN etiqueta e ON e.id = se.etiqueta_id AND e.borrado_en IS NULL) x
               ON x.sesion_id = h.sesion_id",
            "x.id",
            "x.nombre",
            "x.color",
        ),
        // La copia de un proyecto cuenta como la general de la que salió.
        Agrupacion::Plantilla => (
            "LEFT JOIN sesion s ON s.id = h.sesion_id
             LEFT JOIN plantilla x ON x.id = s.plantilla_id AND x.borrado_en IS NULL",
            "coalesce(x.origen_id, x.id)",
            "x.nombre",
            "NULL",
        ),
        Agrupacion::Aplicacion => (
            "LEFT JOIN aplicacion x ON x.id = h.aplicacion_id",
            "x.id",
            "x.nombre",
            "NULL",
        ),
        _ => ("", "NULL", "NULL", "NULL"),
    };
    // Lo añadido a mano se apunta a mediodía, pero no se sabe a qué hora se escribió.
    let con_hora = if por_horas {
        "AND h.sesion_id IS NOT NULL"
    } else {
        ""
    };
    let consulta = format!(
        "{} SELECT h.dia, h.sesion_id, {clave} AS clave, min({nombre}), min({color}),
           sum(h.valor), sum(h.otro)
         FROM ({}) h {union}
         WHERE h.dia BETWEEN :desde AND :hasta {con_hora}
         GROUP BY h.dia, h.sesion_id, clave",
        elegidas(),
        fuente(medida, campo, por_horas)?
    );
    let filas = con_valores(conexion, &consulta, filtros, tramo, |fila| {
        Ok((
            fila.get::<_, String>(0)?,
            Hecho {
                dia: tramo.0, // se pone abajo: aquí un fallo no se podría contar
                sesion: fila.get(1)?,
                clave: fila.get(2)?,
                nombre: fila.get(3)?,
                color: fila.get(4)?,
                valor: fila.get(5)?,
                otro: fila.get(6)?,
            },
        ))
    })?;
    filas
        .into_iter()
        .map(|(dia, hecho)| {
            Ok(Hecho {
                dia: leer_dia(&dia)?,
                ..hecho
            })
        })
        .collect()
}

/// La consulta que da lo que se mide. Todas tienen las mismas columnas: `sesion_id`,
/// `proyecto_id`, `aplicacion_id`, `dia`, `hora`, `valor` y `otro`.
fn fuente(medida: MedidaGrafica, campo: Option<i64>, por_horas: bool) -> Resultado<String> {
    // Lo corregido con el total del editor suma en el avance, pero no son palabras escritas.
    let escritas = "r.escritas * (r.origen <> 'ajuste')";
    // Pasar a la hora local es lo que más tarda: solo se hace si se agrupa por horas.
    let hora_de = |momento: &str| {
        if por_horas {
            format!("CAST(strftime('%H', {momento}, 'localtime') AS INTEGER)")
        } else {
            "NULL".into()
        }
    };
    let palabras = |cifra: &str, otro: &str| {
        let hora = hora_de("r.momento");
        format!(
            "SELECT r.sesion_id, r.proyecto_id, r.aplicacion_id, r.dia, {hora} AS hora,
               {cifra} AS valor, {otro} AS otro
             FROM registro_palabras r JOIN proyecto p ON p.id = r.proyecto_id
             WHERE r.dia BETWEEN :desde AND :hasta AND {PALABRAS_ELEGIDAS}"
        )
    };
    // Lo que va entero al momento en que empezó, con la hora local.
    let al_empezar = |tabla: &str, inicio: &str, valor: &str, otro: &str, cuales: &str| {
        let hora = hora_de(inicio);
        format!(
            "SELECT s.id AS sesion_id, s.proyecto_id, NULL AS aplicacion_id,
               date({inicio}, 'localtime') AS dia, {hora} AS hora,
               {valor} AS valor, {otro} AS otro
             FROM {tabla} WHERE s.id IN (SELECT id FROM elegida) {cuales}"
        )
    };
    // La misma regla que en el detalle de los días: en una pausa hecha a mano no se sale de nada.
    let fuera = "AND f.papel = 'fuera' AND NOT EXISTS (SELECT 1 FROM pausa p
        WHERE p.sesion_id = f.sesion_id AND p.origen = 'manual' AND p.inicio <= f.inicio
          AND (p.fin IS NULL OR p.fin > f.inicio))";
    let tramos = "tramo_foco f JOIN sesion s ON s.id = f.sesion_id";
    let duro = |que: &str| {
        format!("unixepoch(coalesce({que}.fin, s.fin, s.ultima_senal)) - unixepoch({que}.inicio)")
    };

    Ok(match medida {
        MedidaGrafica::Escritas => palabras(escritas, "0"),
        MedidaGrafica::Borradas => palabras("r.borradas * (r.origen <> 'ajuste')", "0"),
        MedidaGrafica::Modificadas => palabras("r.modificadas", "0"),
        MedidaGrafica::Pegadas => palabras("r.pegadas", "0"),
        MedidaGrafica::Avance => palabras("r.escritas + r.pegadas - r.borradas", escritas),
        MedidaGrafica::Tiempo => tiempo("t.trabajado_s", "0", por_horas),
        MedidaGrafica::Ritmo => format!(
            "{} UNION ALL {}",
            palabras(escritas, "0"),
            tiempo("0", "t.trabajado_s", por_horas)
        ),
        // Por horas cuenta la hora en la que empezó; si no, cada día en el que estuvo.
        MedidaGrafica::Sesiones if por_horas => al_empezar("sesion s", "s.inicio", "1", "0", ""),
        MedidaGrafica::Sesiones => tiempo("1", "0", false),
        MedidaGrafica::Pausa => al_empezar(
            "pausa a JOIN sesion s ON s.id = a.sesion_id",
            "a.inicio",
            &duro("a"),
            "0",
            "",
        ),
        MedidaGrafica::Salidas => al_empezar(
            tramos,
            "f.inicio",
            // Varios programas seguidos son una sola salida.
            "coalesce((SELECT a.papel FROM tramo_foco a WHERE a.sesion_id = f.sesion_id
               AND a.id < f.id ORDER BY a.id DESC LIMIT 1) <> 'fuera', 0)",
            "0",
            fuera,
        ),
        MedidaGrafica::Fuera => al_empezar(tramos, "f.inicio", &duro("f"), "0", fuera),
        // De las que se pusieron, cuántas se alcanzaron. Solo de sesiones terminadas: en una
        // abierta todavía hay tiempo.
        MedidaGrafica::Metas => al_empezar(
            "sesion s",
            "s.inicio",
            "(s.meta_minutos IS NOT NULL AND s.meta_tiempo_en IS NOT NULL)
               + (s.meta_palabras IS NOT NULL AND s.meta_palabras_en IS NOT NULL)",
            "(s.meta_minutos IS NOT NULL) + (s.meta_palabras IS NOT NULL)",
            "AND s.estado = 'finalizada'",
        ),
        MedidaGrafica::Campo => {
            let campo = campo.ok_or(ErrorDatos::NoValido("Elige el campo que se mide."))?;
            al_empezar(
                "sesion_campo sc JOIN sesion s ON s.id = sc.sesion_id",
                "s.inicio",
                "sc.valor",
                "0",
                &format!("AND sc.campo_id = {campo}"),
            )
        }
    })
}

/// El tiempo trabajado `t.trabajado_s` de cada día o, si hace falta, de cada hora.
fn tiempo(valor: &str, otro: &str, por_horas: bool) -> String {
    let columnas = |dia: &str, hora: &str| {
        format!(
            "SELECT t.sesion_id, s.proyecto_id, NULL AS aplicacion_id, {dia} AS dia,
               {hora} AS hora, {valor} AS valor, {otro} AS otro"
        )
    };
    if !por_horas {
        return format!(
            "{} FROM v_sesion_dia t JOIN sesion s ON s.id = t.sesion_id
             WHERE t.sesion_id IN (SELECT id FROM elegida)",
            columnas("t.dia", "NULL")
        );
    }
    // Cada sesión se parte en cuartos de hora en punto, y a cada uno se le quitan sus pausas.
    // Son cuartos, y no horas, porque hay países con la hora desplazada 30 o 45 minutos.
    format!(
        "{} FROM (
           WITH RECURSIVE cuarto (sesion_id, desde, hasta, fin) AS (
             SELECT id, desde, min(fin, (desde / 900 + 1) * 900), fin
             FROM (SELECT id, unixepoch(inicio) AS desde,
                 unixepoch(coalesce(fin, ultima_senal)) AS fin
               FROM sesion WHERE id IN (SELECT id FROM elegida))
             UNION ALL
             SELECT sesion_id, hasta, min(fin, hasta + 900), fin FROM cuarto WHERE hasta < fin
           ),
           -- MATERIALIZED: la hora local se calcula una vez, y de ella salen el día y la hora
           con_hora AS MATERIALIZED (
             SELECT *, strftime('%Y-%m-%d %H', desde, 'unixepoch', 'localtime') AS local FROM cuarto
           )
           SELECT c.sesion_id, c.local,
             c.hasta - c.desde - coalesce((SELECT sum(max(0,
                 min(coalesce(unixepoch(p.fin), c.fin), c.hasta)
                   - max(unixepoch(p.inicio), c.desde)))
               FROM pausa p WHERE p.sesion_id = c.sesion_id), 0) AS trabajado_s
           FROM con_hora c
         ) t JOIN sesion s ON s.id = t.sesion_id",
        columnas(
            "substr(t.local, 1, 10)",
            "CAST(substr(t.local, 12) AS INTEGER)"
        )
    )
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::calendarios::pruebas::calendario;
    use crate::graficas::pruebas::grafica;
    use crate::graficas::Periodo;
    use crate::objetivos::pruebas::{dia, manana, momento, sesion};
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;

    fn diciembre() -> Fechas {
        Fechas {
            periodo: Periodo::Entre,
            desde: Some(dia("2026-12-01")),
            hasta: Some(dia("2026-12-31")),
        }
    }

    fn serie(base: &Base, ficha: &FichaGrafica) -> Serie {
        base.serie_de_grafica(ficha, &Filtros::default(), &diciembre(), &[], 0)
            .unwrap()
    }

    /// Los puntos que tienen algo, como «clave: valor».
    fn con_algo(serie: &Serie) -> Vec<(String, f64)> {
        let puntos = serie.puntos.iter();
        puntos
            .filter(|punto| punto.valor.is_some_and(|valor| valor != 0.0))
            .map(|punto| {
                let nombre = punto.nombre.clone().or(punto.clave.clone());
                (nombre.unwrap_or("nada".into()), punto.valor.unwrap())
            })
            .collect()
    }

    fn pares(esperado: &[(&str, f64)]) -> Vec<(String, f64)> {
        let pares = esperado.iter();
        pares.map(|(clave, n)| (clave.to_string(), *n)).collect()
    }

    /// Una sesión de 23:30 a 00:30 con 600 y 200 palabras, otra de media hora con 100, y 20
    /// añadidas a mano.
    fn con_datos() -> (Base, i64, i64, i64) {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let diario = base.crear_proyecto(&proyecto("Diario", 0), 0).unwrap();
        let noche = base.crear_etiqueta("noche", None).unwrap();
        let borrador = base.crear_etiqueta("borrador", None).unwrap();
        sesion(
            &mut base,
            novela,
            None,
            ("2026-12-10 23:30:00", "2026-12-11 00:30:00"),
            &[
                ("2026-12-10 23:40:00", None, 600),
                ("2026-12-11 00:10:00", None, 200),
            ],
            &Cierre {
                etiquetas: vec![noche, borrador],
                ..Cierre::default()
            },
        );
        manana(&mut base, diario, "2026-12-14", 100);
        let ahora = momento(&base, "2026-12-20 20:00:00");
        base.anadir_a_mano(diario, "2026-12-14", 20, ahora).unwrap();
        (base, novela, diario, noche)
    }

    #[test]
    fn por_dias_semanas_y_meses() {
        let (base, ..) = con_datos();
        let por_dias = serie(&base, &grafica(MedidaGrafica::Escritas, Agrupacion::Dia));
        // Los días en blanco también están.
        assert_eq!(por_dias.puntos.len(), 31);
        assert_eq!(por_dias.puntos[0].valor, Some(0.0));
        assert_eq!(por_dias.total, Some(920.0));
        assert_eq!(
            con_algo(&por_dias),
            pares(&[
                ("2026-12-10", 600.0),
                ("2026-12-11", 200.0),
                ("2026-12-14", 120.0)
            ])
        );
        let por_semanas = serie(&base, &grafica(MedidaGrafica::Tiempo, Agrupacion::Semana));
        assert_eq!(
            con_algo(&por_semanas),
            pares(&[("2026-12-07", 3_600.0), ("2026-12-14", 1_800.0)])
        );
        // La que cruza la medianoche está en dos días, pero es una sola.
        let sesiones = serie(&base, &grafica(MedidaGrafica::Sesiones, Agrupacion::Mes));
        assert_eq!(con_algo(&sesiones), pares(&[("2026-12-01", 2.0)]));
        assert_eq!(sesiones.total, Some(2.0));
    }

    #[test]
    fn media_maximo_y_acumulado() {
        let (base, ..) = con_datos();
        let mut ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Semana);
        ficha.calculo = Calculo::Media;
        let media = serie(&base, &ficha);
        assert_eq!(
            con_algo(&media),
            pares(&[("2026-12-07", 400.0), ("2026-12-14", 120.0)])
        );
        assert_eq!(media.total.unwrap().round(), 307.0);
        // Una semana sin escribir no tiene media.
        assert_eq!(media.puntos[0].valor, None);

        ficha.calculo = Calculo::Maximo;
        let maximo = serie(&base, &ficha);
        assert_eq!(
            con_algo(&maximo),
            pares(&[("2026-12-07", 600.0), ("2026-12-14", 120.0)])
        );
        assert_eq!(maximo.total, Some(600.0));

        ficha.calculo = Calculo::Acumulado;
        let valores: Vec<_> = serie(&base, &ficha)
            .puntos
            .iter()
            .map(|punto| punto.valor.unwrap())
            .collect();
        assert_eq!(valores, [0.0, 800.0, 920.0, 920.0, 920.0]);
        // Las sesiones acumuladas tampoco se repiten.
        let mut sesiones = grafica(MedidaGrafica::Sesiones, Agrupacion::Dia);
        sesiones.calculo = Calculo::Acumulado;
        assert_eq!(serie(&base, &sesiones).puntos[30].valor, Some(2.0));
    }

    #[test]
    fn el_ritmo_por_horas_reparte_el_tiempo_y_no_cuenta_lo_anadido_a_mano() {
        let (base, ..) = con_datos();
        let tiempo = serie(&base, &grafica(MedidaGrafica::Tiempo, Agrupacion::Hora));
        assert_eq!(tiempo.puntos.len(), 24);
        assert_eq!(
            con_algo(&tiempo),
            pares(&[("0", 1_800.0), ("10", 1_800.0), ("23", 1_800.0)])
        );
        let ritmo = serie(&base, &grafica(MedidaGrafica::Ritmo, Agrupacion::Hora));
        assert_eq!(
            con_algo(&ritmo),
            pares(&[("0", 400.0), ("10", 200.0), ("23", 1_200.0)])
        );
        // En una hora sin trabajar no es cero: no se sabe.
        assert_eq!(ritmo.puntos[5].valor, None);
    }

    #[test]
    fn a_cada_hora_se_le_quitan_sus_pausas() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let horas = ("2026-12-10 10:30:00", "2026-12-10 12:10:00");
        let una = sesion(&mut base, novela, None, horas, &[], &Cierre::default());
        let inicio = momento(&base, "2026-12-10 10:50:00");
        let fin = momento(&base, "2026-12-10 11:20:00");
        base.conexion
            .execute(
                "INSERT INTO pausa (sesion_id, inicio, fin, origen)
                 VALUES (?1, strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'),
                   strftime('%Y-%m-%dT%H:%M:%SZ', ?3, 'unixepoch'), 'manual')",
                [una, inicio, fin],
            )
            .unwrap();
        let tiempo = serie(&base, &grafica(MedidaGrafica::Tiempo, Agrupacion::Hora));
        assert_eq!(
            con_algo(&tiempo),
            pares(&[("10", 1_200.0), ("11", 2_400.0), ("12", 600.0)])
        );
        assert_eq!(tiempo.total, Some(4_200.0));
        let pausa = serie(&base, &grafica(MedidaGrafica::Pausa, Agrupacion::Hora));
        assert_eq!(con_algo(&pausa), pares(&[("10", 1_800.0)]));
    }

    #[test]
    fn por_proyecto_y_por_etiqueta() {
        let (base, ..) = con_datos();
        let proyectos = serie(
            &base,
            &grafica(MedidaGrafica::Escritas, Agrupacion::Proyecto),
        );
        assert_eq!(
            con_algo(&proyectos),
            pares(&[("Novela", 800.0), ("Diario", 120.0)])
        );
        assert!(proyectos.puntos[0].color.is_some());
        // La sesión cuenta entera en sus dos etiquetas, pero el total no la repite.
        let etiquetas = serie(
            &base,
            &grafica(MedidaGrafica::Escritas, Agrupacion::Etiqueta),
        );
        assert_eq!(
            con_algo(&etiquetas),
            pares(&[("borrador", 800.0), ("noche", 800.0), ("nada", 120.0)])
        );
        assert_eq!(etiquetas.total, Some(920.0));
    }

    #[test]
    fn los_filtros_se_suman_y_desvinculada_solo_usa_los_suyos() {
        let (base, novela, diario, noche) = con_datos();
        let del_panel = Filtros {
            proyecto: Some(diario),
            ..Filtros::default()
        };
        let total = |ficha: &FichaGrafica| {
            base.serie_de_grafica(ficha, &del_panel, &diciembre(), &[], 0)
                .unwrap()
                .total
        };
        let mut ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Dia);
        assert_eq!(total(&ficha), Some(120.0));
        ficha.filtros.etiquetas = vec![noche];
        assert_eq!(total(&ficha), Some(0.0));
        ficha.desvinculada = true;
        assert_eq!(total(&ficha), Some(800.0));
        ficha.filtros = Filtros {
            proyecto: Some(novela),
            ..Filtros::default()
        };
        assert_eq!(total(&ficha), Some(800.0));
    }

    #[test]
    fn los_dias_elegidos_mandan_sobre_las_fechas() {
        let (base, ..) = con_datos();
        let elegidos = [dia("2026-12-14"), dia("2026-12-10")];
        let semana = Fechas {
            periodo: Periodo::Ultimos7,
            desde: None,
            hasta: None,
        };
        let ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Dia);
        let serie = base
            .serie_de_grafica(&ficha, &Filtros::default(), &semana, &elegidos, 0)
            .unwrap();
        // El 11 queda en medio, pero no se ha elegido.
        assert_eq!(serie.puntos.len(), 2);
        assert_eq!(serie.total, Some(720.0));
    }

    #[test]
    fn el_porcentaje_de_metas_es_de_las_que_se_pusieron() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        for (dia, metas) in [
            (
                "2026-12-10",
                "meta_palabras = 50, meta_palabras_en = inicio",
            ),
            (
                "2026-12-11",
                "meta_palabras = 900, meta_minutos = 10, meta_tiempo_en = fin",
            ),
            ("2026-12-12", "meta_palabras = NULL, meta_minutos = NULL"),
        ] {
            let una = manana(&mut base, novela, dia, 100);
            let orden = format!("UPDATE sesion SET {metas} WHERE id = {una}");
            base.conexion.execute(&orden, []).unwrap();
        }
        let metas = serie(&base, &grafica(MedidaGrafica::Metas, Agrupacion::Dia));
        assert_eq!(metas.total.unwrap().round(), 67.0);
        assert_eq!(
            con_algo(&metas),
            pares(&[("2026-12-10", 100.0), ("2026-12-11", 50.0)])
        );
        // Sin ninguna meta puesta no es un 0 %.
        assert_eq!(metas.puntos[11].valor, None);
    }

    /// Las gráficas y los calendarios salen de consultas distintas: tienen que decir lo mismo.
    #[test]
    fn cuadran_con_los_calendarios() {
        let (base, _, diario, noche) = con_datos();
        let tramo = (dia("2026-12-01"), dia("2026-12-31"));
        for filtros in [
            Filtros::default(),
            Filtros {
                proyecto: Some(diario),
                ..Filtros::default()
            },
            Filtros {
                etiquetas: vec![noche],
                ..Filtros::default()
            },
        ] {
            let suyo = base
                .totales_de_calendario(&calendario("Todo"), &filtros, tramo)
                .unwrap();
            let total = |medida, calculo| {
                let mut ficha = grafica(medida, Agrupacion::Dia);
                ficha.calculo = calculo;
                base.serie_de_grafica(&ficha, &filtros, &diciembre(), &[], 0)
                    .unwrap()
                    .total
            };
            let cifra = |n: i64| Some(n as f64);
            let suma = Calculo::Suma;
            assert_eq!(
                total(MedidaGrafica::Escritas, suma),
                cifra(suyo.total.escritas)
            );
            assert_eq!(total(MedidaGrafica::Avance, suma), cifra(suyo.total.avance));
            assert_eq!(
                total(MedidaGrafica::Tiempo, suma),
                cifra(suyo.total.segundos)
            );
            assert_eq!(
                total(MedidaGrafica::Sesiones, suma),
                cifra(suyo.total.sesiones)
            );
            assert_eq!(total(MedidaGrafica::Escritas, Calculo::Media), suyo.media);
            // El calendario quita los decimales del ritmo.
            let ritmo = total(MedidaGrafica::Ritmo, suma).map(|ritmo| ritmo as i64);
            assert_eq!(ritmo, suyo.por_hora);
        }
    }

    /// Ninguna combinación de las que se pueden elegir da una consulta que falle.
    #[test]
    fn todas_las_medidas_se_pueden_leer() {
        use Agrupacion as A;
        use MedidaGrafica as M;
        let (base, ..) = con_datos();
        let medidas = [
            M::Escritas,
            M::Borradas,
            M::Modificadas,
            M::Pegadas,
            M::Avance,
            M::Tiempo,
            M::Pausa,
            M::Sesiones,
            M::Salidas,
            M::Fuera,
            M::Ritmo,
            M::Metas,
            M::Campo,
        ];
        let agrupaciones = [
            A::Dia,
            A::Semana,
            A::Mes,
            A::DiaSemana,
            A::Hora,
            A::Proyecto,
            A::Etiqueta,
            A::Plantilla,
            A::Aplicacion,
        ];
        let mut leidas = 0;
        for medida in medidas {
            for agrupacion in agrupaciones {
                let mut ficha = grafica(medida, agrupacion);
                ficha.campo = (medida == M::Campo).then_some(1);
                if ficha.comprobar().is_ok() {
                    serie(&base, &ficha);
                    leidas += 1;
                }
            }
        }
        assert_eq!(leidas, 13 * 9 - 8 - 2);
    }
}
