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

    /// Dónde quedan las esquinas de varias cosas que van al mismo sitio: una encima de otra,
    /// separadas por `hueco` y dejando `margen` hasta el borde. Las primeras son las más
    /// cercanas a él. Las que no caben siguen en otra columna, hacia dentro de la pantalla.
    pub fn apilar(
        &self,
        tamanos: &[(i32, i32)],
        (margen, hueco): (i32, i32),
        lados: (Lado, Lado),
    ) -> Vec<(i32, i32)> {
        let columnas = repartir_en_columnas(tamanos, self.alto - 2 * margen, hueco);
        // El conjunto se arrima como si fuera una sola cosa, y también cada columna.
        let anchos: Vec<i32> = columnas.iter().map(|columna| ancho_de(columna)).collect();
        let total = largo_de(&anchos, hueco);
        let principio = self.arrimar((total, 0), margen, lados).0;
        let izquierdas = repartir(&anchos, principio, total, hueco, lados.0);

        let mut esquinas = Vec::with_capacity(tamanos.len());
        for ((columna, izquierda), ancho) in columnas.iter().zip(izquierdas).zip(anchos) {
            let altos: Vec<i32> = columna.iter().map(|tamano| tamano.1).collect();
            let alto = largo_de(&altos, hueco);
            let arriba = self.arrimar((0, alto), margen, lados).1;
            let arribas = repartir(&altos, arriba, alto, hueco, lados.1);
            for (tamano, y) in columna.iter().zip(arribas) {
                let x = match lados.0 {
                    Lado::Principio => izquierda,
                    Lado::Centro => izquierda + (ancho - tamano.0) / 2,
                    Lado::Final => izquierda + ancho - tamano.0,
                };
                esquinas.push(self.meter(*tamano, (x, y)));
            }
        }
        esquinas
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

/// Parte la lista en columnas que no pasen de `alto`. Cada una lleva al menos una cosa,
/// aunque no quepa.
fn repartir_en_columnas(tamanos: &[(i32, i32)], alto: i32, hueco: i32) -> Vec<Vec<(i32, i32)>> {
    let mut columnas: Vec<Vec<(i32, i32)>> = Vec::new();
    let mut ocupado = 0;
    for tamano in tamanos {
        let con_este = ocupado + hueco + tamano.1;
        match columnas.last_mut() {
            Some(columna) if con_este <= alto => {
                columna.push(*tamano);
                ocupado = con_este;
            }
            _ => {
                columnas.push(vec![*tamano]);
                ocupado = tamano.1;
            }
        }
    }
    columnas
}

fn ancho_de(columna: &[(i32, i32)]) -> i32 {
    columna.iter().map(|tamano| tamano.0).max().unwrap_or(0)
}

/// Lo que ocupan varias cosas en fila, con su separación.
fn largo_de(medidas: &[i32], hueco: i32) -> i32 {
    medidas.iter().sum::<i32>() + hueco * (medidas.len() as i32 - 1).max(0)
}

/// Dónde empieza cada una de varias cosas en fila que ocupan `total` desde `principio`. Si se
/// arriman al final, la primera es la última de la fila.
fn repartir(medidas: &[i32], principio: i32, total: i32, hueco: i32, lado: Lado) -> Vec<i32> {
    let mut gastado = 0;
    medidas
        .iter()
        .map(|mide| {
            let antes = gastado;
            gastado += mide + hueco;
            match lado {
                Lado::Final => principio + total - antes - mide,
                _ => principio + antes,
            }
        })
        .collect()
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
    fn uno_solo_queda_igual_que_al_arrimarlo() {
        for ancho in [Principio, Centro, Final] {
            for alto in [Principio, Centro, Final] {
                let solo = PANTALLA.apilar(&[(200, 100)], (40, 10), (ancho, alto));
                let arrimado = PANTALLA.arrimar((200, 100), 40, (ancho, alto));
                assert_eq!(solo, [arrimado]);
            }
        }
        assert!(PANTALLA.apilar(&[], (40, 10), (Centro, Centro)).is_empty());
    }

    #[test]
    fn los_que_coinciden_se_apilan_desde_su_borde() {
        let en = |lados| PANTALLA.apilar(&[(200, 100), (200, 300)], (20, 10), lados);
        // Hacia abajo, hacia arriba y centrados
        assert_eq!(en((Principio, Principio)), [(-980, 220), (-980, 330)]);
        assert_eq!(en((Final, Final)), [(-220, 880), (-220, 570)]);
        assert_eq!(en((Centro, Centro)), [(-600, 395), (-600, 505)]);
    }

    #[test]
    fn el_que_no_cabe_empieza_otra_columna() {
        let tres = [(200, 400), (200, 300), (200, 100)];
        let en = |lados| PANTALLA.apilar(&tres, (20, 10), lados);
        assert_eq!(
            en((Principio, Principio)),
            [(-980, 220), (-980, 630), (-770, 220)]
        );
        assert_eq!(
            en((Final, Principio)),
            [(-220, 220), (-220, 630), (-430, 220)]
        );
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
