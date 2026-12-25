//! Copias de seguridad: una al día y las 30 últimas.

use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::Connection;

use crate::{Base, Resultado};

/// Cuántas copias diarias se conservan.
const COPIAS_MAXIMAS: usize = 30;

const PREFIJO: &str = "seguimiento-";
const EXTENSION: &str = ".sqlite";

impl Base {
    /// Hace la copia de hoy si aún no existe. Devuelve si la ha hecho.
    pub fn copia_diaria(&self, carpeta: &Path, ahora: i64) -> Resultado<bool> {
        if self.ruta_de_hoy(carpeta, ahora)?.exists() {
            return Ok(false);
        }
        self.copiar_ahora(carpeta, ahora)?;
        Ok(true)
    }

    /// Hace la copia de hoy, sustituye la que hubiera y quita las más antiguas.
    pub fn copiar_ahora(&self, carpeta: &Path, ahora: i64) -> Resultado<PathBuf> {
        let ruta = self.ruta_de_hoy(carpeta, ahora)?;
        copiar(&self.conexion, &ruta)?;
        borrar_antiguas(carpeta)?;
        Ok(ruta)
    }

    /// Ruta de la copia de hoy, como «seguimiento-2026-12-24.sqlite».
    fn ruta_de_hoy(&self, carpeta: &Path, ahora: i64) -> Resultado<PathBuf> {
        let dia: String = self.conexion.query_row(
            "SELECT date(?1, 'unixepoch', 'localtime')",
            [ahora],
            |fila| fila.get(0),
        )?;
        Ok(carpeta.join(format!("{PREFIJO}{dia}{EXTENSION}")))
    }
}

/// Fecha de la última copia diaria de una carpeta, como «2026-12-24».
pub fn ultima(carpeta: &Path) -> Resultado<Option<String>> {
    Ok(diarias(carpeta)?.pop().map(|(dia, _)| dia))
}

/// Copia previa a una migración. No cuenta para el límite ni se borra sola.
pub(crate) fn copiar_antes_de_migrar(
    conexion: &Connection,
    carpeta: &Path,
    version: usize,
) -> Resultado<()> {
    let nombre = format!("antes-de-actualizar-esquema-{version}{EXTENSION}");
    copiar(conexion, &carpeta.join(nombre))
}

/// Copia la base entera en `destino`, aunque se esté usando.
fn copiar(conexion: &Connection, destino: &Path) -> Resultado<()> {
    if let Some(carpeta) = destino.parent() {
        fs::create_dir_all(carpeta)?;
    }
    // Se escribe aparte y se cambia el nombre al final: si algo falla a mitad, la copia
    // anterior sigue intacta.
    let provisional = destino.with_extension("parcial");
    if provisional.exists() {
        fs::remove_file(&provisional)?;
    }
    conexion.execute("VACUUM INTO ?1", [provisional.to_string_lossy()])?;
    fs::rename(&provisional, destino)?;
    Ok(())
}

/// Quita las copias diarias más antiguas. No toca ningún otro archivo de la carpeta.
fn borrar_antiguas(carpeta: &Path) -> Resultado<()> {
    let copias = diarias(carpeta)?;
    let sobran = copias.len().saturating_sub(COPIAS_MAXIMAS);
    for (_, ruta) in &copias[..sobran] {
        fs::remove_file(ruta)?;
    }
    Ok(())
}

/// Las copias diarias de una carpeta, con su día, de la más antigua a la más nueva.
fn diarias(carpeta: &Path) -> Resultado<Vec<(String, PathBuf)>> {
    if !carpeta.exists() {
        return Ok(Vec::new());
    }
    let mut copias = Vec::new();
    for entrada in fs::read_dir(carpeta)? {
        let entrada = entrada?;
        let nombre = entrada.file_name().to_string_lossy().into_owned();
        if let Some(dia) = dia_de_la_copia(&nombre) {
            copias.push((dia.to_string(), entrada.path()));
        }
    }
    // Escritas como año-mes-día, el orden alfabético es el de las fechas.
    copias.sort();
    Ok(copias)
}

/// Saca el día del nombre de una copia. `None` si el archivo no es una copia nuestra.
fn dia_de_la_copia(nombre: &str) -> Option<&str> {
    let dia = nombre.strip_prefix(PREFIJO)?.strip_suffix(EXTENSION)?;
    let bien_escrito = dia.len() == 10
        && dia
            .bytes()
            .enumerate()
            .all(|(posicion, letra)| match posicion {
                4 | 7 => letra == b'-',
                _ => letra.is_ascii_digit(),
            });
    bien_escrito.then_some(dia)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::{en_memoria, Carpeta};
    use crate::proyectos::pruebas::ficha;

    const DIA: i64 = 86_400;
    const MEDIODIA: i64 = 1_798_113_600;

    #[test]
    fn hace_una_al_dia_y_se_puede_abrir() {
        let carpeta = Carpeta::nueva();
        let mut base = en_memoria();
        base.crear_proyecto(&ficha("Novela", 70), 0).unwrap();
        assert!(base.copia_diaria(&carpeta.0, MEDIODIA).unwrap());
        assert!(!base.copia_diaria(&carpeta.0, MEDIODIA + 60).unwrap());
        assert_eq!(ultima(&carpeta.0).unwrap().as_deref(), Some("2026-12-24"));

        let copia = carpeta.0.join("seguimiento-2026-12-24.sqlite");
        let copia = Base::abrir(&copia, &carpeta.0).unwrap();
        assert_eq!(copia.proyectos().unwrap()[0].total, 70);
    }

    #[test]
    fn copiar_ahora_sustituye_la_de_hoy() {
        let carpeta = Carpeta::nueva();
        let mut base = en_memoria();
        base.copiar_ahora(&carpeta.0, MEDIODIA).unwrap();
        base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let ruta = base.copiar_ahora(&carpeta.0, MEDIODIA).unwrap();
        assert_eq!(fs::read_dir(&carpeta.0).unwrap().count(), 1);
        let copia = Base::abrir(&ruta, &carpeta.0).unwrap();
        assert_eq!(copia.proyectos().unwrap().len(), 1);
    }

    #[test]
    fn conserva_treinta_y_no_toca_otros_archivos() {
        let carpeta = Carpeta::nueva();
        let ajenos = ["novela.docx", "seguimiento-notas.sqlite", "datos.sqlite"];
        for ajeno in ajenos {
            fs::write(carpeta.0.join(ajeno), "mío").unwrap();
        }
        let base = en_memoria();
        for dia in 0..33 {
            base.copia_diaria(&carpeta.0, MEDIODIA + dia * DIA).unwrap();
        }
        let copias = diarias(&carpeta.0).unwrap();
        assert_eq!(copias.len(), COPIAS_MAXIMAS);
        assert_eq!(copias[0].0, "2026-12-27");
        for ajeno in ajenos {
            assert!(carpeta.0.join(ajeno).exists(), "{ajeno}");
        }
    }
}
