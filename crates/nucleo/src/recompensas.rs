//! Los hitos: cada cuántas palabras de avance hay algo que celebrar. Cómo se ve y cómo suena
//! lo decide la interfaz.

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

    /// Dice a qué hito se acaba de llegar: 1, 2, 3... `cada` son las palabras entre uno y
    /// otro; con 0 no hay ninguno.
    pub fn revisar(&mut self, avance: i64, cada: i64) -> Option<i64> {
        let antes = self.maximo;
        self.maximo = antes.max(avance);
        if cada <= 0 {
            return None;
        }
        let hito = self.maximo / cada;
        // `then_some` devuelve el hito si la condición se cumple y `None` si no.
        (hito > antes / cada).then_some(hito)
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn hay_un_hito_cada_cien_palabras_y_no_se_repite() {
        let mut recompensas = Recompensas::desde(0);
        assert_eq!(recompensas.revisar(99, 100), None);
        assert_eq!(recompensas.revisar(100, 100), Some(1));
        // Borrar y volver a escribir
        assert_eq!(recompensas.revisar(90, 100), None);
        assert_eq!(recompensas.revisar(101, 100), None);
        // Un salto grande, como al pegar, es un solo hito
        assert_eq!(recompensas.revisar(350, 100), Some(3));
    }

    #[test]
    fn al_continuar_no_se_celebra_lo_que_ya_se_llevaba() {
        let mut recompensas = Recompensas::desde(250);
        assert_eq!(recompensas.revisar(251, 100), None);
        assert_eq!(recompensas.revisar(300, 100), Some(3));
    }

    #[test]
    fn se_pueden_desactivar_y_un_avance_negativo_no_molesta() {
        let mut recompensas = Recompensas::desde(-20);
        assert_eq!(recompensas.revisar(-10, 100), None);
        assert_eq!(recompensas.revisar(400, 0), None);
    }
}
