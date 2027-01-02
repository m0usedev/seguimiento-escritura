//! Qué datos enseña el widget debajo de la barra de cada objetivo.
//!
//! Aquí solo se guarda cuáles, en qué orden y de qué forma. Las frases las escribe la interfaz,
//! en `datos-widget.ts`, con lo que ya se sabe del objetivo.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::{Base, ErrorDatos, Resultado};

/// Un dato que se enseña y su forma. A la interfaz le llega como
/// `{ dato: 'fin', formato: 'corta' }`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DatoElegido {
    pub dato: String,
    pub formato: String,
}

/// Los datos que hay y las formas de cada uno. Son los mismos que en `datos-widget.ts`.
const DATOS: [(&str, &[&str]); 10] = [
    (
        "progreso",
        &["como_el_objetivo", "ambos", "cantidad", "porcentaje"],
    ),
    ("hoy", &["frase", "cantidad", "porcentaje"]),
    ("falta", &["cantidad", "porcentaje"]),
    ("fin", &["corta", "larga"]),
    ("tiempo", &["dias", "semanas", "escritura"]),
    ("gastado", &["cantidad", "porcentaje"]),
    ("prevision", &["diferencia", "fecha"]),
    ("ventaja", &["cantidad", "porcentaje"]),
    (
        "necesario",
        &["por_dia", "por_semana", "por_mes", "por_sesion", "por_hora"],
    ),
    ("habitual", &["por_hora", "por_dia"]),
];

/// Lo que enseña un objetivo nuevo.
const DE_FABRICA: [(&str, &str); 2] = [("progreso", "como_el_objetivo"), ("hoy", "frase")];

impl Base {
    /// Elige qué datos de un objetivo enseña el widget, en ese orden. Puede no ser ninguno.
    pub fn elegir_datos_del_widget(&mut self, id: i64, datos: &[DatoElegido]) -> Resultado<()> {
        for (sitio, uno) in datos.iter().enumerate() {
            let existe = DATOS.iter().any(|(dato, formatos)| {
                *dato == uno.dato && formatos.contains(&uno.formato.as_str())
            });
            let repetido = datos[..sitio].iter().any(|otro| otro.dato == uno.dato);
            if !existe || repetido {
                return Err(ErrorDatos::NoValido("Ese dato no se puede enseñar."));
            }
        }
        // Si algo falla a medias, la transacción deja los que había.
        let transaccion = self.conexion.transaction()?;
        transaccion.execute(
            "DELETE FROM objetivo_dato_widget WHERE objetivo_id = ?1",
            [id],
        )?;
        for (orden, uno) in (1_i64..).zip(datos) {
            poner(&transaccion, id, &uno.dato, &uno.formato, orden)?;
        }
        transaccion.commit()?;
        Ok(())
    }
}

/// Los datos que enseña un objetivo, en su orden.
pub(crate) fn leer_datos(conexion: &Connection, id: i64) -> Resultado<Vec<DatoElegido>> {
    let mut consulta = conexion.prepare(
        "SELECT dato, formato FROM objetivo_dato_widget WHERE objetivo_id = ?1 ORDER BY orden",
    )?;
    let filas = consulta.query_map([id], |fila| {
        Ok(DatoElegido {
            dato: fila.get(0)?,
            formato: fila.get(1)?,
        })
    })?;
    Ok(filas.collect::<Result<_, _>>()?)
}

/// Le pone a un objetivo recién creado los datos de fábrica.
pub(crate) fn poner_los_de_fabrica(conexion: &Connection, id: i64) -> Resultado<()> {
    for (orden, (dato, formato)) in (1_i64..).zip(DE_FABRICA) {
        poner(conexion, id, dato, formato, orden)?;
    }
    Ok(())
}

fn poner(conexion: &Connection, id: i64, dato: &str, formato: &str, orden: i64) -> Resultado<()> {
    conexion.execute(
        "INSERT INTO objetivo_dato_widget (objetivo_id, dato, formato, orden)
         VALUES (?1, ?2, ?3, ?4)",
        params![id, dato, formato, orden],
    )?;
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::objetivos::pruebas::ficha;
    use crate::pizarra::{Contenido, Grupo, Pagina, Panel, Pizarra};
    use nucleo::Periodo;

    fn elegido(dato: &str, formato: &str) -> DatoElegido {
        DatoElegido {
            dato: dato.into(),
            formato: formato.into(),
        }
    }

    /// Una pizarra con un solo panel o en blanco.
    fn pizarra_con(objetivo: Option<i64>) -> Pizarra {
        let grupo = |objetivo| Grupo {
            nombre: None,
            en_fila: false,
            paneles: vec![Panel {
                contenido: Contenido::Objetivo { objetivo },
                oculto: false,
            }],
        };
        Pizarra {
            ancho: 280,
            paginas: vec![Pagina {
                nombre: "Una".into(),
                columnas: vec![objetivo.map(grupo).into_iter().collect()],
            }],
        }
    }

    #[test]
    fn cada_objetivo_guarda_los_suyos_en_su_orden() {
        let mut base = en_memoria();
        let diario = ficha(Periodo::Diario, 500.0);
        let [uno, otro] = [0; 2].map(|_| base.guardar_objetivo(None, &diario, 0).unwrap());
        let de_fabrica = [
            elegido("progreso", "como_el_objetivo"),
            elegido("hoy", "frase"),
        ];
        assert_eq!(leer_datos(&base.conexion, uno).unwrap(), de_fabrica);

        let suyos = [elegido("tiempo", "semanas"), elegido("fin", "larga")];
        base.elegir_datos_del_widget(uno, &suyos).unwrap();
        assert_eq!(leer_datos(&base.conexion, otro).unwrap(), de_fabrica);

        // No se pierden al cambiar el objetivo ni al quitarlo del widget y volver a ponerlo.
        base.guardar_objetivo(Some(uno), &diario, 0).unwrap();
        for puesto in [Some(uno), None, Some(uno)] {
            base.guardar_pizarra(1, &pizarra_con(puesto)).unwrap();
        }
        let puestos = base.objetivos_del_widget(0).unwrap();
        assert_eq!(puestos[0].datos_widget, suyos);

        // Se pueden quitar todos.
        base.elegir_datos_del_widget(uno, &[]).unwrap();
        assert!(leer_datos(&base.conexion, uno).unwrap().is_empty());
    }

    #[test]
    fn no_guarda_lo_que_no_existe_ni_repetidos() {
        let mut base = en_memoria();
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Diario, 500.0), 0)
            .unwrap();
        let antes = leer_datos(&base.conexion, id).unwrap();
        for malos in [
            vec![elegido("otro", "frase")],
            vec![elegido("fin", "semanas")],
            vec![elegido("fin", "corta"), elegido("fin", "larga")],
        ] {
            assert!(base.elegir_datos_del_widget(id, &malos).is_err());
        }
        assert_eq!(leer_datos(&base.conexion, id).unwrap(), antes);
    }

    #[test]
    fn todas_las_formas_se_pueden_guardar() {
        let mut base = en_memoria();
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Diario, 500.0), 0)
            .unwrap();
        for (dato, formatos) in DATOS {
            for formato in formatos {
                let uno = [elegido(dato, formato)];
                base.elegir_datos_del_widget(id, &uno).unwrap();
                assert_eq!(leer_datos(&base.conexion, id).unwrap(), uno);
            }
        }
    }
}
