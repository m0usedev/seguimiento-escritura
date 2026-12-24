//! Lo único que el programa llega a saber de una tecla.

/// Clase de una tecla pulsada. No dice qué tecla era, solo de qué tipo.
///
/// Las teclas que no cambian el texto (flechas, atajos, la tilde antes de su vocal...)
/// no tienen clase: se descartan antes de llegar aquí.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClaseTecla {
    /// Una letra o un número: lo que convierte un tramo en palabra.
    Letra,
    /// Cualquier otro símbolo visible, como un guion o una coma.
    Signo,
    /// Espacio, Intro o tabulador.
    Separador,
    /// Retroceso: borra un carácter.
    Retroceso,
    /// Ctrl + Retroceso: borra la palabra entera.
    BorrarPalabra,
}
