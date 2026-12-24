//! Lo único que el programa llega a saber de una tecla.

/// Clase de una tecla pulsada. No dice qué tecla era, solo de qué tipo.
///
/// Las teclas que no afectan al texto (la tilde antes de su vocal, Escape, guardar...)
/// no tienen clase: se descartan antes de llegar aquí.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClaseTecla {
    /// Una letra o un número: lo que convierte un tramo en palabra.
    Letra,
    /// Cualquier otro símbolo visible, como un guion o una coma.
    Signo,
    /// Espacio, Intro o tabulador.
    Separador,
    /// Retroceso: borra el carácter anterior.
    Retroceso,
    /// Ctrl + Retroceso: borra la palabra anterior.
    BorrarPalabra,
    /// Supr: borra el carácter siguiente.
    Suprimir,
    /// Ctrl + Supr: borra la palabra siguiente.
    SuprimirPalabra,
    /// Flechas, Inicio, Fin, deshacer, cortar... Deja de saberse qué hay antes del cursor.
    Movimiento,
}
