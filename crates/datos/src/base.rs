//! Abre la base de datos y la pone al día.

use std::fs;
use std::path::Path;

use nucleo::Marcas;
use rusqlite::Connection;

use crate::{copias, ErrorDatos, Resultado};

/// Cambios del esquema, en orden. La posición en la lista más uno es su número.
const MIGRACIONES: &[&str] = &[
    include_str!("../migraciones/001_inicial.sql"),
    include_str!("../migraciones/002_sesiones.sql"),
    include_str!("../migraciones/003_sonido_por_meta.sql"),
    include_str!("../migraciones/004_papelera_y_meta_principal.sql"),
    include_str!("../migraciones/005_efectos_por_ventana.sql"),
    include_str!("../migraciones/006_campos_y_ofuscacion.sql"),
    include_str!("../migraciones/007_etiquetas_por_proyecto.sql"),
    include_str!("../migraciones/008_plantillas_por_proyecto.sql"),
    include_str!("../migraciones/009_webs_y_lugar_del_widget.sql"),
    include_str!("../migraciones/010_objetivos.sql"),
    include_str!("../migraciones/011_dias_de_escritura.sql"),
    include_str!("../migraciones/012_dias_movidos.sql"),
    include_str!("../migraciones/013_procedencia_del_trabajo.sql"),
    include_str!("../migraciones/014_widgets_de_objetivos.sql"),
    include_str!("../migraciones/015_un_solo_widget.sql"),
    include_str!("../migraciones/016_calendario_en_el_widget.sql"),
    include_str!("../migraciones/017_datos_en_el_widget.sql"),
    include_str!("../migraciones/018_logros.sql"),
    include_str!("../migraciones/019_logros_de_serie.sql"),
    include_str!("../migraciones/020_panel.sql"),
    include_str!("../migraciones/021_tarjetas_del_panel.sql"),
    include_str!("../migraciones/022_graficas.sql"),
    include_str!("../migraciones/023_varias_medidas.sql"),
    include_str!("../migraciones/024_pizarra_del_widget.sql"),
    include_str!("../migraciones/025_adios_a_la_lista_del_widget.sql"),
];

/// La base de datos abierta.
pub struct Base {
    pub(crate) conexion: Connection,
    /// Las marcas que tiene que batir la sesión abierta, y cuál es. Solo las usa `series.rs`.
    pub(crate) marcas: Option<(i64, Option<Marcas>)>,
}

impl Base {
    /// Abre la base de datos, la crea si no existe y aplica las migraciones pendientes.
    ///
    /// Antes de migrar una base con datos deja una copia en `carpeta_copias`.
    pub fn abrir(ruta: &Path, carpeta_copias: &Path) -> Resultado<Self> {
        if let Some(carpeta) = ruta.parent() {
            fs::create_dir_all(carpeta)?;
        }
        Self::preparar(Connection::open(ruta)?, MIGRACIONES, carpeta_copias)
    }

    /// Configura la conexión y aplica las migraciones que falten.
    fn preparar(
        mut conexion: Connection,
        migraciones: &[&str],
        carpeta_copias: &Path,
    ) -> Resultado<Self> {
        // WAL y FULL: lo guardado sobrevive a un corte de luz.
        conexion.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;
             PRAGMA foreign_keys = OFF;",
        )?;

        let aplicadas: u32 = conexion.query_row("PRAGMA user_version", [], |fila| fila.get(0))?;
        // SQLite no maneja `usize`, el tipo con el que Rust cuenta los elementos.
        let aplicadas = aplicadas as usize;
        if aplicadas > migraciones.len() {
            return Err(ErrorDatos::NoValido(
                "Los datos son de una versión más nueva de la aplicación. Actualízala.",
            ));
        }
        if aplicadas > 0 && aplicadas < migraciones.len() {
            copias::copiar_antes_de_migrar(&conexion, carpeta_copias, aplicadas)?;
        }

        for (posicion, migracion) in migraciones.iter().enumerate().skip(aplicadas) {
            // Una transacción se aplica entera o nada: nunca queda una a medias.
            let transaccion = conexion.transaction()?;
            transaccion.execute_batch(migracion)?;
            comprobar_relaciones(&transaccion)?;
            transaccion.pragma_update(None, "user_version", posicion as u32 + 1)?;
            transaccion.commit()?;
        }
        conexion.pragma_update(None, "foreign_keys", true)?;
        Ok(Self {
            conexion,
            marcas: None,
        })
    }
}

/// Comprueba que una migración no ha dejado nada apuntando a algo que ya no existe.
///
/// Mientras se migra, SQLite no vigila esas relaciones: si lo hiciera, rehacer una tabla
/// borraría en cadena todo lo que depende de ella.
fn comprobar_relaciones(conexion: &Connection) -> Resultado<()> {
    let rotas = conexion.prepare("PRAGMA foreign_key_check")?.exists(())?;
    if rotas {
        return Err(ErrorDatos::NoValido(
            "No se han podido actualizar los datos: hay relaciones rotas.",
        ));
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::ajustes::Preferencias;
    use crate::graficas::{Calculo, Forma, MedidaGrafica, TipoGrafica};
    use crate::papelera::Tipo;
    use crate::plantillas::MetaPrincipal;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};

    /// Carpeta temporal que se borra sola al terminar la prueba.
    pub struct Carpeta(pub PathBuf);

    impl Carpeta {
        pub fn nueva() -> Self {
            static NUMERO: AtomicU32 = AtomicU32::new(0);
            let nombre = format!(
                "seguimiento-pruebas-{}-{}",
                std::process::id(),
                NUMERO.fetch_add(1, Ordering::Relaxed)
            );
            let ruta = std::env::temp_dir().join(nombre);
            fs::create_dir_all(&ruta).unwrap();
            Self(ruta)
        }
    }

    impl Drop for Carpeta {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// Base vacía en memoria, con el esquema al día.
    pub fn en_memoria() -> Base {
        let conexion = Connection::open_in_memory().unwrap();
        Base::preparar(conexion, MIGRACIONES, Path::new("sin-usar")).unwrap()
    }

    #[test]
    fn abrir_dos_veces_conserva_los_datos_y_no_repite_migraciones() {
        let carpeta = Carpeta::nueva();
        let ruta = carpeta.0.join("dentro").join("datos.sqlite");
        let copias = carpeta.0.join("copias");
        let base = Base::abrir(&ruta, &copias).unwrap();
        base.guardar_ajuste("prueba", "1").unwrap();
        drop(base);

        let base = Base::abrir(&ruta, &copias).unwrap();
        assert_eq!(base.ajuste("prueba").unwrap().as_deref(), Some("1"));
        assert!(!copias.exists(), "sin migrar no hace falta copia");
    }

    /// Lo que se ve de los datos: totales por proyecto, sesión y día.
    fn totales(conexion: &Connection) -> Vec<String> {
        let mut consulta = conexion
            .prepare(
                "SELECT 'sesion ' || id || ' ' || inicio || ' ' || coalesce(fin, '-') || ' '
                   || trabajado_s || ' ' || escritas || ' ' || borradas || ' ' || avance
                 FROM v_sesion
                 UNION ALL
                 SELECT 'dia ' || dia || ' ' || origen || ' ' || sum(escritas - borradas)
                 FROM registro_palabras GROUP BY dia, origen
                 UNION ALL
                 SELECT 'proyecto ' || nombre || ' ' || palabras_iniciales FROM proyecto",
            )
            .unwrap();
        let filas = consulta.query_map([], |fila| fila.get(0)).unwrap();
        filas.map(Result::unwrap).collect()
    }

    /// Una base de la versión 0.2.0, con sesiones, registros a mano y una aplicación.
    #[test]
    fn actualizar_desde_la_fase_1_conserva_todo_y_deja_una_copia() {
        let carpeta = Carpeta::nueva();
        let ruta = carpeta.0.join("datos.sqlite");
        let copias = carpeta.0.join("copias");
        let conexion = Connection::open(&ruta).unwrap();
        let antigua = Base::preparar(conexion, &MIGRACIONES[..1], &copias).unwrap();
        antigua
            .conexion
            .execute_batch(
                "INSERT INTO proyecto VALUES
                   (1, 'Novela', '#1f6f5c', 0, 100, '2026-12-20T10:00:00Z');
                 INSERT INTO aplicacion VALUES (1, 'Obsidian', 'Obsidian.exe', 'escritura');
                 INSERT INTO sesion (id, proyecto_id, estado, inicio, fin, dia_inicio,
                   dia_fin, ultima_senal) VALUES
                   (1, 1, 'finalizada', '2026-12-20T10:00:00Z', '2026-12-20T10:30:00Z',
                    '2026-12-20', '2026-12-20', '2026-12-20T10:30:00Z'),
                   (2, 1, 'activa', '2026-12-21T10:00:00Z', NULL,
                    '2026-12-21', NULL, '2026-12-21T10:05:00Z');
                 INSERT INTO sesion_aplicacion VALUES (1, 1), (2, 1);
                 INSERT INTO registro_palabras (proyecto_id, sesion_id, aplicacion_id,
                   momento, dia, escritas, borradas, origen) VALUES
                   (1, 1, 1, '2026-12-20T10:01:00Z', '2026-12-20', 1002, 2, 'teclado'),
                   (1, 2, 1, '2026-12-21T10:01:00Z', '2026-12-21', 40, 0, 'teclado'),
                   (1, NULL, NULL, '2026-12-19T11:00:00Z', '2026-12-19', 50, 0, 'manual');
                 INSERT INTO ajuste VALUES ('proyecto_actual', '1');",
            )
            .unwrap();
        let antes = totales(&antigua.conexion);
        assert_eq!(antes.len(), 6);
        drop(antigua);

        let base = Base::abrir(&ruta, &copias).unwrap();
        assert_eq!(totales(&base.conexion), antes);
        assert_eq!(base.proyectos().unwrap()[0].total, 1_190);
        assert_eq!(base.proyecto_actual().unwrap(), Some(1));
        assert_eq!(base.sesion_abierta().unwrap().unwrap().numero, 2);
        assert_eq!(base.historial(10).unwrap()[0].avance, 1_000);

        // La copia es la base de antes, entera
        let copia = fs::read_dir(&copias).unwrap().next().unwrap().unwrap();
        let copia = Connection::open(copia.path()).unwrap();
        assert_eq!(totales(&copia), antes);
        let esquema: u32 = copia
            .query_row("PRAGMA user_version", [], |fila| fila.get(0))
            .unwrap();
        assert_eq!(esquema, 1);
    }

    /// La 008 da a cada proyecto su copia de las plantillas generales.
    #[test]
    fn cada_proyecto_recibe_las_plantillas_que_habia() {
        let conexion = Connection::open_in_memory().unwrap();
        for migracion in &MIGRACIONES[..7] {
            conexion.execute_batch(migracion).unwrap();
        }
        conexion
            .execute_batch(
                "INSERT INTO proyecto (id, nombre, color, creado_en) VALUES
                   (1, 'Novela', '#1f6f5c', '2026-12-20T10:00:00Z'),
                   (2, 'Relatos', '#1f6f5c', '2026-12-20T10:00:00Z');
                 INSERT INTO aplicacion VALUES (1, 'Obsidian', 'Obsidian.exe', 'escritura');
                 INSERT INTO etiqueta (id, nombre) VALUES (1, 'borrador');
                 INSERT INTO plantilla (id, nombre, proyecto_id, meta_palabras, borrado_en) VALUES
                   (1, 'Mañanas', NULL, 500, NULL),
                   (2, 'Solo novela', 1, 200, NULL),
                   (3, 'Vieja', NULL, 100, '2026-12-20T10:00:00Z');
                 INSERT INTO plantilla_aplicacion VALUES (1, 1);
                 INSERT INTO plantilla_etiqueta VALUES (1, 1);
                 INSERT INTO ajuste VALUES ('proyecto_actual', '2'), ('plantilla_actual', '1');",
            )
            .unwrap();
        // Con las que vienen después, porque las plantillas se leen con todas sus columnas.
        for migracion in &MIGRACIONES[7..] {
            conexion.execute_batch(migracion).unwrap();
        }

        let base = Base {
            conexion,
            marcas: None,
        };
        let plantillas = base.plantillas().unwrap();
        let de = |proyecto: Option<i64>| -> Vec<&str> {
            plantillas
                .iter()
                .filter(|una| una.ficha.proyecto_id == proyecto)
                .map(|una| una.ficha.nombre.as_str())
                .collect()
        };
        assert_eq!(de(None), ["Mañanas"]);
        assert_eq!(de(Some(1)), ["Mañanas", "Solo novela"]);
        assert_eq!(de(Some(2)), ["Mañanas"]);
        // La copia es igual, y la que estaba elegida lo sigue estando en su proyecto.
        let elegida = base.plantilla_actual().unwrap();
        let copia = plantillas.iter().find(|una| Some(una.id) == elegida);
        let copia = copia.unwrap();
        assert_eq!(copia.origen_id, Some(1));
        assert_eq!(copia.ficha.proyecto_id, Some(2));
        assert_eq!(copia.ficha.opciones.meta_palabras, Some(500));
        assert_eq!(copia.ficha.opciones.aplicaciones, [1]);
        assert_eq!(copia.ficha.opciones.etiquetas, [1]);
    }

    /// La 018 rehace la columna de la meta principal para que admita «ninguna».
    #[test]
    fn la_meta_principal_que_habia_se_conserva() {
        let conexion = Connection::open_in_memory().unwrap();
        for migracion in &MIGRACIONES[..17] {
            conexion.execute_batch(migracion).unwrap();
        }
        conexion
            .execute_batch(
                "INSERT INTO proyecto (id, nombre, color, creado_en) VALUES
                   (1, 'Novela', '#1f6f5c', '2026-12-20T10:00:00Z');
                 INSERT INTO plantilla (id, nombre, meta_principal) VALUES
                   (1, 'Por palabras', 'palabras'), (2, 'Por tiempo', 'tiempo');
                 INSERT INTO sesion (id, proyecto_id, estado, inicio, dia_inicio, ultima_senal,
                   meta_principal) VALUES
                   (1, 1, 'activa', '2026-12-21T10:00:00Z', '2026-12-21', '2026-12-21T10:05:00Z',
                    'tiempo');",
            )
            .unwrap();
        conexion.execute_batch(MIGRACIONES[17]).unwrap();

        let base = Base {
            conexion,
            marcas: None,
        };
        let plantillas = base.plantillas().unwrap();
        let de = |id: i64| {
            let suya = plantillas.iter().find(|una| una.id == id).unwrap();
            suya.ficha.opciones.meta_principal
        };
        assert_eq!(de(1), MetaPrincipal::Palabras);
        assert_eq!(de(2), MetaPrincipal::Tiempo);
        let abierta = base.sesion_abierta().unwrap().unwrap();
        assert_eq!(abierta.opciones.meta_principal, MetaPrincipal::Tiempo);
    }

    /// La 019 rehace la tabla de los logros para que admita los de serie.
    #[test]
    fn los_logros_que_habia_se_conservan() {
        let conexion = Connection::open_in_memory().unwrap();
        for migracion in &MIGRACIONES[..18] {
            conexion.execute_batch(migracion).unwrap();
        }
        conexion
            .execute_batch(
                "INSERT INTO proyecto (id, nombre, color, creado_en) VALUES
                   (1, 'Novela', '#1f6f5c', '2026-12-20T10:00:00Z');
                 INSERT INTO objetivo (id, nombre, medida, periodo, desde, dias_semana,
                     minutos_sesion, formato)
                   VALUES (1, 'Acabar', 'avance', 'unico', '2026-12-01', '12345', 30, 'ambos');
                 INSERT INTO sesion (id, proyecto_id, estado, inicio, dia_inicio, ultima_senal)
                   VALUES (1, 1, 'activa', '2026-12-21T10:00:00Z', '2026-12-21',
                     '2026-12-21T10:05:00Z');
                 INSERT INTO logro (id, sesion_id, objetivo_id, tipo, valor, momento, periodo)
                   VALUES (4, 1, NULL, 'hito', 500, '2026-12-21T10:03:00Z', ''),
                          (7, 1, 1, 'objetivo_hoy', 400, '2026-12-21T10:04:00Z', '2026-12-21');",
            )
            .unwrap();
        let leer = |conexion: &Connection| -> Vec<(Option<i64>, String, f64, String)> {
            let orden = "SELECT objetivo_id, tipo, valor, momento FROM v_logro ORDER BY momento";
            let mut consulta = conexion.prepare(orden).unwrap();
            let filas = consulta.query_map([], |fila| {
                Ok((fila.get(0)?, fila.get(1)?, fila.get(2)?, fila.get(3)?))
            });
            filas.unwrap().map(Result::unwrap).collect()
        };
        let antes = leer(&conexion);
        assert_eq!(antes.len(), 2);
        conexion.execute_batch(MIGRACIONES[18]).unwrap();
        assert_eq!(leer(&conexion), antes);
    }

    /// La 012 deja los días de escritura que ya se habían puesto con el trabajo de uno solo.
    #[test]
    fn los_dias_de_escritura_que_habia_valen_por_uno() {
        let conexion = Connection::open_in_memory().unwrap();
        for migracion in &MIGRACIONES[..11] {
            conexion.execute_batch(migracion).unwrap();
        }
        conexion
            .execute_batch(
                "INSERT INTO objetivo (id, nombre, medida, periodo, desde, dias_semana,
                   minutos_sesion, formato)
                 VALUES (1, 'Acabar', 'avance', 'unico', '2026-12-01', '12345', 30, 'ambos');
                 INSERT INTO dia_escritura VALUES (1, '2026-12-26');",
            )
            .unwrap();
        conexion.execute_batch(MIGRACIONES[11]).unwrap();
        let guardado: (String, i64) = conexion
            .query_row("SELECT dia, jornadas FROM dia_escritura", [], |fila| {
                Ok((fila.get(0)?, fila.get(1)?))
            })
            .unwrap();
        assert_eq!(guardado, ("2026-12-26".into(), 1));
    }

    /// La 013 deduce de qué días libres viene el trabajo que ya se había juntado. El que no
    /// puede venir de ninguno es el que «Devolver» dejaba contado dos veces.
    #[test]
    fn el_trabajo_ya_juntado_viene_de_los_dias_libres_mas_cercanos() {
        let conexion = Connection::open_in_memory().unwrap();
        for migracion in &MIGRACIONES[..12] {
            conexion.execute_batch(migracion).unwrap();
        }
        conexion
            .execute_batch(
                "INSERT INTO objetivo (id, nombre, medida, periodo, desde, dias_semana,
                   minutos_sesion, formato)
                 VALUES (1, 'A', 'avance', 'unico', '2026-12-01', '1234567', 30, 'ambos'),
                        (2, 'B', 'avance', 'unico', '2026-12-01', '12345', 30, 'ambos');
                 INSERT INTO dia_libre (objetivo_id, dia) VALUES
                   (1, '2026-12-29'), (2, '2026-12-29'), (2, '2026-12-30'), (NULL, '2026-12-28');
                 INSERT INTO dia_escritura VALUES
                   (1, '2026-12-31', 3), (2, '2026-12-31', 2), (2, '2026-12-26', 1);",
            )
            .unwrap();
        conexion.execute_batch(MIGRACIONES[12]).unwrap();
        let leer = |consulta: &str| -> Vec<(i64, String, i64)> {
            let mut consulta = conexion.prepare(consulta).unwrap();
            let filas =
                consulta.query_map([], |fila| Ok((fila.get(0)?, fila.get(1)?, fila.get(2)?)));
            filas.unwrap().map(Result::unwrap).collect()
        };
        assert_eq!(
            leer("SELECT objetivo_id, de || ' ' || a, jornadas FROM objetivo_jornada ORDER BY 1"),
            [
                (1, "2026-12-29 2026-12-31".into(), 1),
                (2, "2026-12-30 2026-12-31".into(), 1)
            ]
        );
        assert_eq!(
            leer("SELECT objetivo_id, dia, jornadas FROM dia_escritura ORDER BY 1, 2"),
            [
                (1, "2026-12-31".into(), 2),
                (2, "2026-12-26".into(), 1),
                (2, "2026-12-31".into(), 2)
            ]
        );
    }

    /// La 014 pasa la chincheta de los ajustes al widget de la sesión.
    #[test]
    fn la_chincheta_que_habia_sigue_puesta() {
        for (ajuste, esperado) in [(Some("1"), true), (Some("0"), false), (None, false)] {
            let conexion = Connection::open_in_memory().unwrap();
            for migracion in &MIGRACIONES[..13] {
                conexion.execute_batch(migracion).unwrap();
            }
            if let Some(valor) = ajuste {
                conexion
                    .execute("INSERT INTO ajuste VALUES ('widget_fijado', ?1)", [valor])
                    .unwrap();
            }
            conexion.execute_batch(MIGRACIONES[13]).unwrap();
            let (fijado, quedan): (bool, i64) = conexion
                .query_row(
                    "SELECT fijado, (SELECT count(*) FROM ajuste WHERE clave = 'widget_fijado')
                     FROM widget WHERE tipo = 'sesion'",
                    [],
                    |fila| Ok((fila.get(0)?, fila.get(1)?)),
                )
                .unwrap();
            assert_eq!((fijado, quedan), (esperado, 0));
        }
    }

    /// La 015 deja un solo widget, con los objetivos que enseñaban los demás.
    #[test]
    fn los_objetivos_de_los_widgets_que_habia_pasan_al_unico() {
        /// Qué objetivo enseñaba cada widget y los que quedan, por orden.
        type Caso = (&'static [(i64, i64)], &'static [i64]);
        // El 4 está archivado: solo sigue si ya se había elegido.
        let casos: [Caso; 3] = [
            (&[(2, 3), (2, 2), (3, 1), (3, 2)], &[2, 3, 1]),
            (&[(3, 4)], &[4]),
            (&[], &[1, 2, 3]),
        ];
        for (elegidos, esperado) in casos {
            let conexion = Connection::open_in_memory().unwrap();
            // Como al actualizar de verdad: borrar un widget no borra solo su lista.
            conexion.execute_batch("PRAGMA foreign_keys = OFF").unwrap();
            for migracion in &MIGRACIONES[..14] {
                conexion.execute_batch(migracion).unwrap();
            }
            conexion
                .execute_batch("INSERT INTO widget (tipo) VALUES ('objetivos'), ('objetivos')")
                .unwrap();
            for id in 1..=4 {
                conexion
                    .execute(
                        "INSERT INTO objetivo (id, nombre, medida, periodo, desde, dias_semana,
                           minutos_sesion, formato, archivado)
                         VALUES (?1, 'Uno', 'avance', 'diario', '2026-12-01', '12345', 30,
                           'ambos', ?1 = 4)",
                        [id],
                    )
                    .unwrap();
            }
            for (widget, objetivo) in elegidos {
                conexion
                    .execute(
                        "INSERT INTO widget_objetivo VALUES (?1, ?2)",
                        [widget, objetivo],
                    )
                    .unwrap();
            }

            conexion.execute_batch(MIGRACIONES[14]).unwrap();
            // La 016 añade el calendario, sin ponerlo ni tocar los objetivos.
            conexion.execute_batch(MIGRACIONES[15]).unwrap();
            // Y la 017 deja a cada objetivo con los datos que ya enseñaba.
            conexion.execute_batch(MIGRACIONES[16]).unwrap();
            comprobar_relaciones(&conexion).unwrap();
            let leer = |consulta: &str| -> Vec<i64> {
                let mut consulta = conexion.prepare(consulta).unwrap();
                let filas = consulta.query_map([], |fila| fila.get(0)).unwrap();
                filas.map(Result::unwrap).collect()
            };
            assert_eq!(
                leer("SELECT id FROM widget WHERE orden_calendario IS NULL"),
                [1]
            );
            let quedan = leer("SELECT objetivo_id FROM widget_objetivo ORDER BY orden");
            assert_eq!(quedan, esperado);
            assert_eq!(leer("SELECT id FROM objetivo").len(), 4);
            let con_datos = leer(
                "SELECT objetivo_id FROM objetivo_dato_widget GROUP BY objetivo_id HAVING count(*) = 2",
            );
            assert_eq!(con_datos.len(), 4);
        }
    }

    /// La 024 pasa lo que enseñaba el widget a dos pestañas, sin cambiar el orden.
    #[test]
    fn lo_que_habia_en_el_widget_pasa_a_la_pizarra() {
        let conexion = Connection::open_in_memory().unwrap();
        conexion.execute_batch("PRAGMA foreign_keys = OFF").unwrap();
        for migracion in &MIGRACIONES[..23] {
            conexion.execute_batch(migracion).unwrap();
        }
        // El 2, el calendario, el 3 y el 1. El 3 está archivado, pero conserva su sitio.
        conexion
            .execute_batch(
                "INSERT INTO objetivo (id, nombre, medida, periodo, desde, dias_semana,
                   minutos_sesion, formato, archivado)
                 SELECT value, 'Uno', 'avance', 'diario', '2026-12-01', '12345', 30, 'ambos',
                   value = 3
                 FROM json_each('[1, 2, 3]');
                 INSERT INTO widget_objetivo (widget_id, objetivo_id, orden)
                   VALUES (1, 1, 4), (1, 2, 1), (1, 3, 3);
                 UPDATE widget SET orden_calendario = 2, fijado = 1, cuadro = 'abajo';",
            )
            .unwrap();
        conexion.execute_batch(MIGRACIONES[23]).unwrap();
        comprobar_relaciones(&conexion).unwrap();

        let mut consulta = conexion
            .prepare(
                "SELECT p.nombre, w.tipo, w.objetivo_id FROM widget_pagina p
                 JOIN widget_grupo g ON g.pagina_id = p.id JOIN widget_panel w ON w.grupo_id = g.id
                 ORDER BY p.orden, g.columna, g.orden, w.orden",
            )
            .unwrap();
        let filas = consulta
            .query_map([], |fila| Ok((fila.get(0)?, fila.get(1)?, fila.get(2)?)))
            .unwrap();
        let quedan: Vec<(String, String, Option<i64>)> = filas.map(Result::unwrap).collect();
        let esperado = [
            ("Objetivos", "objetivo", Some(2)),
            ("Objetivos", "calendario", None),
            ("Objetivos", "objetivo", Some(3)),
            ("Objetivos", "objetivo", Some(1)),
            ("Sesión", "sesion", None),
        ];
        assert_eq!(
            quedan,
            esperado.map(|(pagina, tipo, id)| (pagina.to_string(), tipo.to_string(), id))
        );
        // Dónde aparece y la chincheta no cambian.
        let sitio: (String, bool, i64) = conexion
            .query_row("SELECT cuadro, fijado, ancho FROM widget", [], |fila| {
                Ok((fila.get(0)?, fila.get(1)?, fila.get(2)?))
            })
            .unwrap();
        assert_eq!(sitio, ("abajo".into(), true, 280));
    }

    /// La 007 rehace la tabla de etiquetas: las que ya estaban puestas tienen que seguir.
    #[test]
    fn las_etiquetas_siguen_puestas_al_hacerlas_por_proyecto() {
        let conexion = Connection::open_in_memory().unwrap();
        // En memoria no hay de qué hacer copia: se migra a mano hasta la 006.
        for migracion in &MIGRACIONES[..6] {
            conexion.execute_batch(migracion).unwrap();
        }
        conexion
            .execute_batch(
                "INSERT INTO proyecto (id, nombre, color, creado_en)
                   VALUES (1, 'Novela', '#1f6f5c', '2026-12-20T10:00:00Z');
                 INSERT INTO sesion (id, proyecto_id, estado, inicio, fin, dia_inicio, dia_fin,
                   ultima_senal) VALUES (1, 1, 'finalizada', '2026-12-20T10:00:00Z',
                   '2026-12-20T10:30:00Z', '2026-12-20', '2026-12-20', '2026-12-20T10:30:00Z');
                 INSERT INTO plantilla (id, nombre) VALUES (1, 'Mañanas');
                 INSERT INTO campo (id, proyecto_id, nombre) VALUES (1, 1, 'Páginas');
                 INSERT INTO etiqueta (id, nombre, borrado_en) VALUES (4, 'borrador', NULL),
                   (9, 'esquema', '2026-12-20T10:00:00Z');
                 INSERT INTO proyecto_etiqueta VALUES (1, 4), (1, 9);
                 INSERT INTO sesion_etiqueta VALUES (1, 4), (1, 9);
                 INSERT INTO plantilla_etiqueta VALUES (1, 4);
                 INSERT INTO campo_etiqueta VALUES (1, 4);",
            )
            .unwrap();
        let puestas = |conexion: &Connection| -> i64 {
            conexion
                .query_row(
                    "SELECT (SELECT count(*) FROM proyecto_etiqueta)
                       + (SELECT count(*) FROM sesion_etiqueta)
                       + (SELECT count(*) FROM plantilla_etiqueta)
                       + (SELECT count(*) FROM campo_etiqueta)",
                    [],
                    |fila| fila.get(0),
                )
                .unwrap()
        };
        conexion.pragma_update(None, "foreign_keys", false).unwrap();
        conexion.execute_batch(MIGRACIONES[6]).unwrap();
        comprobar_relaciones(&conexion).unwrap();
        assert_eq!(puestas(&conexion), 6);
        // Lo que sigue usa las tablas de ahora.
        for migracion in &MIGRACIONES[7..] {
            conexion.execute_batch(migracion).unwrap();
        }
        conexion.pragma_update(None, "foreign_keys", true).unwrap();

        let mut base = Base {
            conexion,
            marcas: None,
        };
        let etiquetas = base.etiquetas().unwrap();
        assert_eq!((etiquetas[0].id, etiquetas[0].proyecto_id), (4, None));
        base.recuperar(Tipo::Etiqueta, 9).unwrap();
        assert_eq!(base.proyectos().unwrap()[0].etiquetas, [4, 9]);
        // Y la tabla nueva vuelve a estar vigilada: eliminar una quita también dónde estaba.
        base.borrar(Tipo::Etiqueta, 4, 0).unwrap();
        base.eliminar(Tipo::Etiqueta, 4).unwrap();
        assert_eq!(puestas(&base.conexion), 2);
    }

    /// La 023 pasa las medidas a su tabla: las gráficas que había se tienen que ver igual.
    #[test]
    fn las_graficas_de_una_medida_siguen_igual() {
        let conexion = Connection::open_in_memory().unwrap();
        conexion.execute_batch("PRAGMA foreign_keys = OFF").unwrap();
        for migracion in &MIGRACIONES[..22] {
            conexion.execute_batch(migracion).unwrap();
        }
        conexion
            .execute_batch(
                "INSERT INTO etiqueta (id, nombre) VALUES (7, 'noche');
                 INSERT INTO grafica (id, nombre, color, tipo, medida, agrupacion, calculo, ancho,
                   alto, orden) VALUES (9, 'Mía', '#aa3355', 'area', 'avance', 'mes', 'acumulado',
                   3, 2, 1);
                 INSERT INTO grafica_etiqueta VALUES (9, 7);
                 UPDATE grafica SET orden = orden + 1 WHERE id < 9;",
            )
            .unwrap();
        conexion.execute_batch(MIGRACIONES[22]).unwrap();
        comprobar_relaciones(&conexion).unwrap();
        conexion.pragma_update(None, "foreign_keys", true).unwrap();
        let base = Base {
            conexion,
            marcas: None,
        };
        let graficas = base.graficas().unwrap();
        // Iba la primera, y sigue delante de las demás gráficas y detrás de los calendarios.
        let mia = &graficas[0];
        assert_eq!((mia.id, graficas.len()), (9, 5));
        assert!(mia.orden > base.calendarios().unwrap()[1].orden);
        assert_eq!((mia.ficha.ancho, mia.ficha.alto), (3, 2));
        assert_eq!(mia.ficha.tipo, TipoGrafica::Ejes);
        assert_eq!(mia.ficha.filtros.etiquetas, [7]);
        let suya = &mia.ficha.medidas[0];
        assert_eq!(suya.forma, Forma::Area);
        assert_eq!(suya.medida, MedidaGrafica::Avance);
        assert_eq!(suya.calculo, Calculo::Acumulado);
        assert_eq!(suya.color.as_deref(), Some("#aa3355"));
        let cifra = graficas.iter().find(|una| una.id == 4).unwrap();
        assert_eq!(cifra.ficha.tipo, TipoGrafica::Cifra);
    }

    /// La plantilla de una 0.3.0 de prueba suena igual en las dos metas al actualizar.
    #[test]
    fn el_sonido_de_antes_pasa_a_las_dos_metas() {
        let carpeta = Carpeta::nueva();
        let ruta = carpeta.0.join("datos.sqlite");
        let copias = carpeta.0.join("copias");
        let conexion = Connection::open(&ruta).unwrap();
        let antigua = Base::preparar(conexion, &MIGRACIONES[..2], &copias).unwrap();
        antigua
            .conexion
            .execute_batch("INSERT INTO plantilla (nombre, sonido) VALUES ('Mañanas', 'Ring02')")
            .unwrap();
        drop(antigua);

        let base = Base::abrir(&ruta, &copias).unwrap();
        let opciones = &base.plantillas().unwrap()[0].ficha.opciones;
        assert_eq!(opciones.sonido.as_deref(), Some("Ring02"));
        assert_eq!(opciones.sonido_palabras.as_deref(), Some("Ring02"));
    }

    #[test]
    fn el_sonido_de_antes_pasa_a_las_dos_ventanas() {
        let carpeta = Carpeta::nueva();
        let ruta = carpeta.0.join("datos.sqlite");
        let copias = carpeta.0.join("copias");
        let conexion = Connection::open(&ruta).unwrap();
        let antigua = Base::preparar(conexion, &MIGRACIONES[..4], &copias).unwrap();
        antigua.guardar_ajuste("volumen", "35").unwrap();
        antigua.guardar_ajuste("sonido_botones", "1").unwrap();
        antigua.guardar_ajuste("sonido_premios", "0").unwrap();
        drop(antigua);

        let preferencias = Base::abrir(&ruta, &copias).unwrap().preferencias().unwrap();
        let esperadas = Preferencias {
            volumen_principal: 35,
            volumen_widget: 35,
            botones_principal: true,
            botones_widget: true,
            premios_principal: false,
            premios_widget: false,
            ..Preferencias::default()
        };
        assert_eq!(preferencias, esperadas);
    }

    #[test]
    fn una_migracion_que_falla_no_deja_nada_a_medias() {
        let carpeta = Carpeta::nueva();
        let ruta = carpeta.0.join("datos.sqlite");
        let mala = ["CREATE TABLE una (id INTEGER); ESTO NO ES SQL;"];
        let conexion = Connection::open(&ruta).unwrap();
        assert!(Base::preparar(conexion, &mala, &carpeta.0).is_err());

        let conexion = Connection::open(&ruta).unwrap();
        let tablas: u32 = conexion
            .query_row("SELECT count(*) FROM sqlite_master", [], |fila| fila.get(0))
            .unwrap();
        assert_eq!(tablas, 0);
    }

    #[test]
    fn no_abre_datos_de_una_version_mas_nueva() {
        let conexion = Connection::open_in_memory().unwrap();
        conexion.pragma_update(None, "user_version", 99).unwrap();
        assert!(Base::preparar(conexion, MIGRACIONES, Path::new("sin-usar")).is_err());
    }
}
