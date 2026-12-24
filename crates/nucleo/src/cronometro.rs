//! El tiempo de una sesión.
//!
//! No suma segundos: guarda a qué hora empezó todo y resta. Así no se desvía aunque el
//! ordenador vaya lento o se suspenda.

/// Por qué está parada una sesión.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrigenPausa {
    /// El usuario ha pulsado «Pausar».
    Manual,
    /// Se ha pasado a un programa que no es de la sesión, o se ha bloqueado el equipo.
    Salida,
    /// El ordenador se ha suspendido.
    Suspension,
    /// La aplicación se cerró con la sesión abierta.
    Cierre,
}

/// Una pausa que aún no ha terminado.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pausa {
    pub inicio: i64,
    pub origen: OrigenPausa,
}

/// Mide el tiempo trabajado: el total menos las pausas.
#[derive(Debug, Clone)]
pub struct Cronometro {
    inicio: i64,
    /// Segundos de las pausas ya terminadas.
    pausado: i64,
    pausa: Option<Pausa>,
}

impl Cronometro {
    /// Empieza a contar. `pausado` es lo que sumaban las pausas de una sesión recuperada.
    pub fn nuevo(inicio: i64, pausado: i64) -> Self {
        Self {
            inicio,
            pausado,
            pausa: None,
        }
    }

    /// Si el tiempo está corriendo.
    pub fn corre(&self) -> bool {
        self.pausa.is_none()
    }

    pub fn pausa(&self) -> Option<Pausa> {
        self.pausa
    }

    /// Para el tiempo. Si ya estaba parado, no hace nada.
    pub fn pausar(&mut self, origen: OrigenPausa, momento: i64) {
        if self.pausa.is_none() {
            self.pausa = Some(Pausa {
                inicio: momento,
                origen,
            });
        }
    }

    /// Vuelve a ponerlo en marcha.
    pub fn reanudar(&mut self, momento: i64) {
        // `take` saca la pausa y deja el hueco vacío.
        if let Some(pausa) = self.pausa.take() {
            self.pausado += momento - pausa.inicio;
        }
    }

    /// Segundos trabajados hasta un momento.
    pub fn trabajado(&self, momento: i64) -> i64 {
        let hasta = self.pausa.map_or(momento, |pausa| pausa.inicio);
        (hasta - self.inicio - self.pausado).max(0)
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn trabajado_es_el_total_menos_las_pausas() {
        let mut cronometro = Cronometro::nuevo(1_000, 0);
        cronometro.pausar(OrigenPausa::Manual, 1_060);
        assert_eq!(cronometro.trabajado(1_500), 60, "en pausa no avanza");
        cronometro.reanudar(1_500);
        assert_eq!(cronometro.trabajado(1_530), 90);
        cronometro.pausar(OrigenPausa::Salida, 1_540);
        cronometro.reanudar(1_550);
        assert_eq!(cronometro.trabajado(1_600), 150);
    }

    #[test]
    fn pausar_dos_veces_conserva_la_primera() {
        let mut cronometro = Cronometro::nuevo(0, 0);
        cronometro.pausar(OrigenPausa::Salida, 10);
        cronometro.pausar(OrigenPausa::Manual, 20);
        assert_eq!(
            cronometro.pausa(),
            Some(Pausa {
                inicio: 10,
                origen: OrigenPausa::Salida
            })
        );
    }

    #[test]
    fn una_sesion_recuperada_sigue_donde_estaba() {
        // Empezó en 0, trabajó 300 y paró 100 antes del cierre. Se continúa en 1.000.
        let cronometro = Cronometro::nuevo(0, 100 + 600);
        assert_eq!(cronometro.trabajado(1_000), 300);
    }
}
