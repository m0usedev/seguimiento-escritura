//! Los errores de la base de datos.

use std::fmt;

/// Lo que puede salir mal.
#[derive(Debug)]
pub enum ErrorDatos {
    /// Los datos no son válidos. El texto está pensado para el usuario.
    NoValido(&'static str),
    /// Lo mismo, con nombres dentro que solo se saben en ese momento.
    Explicado(String),
    /// Ha fallado SQLite.
    Sql(rusqlite::Error),
    /// Ha fallado un archivo o una carpeta.
    Archivo(std::io::Error),
}

/// Atajo para no repetir el tipo de error en cada función.
pub type Resultado<T> = Result<T, ErrorDatos>;

impl fmt::Display for ErrorDatos {
    fn fmt(&self, salida: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoValido(motivo) => write!(salida, "{motivo}"),
            Self::Explicado(motivo) => write!(salida, "{motivo}"),
            Self::Sql(error) => write!(salida, "Error de la base de datos: {error}"),
            Self::Archivo(error) => write!(salida, "Error al acceder al archivo: {error}"),
        }
    }
}

impl std::error::Error for ErrorDatos {}

// Estas conversiones permiten usar `?` con los errores de SQLite y de archivos.
impl From<rusqlite::Error> for ErrorDatos {
    fn from(error: rusqlite::Error) -> Self {
        Self::Sql(error)
    }
}

impl From<std::io::Error> for ErrorDatos {
    fn from(error: std::io::Error) -> Self {
        Self::Archivo(error)
    }
}

/// Cambia el error de nombre repetido de SQLite por un mensaje que se entienda.
pub(crate) fn si_se_repite(error: rusqlite::Error, motivo: &'static str) -> ErrorDatos {
    let repetido = error.sqlite_error().is_some_and(|detalle| {
        detalle.extended_code.get() == rusqlite::ffi::SQLITE_CONSTRAINT_UNIQUE
    });
    if repetido {
        ErrorDatos::NoValido(motivo)
    } else {
        ErrorDatos::Sql(error)
    }
}
