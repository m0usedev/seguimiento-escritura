//! Dónde se pone un widget: cuentas con rectángulos, sin saber nada de ventanas.
//!
//! Todo va en píxeles de la pantalla. El principio de una pantalla puede ser negativo, si
//! está a la izquierda o encima de la principal.

/// Un trozo de pantalla.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Rectangulo {
    pub x: i32,
    pub y: i32,
    pub ancho: i32,
    pub alto: i32,
}

/// A qué parte se arrima, a lo ancho o a lo alto.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lado {
    /// La izquierda o arriba.
    Principio,
    Centro,
    /// La derecha o abajo.
    Final,
}

impl Rectangulo {
    /// Dónde queda la esquina de algo que mide `tamano` al arrimarlo a un lado, dejando
    /// `margen` hasta el borde.
    pub fn arrimar(&self, tamano: (i32, i32), margen: i32, lados: (Lado, Lado)) -> (i32, i32) {
        let a_lo_largo = |principio: i32, largo: i32, mide: i32, lado: Lado| match lado {
            Lado::Principio => principio + margen,
            Lado::Centro => principio + (largo - mide) / 2,
            Lado::Final => principio + largo - mide - margen,
        };
        let esquina = (
            a_lo_largo(self.x, self.ancho, tamano.0, lados.0),
            a_lo_largo(self.y, self.alto, tamano.1, lados.1),
        );
        self.meter(tamano, esquina)
    }

    /// Mueve algo lo justo para que se vea entero. Si no cabe, se ve su principio.
    pub fn meter(&self, tamano: (i32, i32), esquina: (i32, i32)) -> (i32, i32) {
        let a_lo_largo = |principio: i32, largo: i32, mide: i32, donde: i32| {
            // Primero el final y después el principio: si no cabe, gana el principio.
            donde.min(principio + largo - mide).max(principio)
        };
        (
            a_lo_largo(self.x, self.ancho, tamano.0, esquina.0),
            a_lo_largo(self.y, self.alto, tamano.1, esquina.1),
        )
    }

    /// Si un punto está dentro.
    pub fn contiene(&self, (x, y): (i32, i32)) -> bool {
        (self.x..self.x + self.ancho).contains(&x) && (self.y..self.y + self.alto).contains(&y)
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use Lado::{Centro, Final, Principio};

    /// Una pantalla a la izquierda de la principal.
    const PANTALLA: Rectangulo = Rectangulo {
        x: -1000,
        y: 200,
        ancho: 1000,
        alto: 800,
    };

    #[test]
    fn se_arrima_a_cada_cuadro() {
        let en = |lados| PANTALLA.arrimar((200, 100), 40, lados);
        assert_eq!(en((Principio, Principio)), (-960, 240));
        assert_eq!(en((Centro, Principio)), (-600, 240));
        assert_eq!(en((Final, Centro)), (-240, 550));
        assert_eq!(en((Final, Final)), (-240, 860));
    }

    #[test]
    fn lo_que_se_sale_vuelve_a_entrar() {
        let meter = |esquina| PANTALLA.meter((200, 100), esquina);
        assert_eq!(meter((-500, 500)), (-500, 500));
        assert_eq!(meter((-50, 5000)), (-200, 900));
        assert_eq!(meter((-3000, 0)), (-1000, 200));
        // Algo más grande que la pantalla
        assert_eq!(PANTALLA.meter((2000, 100), (0, 300)), (-1000, 300));
    }

    #[test]
    fn sabe_que_puntos_son_suyos() {
        assert!(PANTALLA.contiene((-1000, 200)));
        assert!(!PANTALLA.contiene((0, 200)));
        assert!(!PANTALLA.contiene((-500, 1000)));
    }
}
