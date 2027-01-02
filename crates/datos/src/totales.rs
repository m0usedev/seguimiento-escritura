//! Lo que se resume de unos días seguidos: totales, medias y en qué se ha trabajado.
//!
//! Es lo que sale junto a un calendario del panel. No depende de él: también sirve para
//! cualquier otra cosa que enseñe datos entre dos fechas.

use nucleo::Dia;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use crate::calendarios::{FichaCalendario, MedidaDeDia};
use crate::panel::{
    cifras_por_dia, comprobar_tramo, con_valores, dias_de_sesiones, elegidas, CifrasDeDia, Filtros,
    PALABRAS_ELEGIDAS,
};
use crate::{Base, ErrorDatos, Resultado};

/// Un dato que se puede enseñar de unos días.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Dato {
    Escritas,
    Avance,
    Tiempo,
    DiasEscritos,
    /// La media por día escrito o, si es de tiempo, por día trabajado.
    Media,
    Mejor,
    PorHora,
    Sesiones,
    Metas,
    /// Los proyectos en los que se ha trabajado.
    Proyectos,
    Etiquetas,
    Plantillas,
    /// La suma de un campo propio.
    Campo,
}

/// Uno de los datos que se han elegido.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct DatoDeTramo {
    pub dato: Dato,
    /// Cuál, si es un campo propio.
    pub campo: Option<i64>,
}

/// El día en el que más se hizo.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MejorDia {
    pub dia: Dia,
    pub valor: f64,
}

/// Lo que se ha hecho en un proyecto, con una etiqueta o con una plantilla.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Parte {
    pub nombre: String,
    pub escritas: i64,
    pub segundos: i64,
}

/// Lo que suma un campo propio.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SumaDeCampo {
    pub campo: i64,
    pub nombre: String,
    pub proyecto: String,
    pub suma: i64,
}

/// Los datos de unos días. Las listas que no se piden van vacías.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Totales {
    /// Cada sesión se cuenta una vez.
    pub total: CifrasDeDia,
    pub dias_escritos: i64,
    /// De qué son la media y el mejor día. El tiempo, en minutos.
    pub medida: MedidaDeDia,
    /// Vacía si no se ha escrito ningún día.
    pub media: Option<f64>,
    pub mejor: Option<MejorDia>,
    /// Palabras escritas por hora. Vacío si no hay tiempo trabajado.
    pub por_hora: Option<i64>,
    pub proyectos: Vec<Parte>,
    /// Una sesión con varias cuenta entera en cada una.
    pub etiquetas: Vec<Parte>,
    pub plantillas: Vec<Parte>,
    pub campos: Vec<SumaDeCampo>,
}

impl Dato {
    /// Cómo se guarda.
    pub(crate) fn texto(self) -> &'static str {
        match self {
            Self::Escritas => "escritas",
            Self::Avance => "avance",
            Self::Tiempo => "tiempo",
            Self::DiasEscritos => "dias_escritos",
            Self::Media => "media",
            Self::Mejor => "mejor",
            Self::PorHora => "por_hora",
            Self::Sesiones => "sesiones",
            Self::Metas => "metas",
            Self::Proyectos => "proyectos",
            Self::Etiquetas => "etiquetas",
            Self::Plantillas => "plantillas",
            Self::Campo => "campo",
        }
    }

    pub(crate) fn leer(texto: &str) -> Self {
        match texto {
            "avance" => Self::Avance,
            "tiempo" => Self::Tiempo,
            "dias_escritos" => Self::DiasEscritos,
            "media" => Self::Media,
            "mejor" => Self::Mejor,
            "por_hora" => Self::PorHora,
            "sesiones" => Self::Sesiones,
            "metas" => Self::Metas,
            "proyectos" => Self::Proyectos,
            "etiquetas" => Self::Etiquetas,
            "plantillas" => Self::Plantillas,
            "campo" => Self::Campo,
            _ => Self::Escritas,
        }
    }
}

/// Falla si un campo propio no dice cuál es, o si lo dice algo que no lo es.
pub(crate) fn comprobar_datos(datos: &[DatoDeTramo]) -> Resultado<()> {
    let bien = |elegido: &DatoDeTramo| (elegido.dato == Dato::Campo) == elegido.campo.is_some();
    if datos.iter().all(bien) {
        Ok(())
    } else {
        Err(ErrorDatos::NoValido("Elige el campo que se enseña."))
    }
}

impl Base {
    /// Los datos que enseña un calendario de los días entre dos, ambos incluidos.
    ///
    /// Como con sus días, no hace falta que esté guardado. La media y el mejor día son de lo
    /// primero que mide. Un porcentaje no se puede sumar: con un objetivo son de las palabras.
    pub fn totales_de_calendario(
        &self,
        ficha: &FichaCalendario,
        del_panel: &Filtros,
        tramo: (Dia, Dia),
    ) -> Resultado<Totales> {
        ficha.comprobar()?;
        let medida = match ficha.medidas[0].medida {
            MedidaDeDia::Objetivo => MedidaDeDia::Escritas,
            otra => otra,
        };
        let filtros = [del_panel, &ficha.filtros];
        totales(&self.conexion, medida, &ficha.datos, filtros, tramo)
    }
}

/// Resume los días entre dos. De las listas, solo lee las que están entre los `datos`.
fn totales(
    conexion: &Connection,
    medida: MedidaDeDia,
    datos: &[DatoDeTramo],
    filtros: [&Filtros; 2],
    (desde, hasta): (Dia, Dia),
) -> Resultado<Totales> {
    comprobar_tramo(desde, hasta)?;
    let por_dia = cifras_por_dia(conexion, filtros, desde, hasta)?;
    let mut total = CifrasDeDia::default();
    let mut dias_escritos = 0;
    // Revisar sin escribir nada también es trabajar: la media del tiempo cuenta esos días.
    let mut dias_trabajados = 0;
    let mut mejor: Option<MejorDia> = None;
    for (dia, cifras) in &por_dia {
        total.sumar(cifras);
        if cifras.escritas > 0 {
            dias_escritos += 1;
        }
        if cifras.segundos > 0 {
            dias_trabajados += 1;
        }
        let valor = cifras.de(medida);
        // Con dos iguales se queda el primero.
        let gana = match &mejor {
            Some(anterior) => valor > anterior.valor,
            None => valor > 0.0,
        };
        if gana {
            mejor = Some(MejorDia { dia: *dia, valor });
        }
    }
    // Sumando los días, la que pasa de medianoche se contaría dos veces.
    let mut sesiones: Vec<i64> = dias_de_sesiones(conexion, filtros, desde, hasta)?
        .into_iter()
        .filter(|(_, dia)| (desde..=hasta).contains(dia))
        .map(|(sesion, _)| sesion)
        .collect();
    sesiones.sort_unstable();
    sesiones.dedup();
    total.sesiones = sesiones.len() as i64;

    let partes = |dato: Dato, origen: &str, grupo: &str| -> Resultado<Vec<Parte>> {
        if !datos.iter().any(|elegido| elegido.dato == dato) {
            return Ok(Vec::new());
        }
        leer_partes(conexion, filtros, (desde, hasta), origen, grupo)
    };
    let dias_de_la_media = match medida {
        MedidaDeDia::Tiempo => dias_trabajados,
        _ => dias_escritos,
    };
    Ok(Totales {
        dias_escritos,
        medida,
        media: (dias_de_la_media > 0).then(|| total.de(medida) / dias_de_la_media as f64),
        mejor,
        por_hora: (total.segundos > 0).then(|| total.escritas * 3_600 / total.segundos),
        proyectos: partes(
            Dato::Proyectos,
            "JOIN proyecto x ON x.id = t.proyecto_id",
            "x.id",
        )?,
        etiquetas: partes(
            Dato::Etiquetas,
            "JOIN sesion_etiqueta se ON se.sesion_id = t.sesion_id
             JOIN etiqueta x ON x.id = se.etiqueta_id AND x.borrado_en IS NULL",
            "x.id",
        )?,
        // La copia de un proyecto cuenta como la general de la que salió.
        plantillas: partes(
            Dato::Plantillas,
            "JOIN sesion s ON s.id = t.sesion_id
             JOIN plantilla x ON x.id = s.plantilla_id AND x.borrado_en IS NULL",
            "coalesce(x.origen_id, x.id)",
        )?,
        campos: leer_campos(conexion, filtros, (desde, hasta), datos)?,
        total,
    })
}

/// Reparte lo hecho según `origen`, que une cada trozo de trabajo `t` con lo que le da nombre.
/// Lo que más palabras tiene va primero.
fn leer_partes(
    conexion: &Connection,
    filtros: [&Filtros; 2],
    tramo: (Dia, Dia),
    origen: &str,
    grupo: &str,
) -> Resultado<Vec<Parte>> {
    let consulta = format!(
        "{} SELECT min(x.nombre), sum(t.escritas) AS palabras, sum(t.segundos) AS tiempo
         FROM (
           SELECT r.sesion_id, r.proyecto_id, r.escritas * (r.origen <> 'ajuste') AS escritas,
             0 AS segundos
           FROM registro_palabras r JOIN proyecto p ON p.id = r.proyecto_id
           WHERE r.dia BETWEEN :desde AND :hasta AND {PALABRAS_ELEGIDAS}
           UNION ALL
           SELECT d.sesion_id, s.proyecto_id, 0, d.trabajado_s
           FROM v_sesion_dia d JOIN sesion s ON s.id = d.sesion_id
           WHERE d.sesion_id IN (SELECT id FROM elegida) AND d.dia BETWEEN :desde AND :hasta
         ) t {origen}
         GROUP BY {grupo} HAVING palabras > 0 OR tiempo > 0
         ORDER BY palabras DESC, tiempo DESC, min(x.nombre)",
        elegidas()
    );
    con_valores(conexion, &consulta, filtros, tramo, |fila| {
        Ok(Parte {
            nombre: fila.get(0)?,
            escritas: fila.get(1)?,
            segundos: fila.get(2)?,
        })
    })
}

/// Lo que suman los campos elegidos. Lo apuntado es de la sesión entera, así que va al día en
/// que empezó, como en los objetivos.
fn leer_campos(
    conexion: &Connection,
    filtros: [&Filtros; 2],
    tramo: (Dia, Dia),
    datos: &[DatoDeTramo],
) -> Resultado<Vec<SumaDeCampo>> {
    let pedidos: Vec<i64> = datos.iter().filter_map(|elegido| elegido.campo).collect();
    if pedidos.is_empty() {
        return Ok(Vec::new());
    }
    let consulta = format!(
        "{} SELECT c.id, c.nombre, p.nombre, coalesce((
           SELECT sum(sc.valor) FROM sesion_campo sc JOIN sesion s ON s.id = sc.sesion_id
           WHERE sc.campo_id = c.id AND s.id IN (SELECT id FROM elegida)
             AND s.dia_inicio BETWEEN :desde AND :hasta), 0)
         FROM campo c JOIN proyecto p ON p.id = c.proyecto_id
         WHERE c.borrado_en IS NULL AND p.borrado_en IS NULL",
        elegidas()
    );
    let mut campos = con_valores(conexion, &consulta, filtros, tramo, |fila| {
        Ok(SumaDeCampo {
            campo: fila.get(0)?,
            nombre: fila.get(1)?,
            proyecto: fila.get(2)?,
            suma: fila.get(3)?,
        })
    })?;
    campos.retain(|campo| pedidos.contains(&campo.campo));
    Ok(campos)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::calendarios::pruebas::calendario;
    use crate::campos::{FichaCampo, Valor};
    use crate::objetivos::pruebas::{dia, momento, sesion};
    use crate::papelera::Tipo;
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;

    /// Un calendario que enseña esos datos.
    fn con(datos: &[(Dato, Option<i64>)]) -> FichaCalendario {
        let mut ficha = calendario("Prueba");
        ficha.datos = datos
            .iter()
            .map(|(dato, campo)| DatoDeTramo {
                dato: *dato,
                campo: *campo,
            })
            .collect();
        ficha
    }

    fn diciembre() -> (Dia, Dia) {
        (dia("2026-12-01"), dia("2026-12-31"))
    }

    fn resumen(partes: &[Parte]) -> Vec<(&str, i64, i64)> {
        partes
            .iter()
            .map(|parte| (parte.nombre.as_str(), parte.escritas, parte.segundos))
            .collect()
    }

    #[test]
    fn el_mes_con_sus_proyectos_etiquetas_y_paginas() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let diario = base.crear_proyecto(&proyecto("Diario", 0), 0).unwrap();
        base.crear_proyecto(&proyecto("Parado", 0), 0).unwrap();
        let noche = base.crear_etiqueta("noche", None).unwrap();
        let borrador = base.crear_etiqueta("borrador", None).unwrap();
        let campo = FichaCampo {
            nombre: "Páginas".into(),
            etiquetas: vec![],
        };
        let paginas = base.crear_campo(novela, &campo).unwrap();
        let cierre = |etiquetas: &[i64], valor| Cierre {
            etiquetas: etiquetas.to_vec(),
            campos: vec![Valor {
                campo: paginas,
                valor,
            }],
            ..Cierre::default()
        };
        // Una cruza la medianoche, otra es de otro proyecto y la última, de otro mes.
        sesion(
            &mut base,
            novela,
            None,
            ("2026-12-10 23:30:00", "2026-12-11 00:30:00"),
            &[
                ("2026-12-10 23:40:00", None, 600),
                ("2026-12-11 00:10:00", None, 200),
            ],
            &cierre(&[noche, borrador], 3),
        );
        sesion(
            &mut base,
            diario,
            None,
            ("2026-12-12 10:00:00", "2026-12-12 10:30:00"),
            &[("2026-12-12 10:10:00", None, 100)],
            &Cierre::default(),
        );
        sesion(
            &mut base,
            novela,
            None,
            ("2027-01-02 10:00:00", "2027-01-02 10:30:00"),
            &[("2027-01-02 10:10:00", None, 50)],
            &cierre(&[], 9),
        );
        let ahora = momento(&base, "2026-12-20 20:00:00");
        base.anadir_a_mano(diario, "2026-12-12", 20, ahora).unwrap();

        let ficha = con(&[
            (Dato::Proyectos, None),
            (Dato::Etiquetas, None),
            (Dato::Campo, Some(paginas)),
        ]);
        let todo = Filtros::default();
        let mes = base
            .totales_de_calendario(&ficha, &todo, diciembre())
            .unwrap();
        assert_eq!(
            (mes.total.escritas, mes.total.segundos, mes.total.sesiones),
            (920, 5_400, 2)
        );
        assert_eq!(mes.dias_escritos, 3);
        assert_eq!(mes.media.unwrap().round(), 307.0);
        let mejor = mes.mejor.unwrap();
        assert_eq!((mejor.dia, mejor.valor), (dia("2026-12-10"), 600.0));
        assert_eq!(mes.por_hora, Some(613));
        // Los repartos suman lo mismo que el total. El que no se ha tocado no sale.
        assert_eq!(
            resumen(&mes.proyectos),
            [("Novela", 800, 3_600), ("Diario", 120, 1_800)]
        );
        assert_eq!(
            resumen(&mes.etiquetas),
            [("borrador", 800, 3_600), ("noche", 800, 3_600)]
        );
        assert!(mes.plantillas.is_empty(), "no se han pedido");
        assert_eq!((mes.campos[0].suma, mes.campos.len()), (3, 1));

        // Con un filtro cambia todo, también lo apuntado, que se queda a cero.
        let solo_diario = Filtros {
            proyecto: Some(diario),
            ..Filtros::default()
        };
        let mes = base
            .totales_de_calendario(&ficha, &solo_diario, diciembre())
            .unwrap();
        assert_eq!(resumen(&mes.proyectos), [("Diario", 120, 1_800)]);
        assert_eq!(mes.campos[0].suma, 0);

        // Lo que está en la papelera no se nombra.
        base.borrar(Tipo::Etiqueta, noche, 0).unwrap();
        base.borrar(Tipo::Campo, paginas, 0).unwrap();
        let mes = base
            .totales_de_calendario(&ficha, &todo, diciembre())
            .unwrap();
        assert_eq!(resumen(&mes.etiquetas), [("borrador", 800, 3_600)]);
        assert!(mes.campos.is_empty());
    }

    #[test]
    fn la_media_y_el_mejor_dia_son_de_lo_que_mide() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        for (horas, palabras) in [
            (("2026-12-10 10:00:00", "2026-12-10 11:00:00"), 100),
            (("2026-12-11 10:00:00", "2026-12-11 10:20:00"), 500),
            // Un día de revisar, sin escribir nada.
            (("2026-12-12 10:00:00", "2026-12-12 10:10:00"), 0),
        ] {
            let escrito = [(horas.0, None, palabras)];
            sesion(&mut base, novela, None, horas, &escrito, &Cierre::default());
        }
        let mut ficha = con(&[]);
        let de_palabras = base
            .totales_de_calendario(&ficha, &Filtros::default(), diciembre())
            .unwrap();
        assert_eq!(
            (de_palabras.media, de_palabras.dias_escritos),
            (Some(300.0), 2)
        );
        ficha.medidas[0].medida = MedidaDeDia::Tiempo;
        let mes = base
            .totales_de_calendario(&ficha, &Filtros::default(), diciembre())
            .unwrap();
        assert_eq!((mes.media, mes.dias_escritos), (Some(30.0), 2));
        let mejor = mes.mejor.unwrap();
        assert_eq!((mejor.dia, mejor.valor), (dia("2026-12-10"), 60.0));
    }

    #[test]
    fn sin_nada_escrito_no_hay_media_ni_mejor_dia() {
        let base = en_memoria();
        let mes = base
            .totales_de_calendario(&con(&[]), &Filtros::default(), diciembre())
            .unwrap();
        assert_eq!(mes.total, CifrasDeDia::default());
        assert_eq!((mes.media, mes.por_hora), (None, None));
        assert!(mes.mejor.is_none());
    }
}
