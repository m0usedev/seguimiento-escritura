//! Cuándo se celebra algo mientras se escribe: un hito cada cierto número de palabras, o
//! una meta cumplida. Cómo se ve y cómo suena lo decide la interfaz.

/// Lo que hay que celebrar.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Recompensa {
    /// Se ha llegado al hito número 1, 2, 3...
    Hito(i64),
    /// Se ha cumplido la meta que manda en la sesión.
    Meta,
}

/// Recuerda hasta dónde se ha llegado, para no celebrar dos veces lo mismo.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Recompensas {
    /// El mayor avance de la sesión. Borrar palabras no lo baja: por eso, volver a
    /// escribirlas no repite el hito.
    maximo: i64,
}

impl Recompensas {
    /// Empieza con el avance que ya llevaba la sesión, que no se celebra otra vez.
    pub fn desde(avance: i64) -> Self {
        Self {
            maximo: avance.max(0),
        }
    }

    /// Mira si hay algo que celebrar. `cada` son las palabras entre hitos; con 0 no hay.
    /// `cumplida` dice si se acaba de alcanzar la meta que manda.
    ///
    /// Si coinciden las dos cosas solo se devuelve la mayor, que es la meta.
    pub fn revisar(&mut self, avance: i64, cada: i64, cumplida: bool) -> Option<Recompensa> {
        let antes = self.maximo;
        self.maximo = antes.max(avance);
        if cumplida {
            return Some(Recompensa::Meta);
        }
        if cada <= 0 {
            return None;
        }
        let hito = self.maximo / cada;
        // `then_some` devuelve el hito si la condición se cumple y `None` si no.
        (hito > antes / cada).then_some(Recompensa::Hito(hito))
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn hay_un_hito_cada_cien_palabras_y_no_se_repite() {
        let mut recompensas = Recompensas::desde(0);
        assert_eq!(recompensas.revisar(99, 100, false), None);
        assert_eq!(
            recompensas.revisar(100, 100, false),
            Some(Recompensa::Hito(1))
        );
        // Borrar y volver a escribir
        assert_eq!(recompensas.revisar(90, 100, false), None);
        assert_eq!(recompensas.revisar(101, 100, false), None);
        // Un salto grande, como al pegar, es un solo hito
        assert_eq!(
            recompensas.revisar(350, 100, false),
            Some(Recompensa::Hito(3))
        );
    }

    #[test]
    fn la_meta_gana_al_hito_y_lo_da_por_celebrado() {
        let mut recompensas = Recompensas::desde(0);
        assert_eq!(recompensas.revisar(500, 100, true), Some(Recompensa::Meta));
        assert_eq!(recompensas.revisar(501, 100, false), None);
    }

    #[test]
    fn al_continuar_no_se_celebra_lo_que_ya_se_llevaba() {
        let mut recompensas = Recompensas::desde(250);
        assert_eq!(recompensas.revisar(251, 100, false), None);
        assert_eq!(
            recompensas.revisar(300, 100, false),
            Some(Recompensa::Hito(3))
        );
    }

    #[test]
    fn se_pueden_desactivar_y_un_avance_negativo_no_molesta() {
        let mut recompensas = Recompensas::desde(-20);
        assert_eq!(recompensas.revisar(-10, 100, false), None);
        assert_eq!(recompensas.revisar(400, 0, false), None);
    }
}
