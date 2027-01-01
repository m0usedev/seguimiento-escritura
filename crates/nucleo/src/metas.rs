//! Las metas de una sesión. Alcanzarlas no detiene el cronómetro: solo se anota cuándo ha
//! sido. Una de las dos manda, salvo que se elija que no: con ella se da la sesión por
//! cumplida.

/// Las dos metas posibles.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Meta {
    Tiempo,
    Palabras,
}

/// Lo que se quiere conseguir y en qué momento se consiguió.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Metas {
    /// Segundos trabajados.
    pub segundos: Option<i64>,
    /// Palabras de avance.
    pub palabras: Option<i64>,
    pub tiempo_en: Option<i64>,
    pub palabras_en: Option<i64>,
    /// La que se ha elegido para que mande. Vacía: ninguna. Ver `principal`.
    pub elegida: Option<Meta>,
}

/// Sin metas. Si se pone alguna sin decir cuál manda, mandan las palabras.
impl Default for Metas {
    fn default() -> Self {
        Self {
            segundos: None,
            palabras: None,
            tiempo_en: None,
            palabras_en: None,
            elegida: Some(Meta::Palabras),
        }
    }
}

impl Metas {
    /// La meta que da la sesión por cumplida. Si la elegida está sin rellenar, manda la otra.
    /// Vacía si no hay metas o se ha elegido que no mande ninguna.
    pub fn principal(&self) -> Option<Meta> {
        // El «?» acaba aquí y devuelve `None` si no se ha elegido ninguna.
        match (self.elegida?, self.segundos, self.palabras) {
            (_, None, None) => None,
            (Meta::Tiempo, Some(_), _) | (_, Some(_), None) => Some(Meta::Tiempo),
            _ => Some(Meta::Palabras),
        }
    }

    /// Si ya se ha alcanzado la meta que manda. Sin metas, nunca.
    pub fn cumplida(&self) -> bool {
        match self.principal() {
            Some(Meta::Tiempo) => self.tiempo_en.is_some(),
            Some(Meta::Palabras) => self.palabras_en.is_some(),
            None => false,
        }
    }

    /// Mira si se acaba de alcanzar la meta de tiempo y anota el momento exacto.
    ///
    /// Se puede mirar algo tarde: si se llevan 3 segundos de más, se alcanzó hace 3.
    pub fn revisar_tiempo(&mut self, trabajado: i64, momento: i64) -> Option<i64> {
        let de_mas = trabajado - self.segundos?;
        if self.tiempo_en.is_some() || de_mas < 0 {
            return None;
        }
        self.tiempo_en = Some(momento - de_mas);
        self.tiempo_en
    }

    /// Mira si se acaba de alcanzar la meta de palabras.
    ///
    /// Si después se borra y se vuelve a pasar, no se anota otra vez.
    pub fn revisar_palabras(&mut self, avance: i64, momento: i64) -> Option<i64> {
        if self.palabras_en.is_some() || avance < self.palabras? {
            return None;
        }
        self.palabras_en = Some(momento);
        self.palabras_en
    }

    /// Segundos que faltan para la meta de tiempo, si está pendiente.
    pub fn falta(&self, trabajado: i64) -> Option<i64> {
        match self.tiempo_en {
            Some(_) => None,
            None => Some((self.segundos? - trabajado).max(0)),
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn solo_la_principal_la_da_por_cumplida() {
        let mut metas = Metas {
            segundos: Some(60),
            palabras: Some(20),
            ..Metas::default()
        };
        metas.revisar_tiempo(60, 1_060);
        assert!(!metas.cumplida());
        metas.revisar_palabras(20, 1_070);
        assert!(metas.cumplida());
        assert!(!Metas::default().cumplida());
    }

    #[test]
    fn anota_el_momento_exacto_y_solo_una_vez() {
        let mut metas = Metas {
            segundos: Some(60),
            palabras: Some(20),
            ..Metas::default()
        };
        assert_eq!(metas.revisar_tiempo(59, 1_059), None);
        assert_eq!(metas.falta(59), Some(1));
        assert_eq!(metas.revisar_tiempo(63, 1_063), Some(1_060));
        assert_eq!(metas.revisar_tiempo(70, 1_070), None);
        assert_eq!(metas.falta(70), None);

        assert_eq!(metas.revisar_palabras(19, 1_000), None);
        assert_eq!(metas.revisar_palabras(25, 1_010), Some(1_010));
        assert_eq!(metas.revisar_palabras(30, 1_020), None);
    }

    #[test]
    fn manda_la_elegida_y_si_falta_la_otra() {
        let con = |elegida, segundos, palabras| Metas {
            segundos,
            palabras,
            elegida: Some(elegida),
            ..Metas::default()
        };
        let (tiempo, palabras) = (Some(Meta::Tiempo), Some(Meta::Palabras));
        assert_eq!(con(Meta::Tiempo, Some(60), Some(20)).principal(), tiempo);
        assert_eq!(
            con(Meta::Palabras, Some(60), Some(20)).principal(),
            palabras
        );
        assert_eq!(con(Meta::Tiempo, None, Some(20)).principal(), palabras);
        assert_eq!(con(Meta::Palabras, Some(60), None).principal(), tiempo);
        assert_eq!(con(Meta::Tiempo, None, None).principal(), None);
    }

    #[test]
    fn con_ninguna_se_alcanzan_las_dos_y_no_se_da_por_cumplida() {
        let mut metas = Metas {
            segundos: Some(60),
            palabras: Some(20),
            elegida: None,
            ..Metas::default()
        };
        assert_eq!(metas.principal(), None);
        assert_eq!(metas.revisar_tiempo(60, 1_060), Some(1_060));
        assert_eq!(metas.revisar_palabras(20, 1_070), Some(1_070));
        assert!(!metas.cumplida());
    }

    #[test]
    fn sin_metas_no_hay_nada_que_alcanzar() {
        let mut metas = Metas::default();
        assert_eq!(metas.revisar_tiempo(99_999, 0), None);
        assert_eq!(metas.revisar_palabras(99_999, 0), None);
        assert_eq!(metas.falta(0), None);
    }
}
