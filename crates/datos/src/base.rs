//! Abre la base de datos y la pone al día.

use std::fs;
use std::path::Path;

use rusqlite::Connection;

use crate::{copias, ErrorDatos, Resultado};

/// Cambios del esquema, en orden. La posición en la lista más uno es su número.
const MIGRACIONES: &[&str] = &[include_str!("../migraciones/001_inicial.sql")];

/// La base de datos abierta.
pub struct Base {
    pub(crate) conexion: Connection,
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
             PRAGMA foreign_keys = ON;",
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
            transaccion.pragma_update(None, "user_version", posicion as u32 + 1)?;
            transaccion.commit()?;
        }
        Ok(Self { conexion })
    }
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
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

    #[test]
    fn migrar_una_base_con_datos_deja_antes_una_copia() {
        let carpeta = Carpeta::nueva();
        let ruta = carpeta.0.join("datos.sqlite");
        let copias = carpeta.0.join("copias");
        drop(Base::abrir(&ruta, &copias).unwrap());

        let con_otra = [MIGRACIONES[0], "CREATE TABLE nueva (id INTEGER);"];
        let conexion = Connection::open(&ruta).unwrap();
        let base = Base::preparar(conexion, &con_otra, &copias).unwrap();
        base.conexion
            .execute("INSERT INTO nueva VALUES (1)", [])
            .unwrap();
        assert_eq!(fs::read_dir(&copias).unwrap().count(), 1);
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
