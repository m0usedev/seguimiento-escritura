//! Lo intenso que ha sido un día en un calendario del panel: cinco niveles, del 0 al 4.

use serde::{Deserialize, Serialize};

/// Cómo se junta el nivel de varias medidas en uno solo.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Combinacion {
    /// Valora el día en conjunto. Se redondea hacia arriba.
    #[default]
    Media,
    /// Exige que se cumplan todas.
    MasBaja,
    /// Basta con una.
    MasAlta,
}

/// Desde qué valor empieza cada nivel, del 1 al 4. Van de menor a mayor.
pub type Umbrales = [f64; 4];

/// El nivel de un valor: cuántos umbrales alcanza.
pub fn nivel(valor: f64, umbrales: &Umbrales) -> u8 {
    umbrales.iter().filter(|umbral| valor >= **umbral).count() as u8
}

/// El nivel de un día con varias medidas. Sin ninguna, el 0.
pub fn combinar(niveles: &[u8], combinacion: Combinacion) -> u8 {
    let Some(mas_alto) = niveles.iter().copied().max() else {
        return 0;
    };
    match combinacion {
        Combinacion::MasAlta => mas_alto,
        Combinacion::MasBaja => niveles.iter().copied().min().unwrap_or(0),
        Combinacion::Media => {
            let suma: usize = niveles.iter().map(|nivel| usize::from(*nivel)).sum();
            suma.div_ceil(niveles.len()) as u8
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    /// Los de la tabla del documento.
    const PALABRAS: Umbrales = [1.0, 250.0, 500.0, 1_000.0];
    const MINUTOS: Umbrales = [1.0, 15.0, 30.0, 60.0];

    #[test]
    fn cada_nivel_empieza_donde_dice_la_tabla() {
        let de_palabras = [(0, 0), (1, 1), (249, 1), (250, 2), (499, 2), (500, 3)];
        for (palabras, esperado) in de_palabras.into_iter().chain([(999, 3), (1_000, 4)]) {
            assert_eq!(
                nivel(f64::from(palabras), &PALABRAS),
                esperado,
                "{palabras}"
            );
        }
        for (minutos, esperado) in [(0, 0), (14, 1), (15, 2), (29, 2), (30, 3), (59, 3), (60, 4)] {
            assert_eq!(nivel(f64::from(minutos), &MINUTOS), esperado, "{minutos}");
        }
        // Un día en el que se ha borrado más de lo escrito se queda vacío.
        assert_eq!(nivel(-300.0, &PALABRAS), 0);
    }

    #[test]
    fn mil_doscientas_palabras_y_veinte_minutos() {
        let niveles = [nivel(1_200.0, &PALABRAS), nivel(20.0, &MINUTOS)];
        assert_eq!(niveles, [4, 2]);
        assert_eq!(combinar(&niveles, Combinacion::Media), 3);
        assert_eq!(combinar(&niveles, Combinacion::MasBaja), 2);
        assert_eq!(combinar(&niveles, Combinacion::MasAlta), 4);
    }

    #[test]
    fn la_media_se_redondea_hacia_arriba() {
        assert_eq!(combinar(&[4, 1], Combinacion::Media), 3);
        assert_eq!(combinar(&[1, 0, 0], Combinacion::Media), 1);
        assert_eq!(combinar(&[], Combinacion::Media), 0);
    }
}
