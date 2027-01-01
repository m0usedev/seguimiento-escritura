//! Cuándo se completa un objetivo: lo que tocaba hoy o su meta entera.
//!
//! Se mira cómo estaban los objetivos justo antes y justo después de guardar algo de una
//! sesión. Lo que se ha completado entre medias es un logro.

use crate::{Dia, EstadoObjetivo, Periodo, Situacion};

/// Qué parte de un objetivo se ha completado.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Parcial {
    /// Lo que tocaba en el día.
    Hoy,
    /// La meta, entera o la de su periodo.
    Meta,
}

/// Algo completado en un objetivo.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Completado {
    pub objetivo: i64,
    pub parte: Parcial,
    /// El día o el primero del periodo. Vacío en la meta de un objetivo que no se repite.
    pub periodo: Option<Dia>,
    /// Lo que había que hacer, en la unidad del objetivo.
    pub valor: f64,
}

impl Completado {
    /// Si es lo mismo. Lo de un día lo es aunque haya cambiado la cantidad que tocaba.
    fn es_el_mismo(&self, otro: &Self) -> bool {
        self.objetivo == otro.objetivo
            && self.parte == otro.parte
            && self.periodo == otro.periodo
            && (self.parte == Parcial::Hoy || self.valor == otro.valor)
    }
}

/// Lo que tiene completado un objetivo ese día.
pub fn completados(
    objetivo: i64,
    periodo: Periodo,
    situacion: &Situacion,
    hoy: Dia,
) -> Vec<Completado> {
    let mut completados = Vec::new();
    if situacion.estado == EstadoObjetivo::Cumplido {
        completados.push(Completado {
            objetivo,
            parte: Parcial::Meta,
            periodo: situacion.periodo.map(|(primero, _)| primero),
            valor: situacion.meta,
        });
    }
    // En un diario, lo de hoy es su meta. Un día en el que no toca nada no se completa.
    // La milésima es por los decimales del reparto.
    let cuota = situacion.cuota.as_ref().filter(|cuota| {
        periodo != Periodo::Diario && cuota.cantidad > 0.0 && cuota.hecho + 0.001 >= cuota.cantidad
    });
    if let Some(cuota) = cuota {
        completados.push(Completado {
            objetivo,
            parte: Parcial::Hoy,
            periodo: Some(hoy),
            valor: cuota.cantidad,
        });
    }
    completados
}

/// Lo que está completado ahora y antes no. Si en un objetivo coinciden lo de hoy y la meta,
/// solo sale la meta.
pub fn nuevos(antes: &[Completado], ahora: &[Completado]) -> Vec<Completado> {
    let nuevos: Vec<Completado> = ahora
        .iter()
        .filter(|uno| !antes.iter().any(|otro| otro.es_el_mismo(uno)))
        .copied()
        .collect();
    let con_meta = |objetivo: i64| {
        nuevos
            .iter()
            .any(|uno| uno.objetivo == objetivo && uno.parte == Parcial::Meta)
    };
    nuevos
        .iter()
        .filter(|uno| uno.parte == Parcial::Meta || !con_meta(uno.objetivo))
        .copied()
        .collect()
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::{Cuota, Habitual};

    fn dia(texto: &str) -> Dia {
        Dia::leer(texto).unwrap()
    }

    /// Cómo va un objetivo semanal de 3.000 palabras.
    fn semanal(hecho: f64, cantidad: f64, hecho_hoy: f64) -> Vec<Completado> {
        let hoy = dia("2026-12-23");
        let situacion = Situacion {
            estado: if hecho >= 3_000.0 {
                EstadoObjetivo::Cumplido
            } else {
                EstadoObjetivo::AlDia
            },
            hecho,
            meta: 3_000.0,
            periodo: Periodo::Semanal.alrededor_de(hoy),
            hoy_toca: cantidad > 0.0,
            cuota: Some(Cuota {
                cantidad,
                hecho: hecho_hoy,
            }),
            prevision: None,
            habitual: Habitual::default(),
            plazos: vec![],
        };
        completados(1, Periodo::Semanal, &situacion, hoy)
    }

    #[test]
    fn primero_lo_de_hoy_y_otro_dia_la_meta() {
        let nada = semanal(1_400.0, 600.0, 400.0);
        let con_lo_de_hoy = semanal(1_600.0, 600.0, 600.0);
        assert!(nada.is_empty());
        let logrado = nuevos(&nada, &con_lo_de_hoy);
        assert_eq!(logrado.len(), 1);
        assert_eq!(logrado[0].parte, Parcial::Hoy);
        assert_eq!(logrado[0].valor, 600.0);
        assert_eq!(logrado[0].periodo, Some(dia("2026-12-23")));

        let con_todo = semanal(3_000.0, 600.0, 2_000.0);
        let logrado = nuevos(&con_lo_de_hoy, &con_todo);
        assert_eq!(logrado.len(), 1);
        assert_eq!(logrado[0].parte, Parcial::Meta);
        // La semana empieza el lunes 21.
        assert_eq!(logrado[0].periodo, Some(dia("2026-12-21")));
        // Lo que ya estaba no se repite, aunque cambie lo que tocaba hoy.
        assert!(nuevos(&con_todo, &semanal(3_200.0, 500.0, 2_200.0)).is_empty());
    }

    #[test]
    fn si_coinciden_solo_cuenta_la_meta() {
        let logrado = nuevos(
            &semanal(2_900.0, 600.0, 500.0),
            &semanal(3_000.0, 600.0, 600.0),
        );
        assert_eq!(logrado.len(), 1);
        assert_eq!(logrado[0].parte, Parcial::Meta);
    }

    #[test]
    fn sin_nada_que_hacer_hoy_no_hay_logro() {
        assert!(semanal(1_000.0, 0.0, 200.0).is_empty());
    }

    #[test]
    fn en_un_diario_lo_de_hoy_es_la_meta() {
        let hoy = dia("2026-12-23");
        let situacion = Situacion {
            estado: EstadoObjetivo::Cumplido,
            hecho: 500.0,
            meta: 500.0,
            periodo: Some((hoy, hoy)),
            hoy_toca: true,
            cuota: Some(Cuota {
                cantidad: 500.0,
                hecho: 500.0,
            }),
            prevision: None,
            habitual: Habitual::default(),
            plazos: vec![],
        };
        let suyos = completados(1, Periodo::Diario, &situacion, hoy);
        assert_eq!(suyos.len(), 1);
        assert_eq!(suyos[0].parte, Parcial::Meta);
    }
}
