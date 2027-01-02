//! Que el panel se abre deprisa con cinco años de datos.
//!
//! Va en un archivo aparte porque mide el reloj. Las pruebas de dentro del código se lanzan todas a
//! la vez y compiten por SQLite, que en la aplicación no pasa: lo que aquí tarda tres décimas,
//! allí tardaba más de dos segundos. Cargo lanza este archivo solo, cuando las demás han acabado.

use std::path::PathBuf;
use std::time::{Duration, Instant};

use datos::graficas::{
    Agrupacion, Calculo, Fechas, MedidaDeGrafica, MedidaGrafica, Periodo, TipoGrafica,
};
use datos::panel::Filtros;
use datos::totales::{Dato, DatoDeTramo};
use datos::Base;
use nucleo::Dia;
use rusqlite::Connection;

/// Lo que puede tardar en abrirse el panel, según el documento.
const LIMITE: Duration = Duration::from_secs(2);

/// Dos sesiones al día durante cinco años, cada una con una pausa y 50 minutos con palabras.
const CINCO_ANOS: &str = "INSERT INTO proyecto (id, nombre, color, creado_en)
           VALUES (1, 'Novela', '#3366aa', '2022-01-01T00:00:00Z');
         WITH RECURSIVE n (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 3651)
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
         SELECT 1, id, inicio, dia_inicio, 10, 'teclado' FROM sesion, m;";

/// Una carpeta que se borra al acabar, también si la prueba falla.
struct Carpeta(PathBuf);

impl Drop for Carpeta {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn dia(texto: &str) -> Dia {
    Dia::leer(texto).unwrap()
}

/// Hace algo, dice lo que ha tardado y falla si pasa del límite.
fn medir<T>(que: &str, hacer: impl FnOnce() -> T) -> T {
    let antes = Instant::now();
    let resultado = hacer();
    let tardo = antes.elapsed();
    println!("{que}: {tardo:?}");
    assert!(tardo < LIMITE, "{que}: {tardo:?}");
    resultado
}

#[test]
fn cinco_anos_de_datos_se_leen_deprisa() {
    let nombre = format!("seguimiento-velocidad-{}", std::process::id());
    let carpeta = Carpeta(std::env::temp_dir().join(nombre));
    let ruta = carpeta.0.join("datos.db");
    // Abrirla la crea. Los datos se meten con otra conexión, y se vuelve a abrir.
    drop(Base::abrir(&ruta, &carpeta.0).unwrap());
    Connection::open(&ruta)
        .unwrap()
        .execute_batch(CINCO_ANOS)
        .unwrap();
    let base = Base::abrir(&ruta, &carpeta.0).unwrap();

    let ahora = 1_798_714_800; // el 31 de diciembre de 2026, a mediodía
    let todo = Filtros::default();
    let (primero, ultimo) = (dia("2022-01-01"), dia("2026-12-31"));
    let un_ano = (dia("2026-01-01"), ultimo);

    let mut calendario = base.calendarios().unwrap().remove(0).ficha;
    let dias = medir("calendario de cinco años", || {
        base.dias_de_calendario(&calendario, &todo, (primero, ultimo), ahora)
            .unwrap()
    });
    let escritas: i64 = dias.iter().map(|dia| dia.escritas).sum();
    assert_eq!(escritas, 3_652 * 500);

    let elegidos: Vec<Dia> = un_ano.0.hasta(un_ano.1).collect();
    let detalle = medir("detalle de un año", || {
        base.detalle_de_dias(&todo, &elegidos).unwrap()
    });
    assert_eq!(detalle.total.sesiones, 730);

    // Los datos de al lado de un calendario de un año, con las listas.
    calendario.datos = [Dato::Proyectos, Dato::Etiquetas, Dato::Plantillas]
        .map(|dato| DatoDeTramo { dato, campo: None })
        .to_vec();
    let totales = medir("datos de un año", || {
        base.totales_de_calendario(&calendario, &todo, un_ano)
            .unwrap()
    });
    assert_eq!(totales.proyectos[0].escritas, 365_000);

    // Las gráficas que más trabajo dan, con los cinco años.
    let fechas = Fechas {
        periodo: Periodo::Entre,
        desde: Some(primero),
        hasta: Some(ultimo),
    };
    let mut grafica = base.graficas().unwrap().remove(0).ficha;
    grafica.tipo = TipoGrafica::Ejes;
    grafica.medidas[0].calculo = Calculo::Suma;
    for (medida, agrupacion) in [
        (MedidaGrafica::Ritmo, Agrupacion::Hora),
        (MedidaGrafica::Escritas, Agrupacion::Dia),
        (MedidaGrafica::Escritas, Agrupacion::Etiqueta),
        (MedidaGrafica::Salidas, Agrupacion::Mes),
    ] {
        grafica.medidas[0].medida = medida;
        grafica.agrupacion = agrupacion;
        let serie = medir(&format!("{medida:?} por {agrupacion:?}"), || {
            base.serie_de_grafica(&grafica, &todo, &fechas, &[], ahora)
                .unwrap()
        });
        if medida == MedidaGrafica::Escritas {
            assert_eq!(serie.totales[0], Some(3_652.0 * 500.0));
        }
    }

    // Cuatro medidas a la vez, y las 3.652 sesiones que hay detrás de una sola barra.
    grafica.agrupacion = Agrupacion::Dia;
    grafica.medidas = [
        MedidaGrafica::Escritas,
        MedidaGrafica::Tiempo,
        MedidaGrafica::Ritmo,
        MedidaGrafica::Salidas,
    ]
    .map(|medida| MedidaDeGrafica {
        medida,
        ..grafica.medidas[0].clone()
    })
    .to_vec();
    medir("cuatro medidas por día", || {
        base.serie_de_grafica(&grafica, &todo, &fechas, &[], ahora)
            .unwrap()
    });
    grafica.agrupacion = Agrupacion::Proyecto;
    let elemento = medir("las sesiones de un proyecto", || {
        base.elemento_de_grafica(&grafica, &todo, &fechas, &[], Some("1"), ahora)
            .unwrap()
    });
    assert_eq!(elemento.sesiones.len(), 3_652);
}
