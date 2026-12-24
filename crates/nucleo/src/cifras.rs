//! Las cinco cifras de palabras.

use std::ops::AddAssign;

/// Palabras contadas. El avance no se guarda: se calcula con las otras.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct Cifras {
    pub escritas: u32,
    pub borradas: u32,
    pub modificadas: u32,
    pub pegadas: u32,
}

impl Cifras {
    /// Lo que ha crecido el texto. Puede ser negativo si se borra más de lo escrito.
    pub fn avance(&self) -> i64 {
        i64::from(self.escritas) + i64::from(self.pegadas) - i64::from(self.borradas)
    }

    /// Si no hay nada que guardar.
    pub fn vacias(&self) -> bool {
        *self == Self::default()
    }

    /// Lo que ha aumentado cada cifra desde `antes`. Las cifras nunca disminuyen.
    pub fn desde(&self, antes: &Self) -> Self {
        Self {
            escritas: self.escritas - antes.escritas,
            borradas: self.borradas - antes.borradas,
            modificadas: self.modificadas - antes.modificadas,
            pegadas: self.pegadas - antes.pegadas,
        }
    }
}

/// Permite escribir `total += otras`.
impl AddAssign for Cifras {
    fn add_assign(&mut self, otras: Self) {
        self.escritas += otras.escritas;
        self.borradas += otras.borradas;
        self.modificadas += otras.modificadas;
        self.pegadas += otras.pegadas;
    }
}
