//! Las rachas: cuántos días seguidos se cumple lo que tocaba o se escribe, y cuántas semanas
//! enteras.
//!
//! Un día puede sumar, romper la racha o no contar. Los libres y aquellos en los que no tocaba
//! nada no cuentan: la racha sigue donde estaba.

use serde::Serialize;

use crate::{agenda, situacion, Dia, EstadoObjetivo, Historia, Objetivo, Periodo, Situacion};

/// Los primeros días seguidos que se celebran. Después, cada 50.
const ESCALONES: [i64; 7] = [3, 5, 10, 20, 30, 50, 100];
const DESPUES_CADA: i64 = 50;

/// Lo que se perdona por los decimales del reparto.
const RESTO: f64 = 0.001;

/// Qué le hace un día a una racha.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiaDeRacha {
    Suma,
    NoCuenta,
    Rompe,
}

/// Los días seguidos que se llevan y los que más se han llegado a llevar.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct Racha {
    pub actual: i64,
    pub mejor: i64,
}

/// Lo que pedía un objetivo, o todos juntos, un día.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pedido {
    /// No reparte el trabajo por días, o ya estaba acabado.
    SinPlan,
    /// Reparte por días, pero ese no tocaba nada.
    Nada,
    Hecho,
    SinHacer,
}

/// Lo que pide un objetivo el día para el que se ha calculado su situación.
pub fn pedido(periodo: Periodo, situacion: &Situacion) -> Pedido {
    let Some(cuota) = &situacion.cuota else {
        return Pedido::SinPlan;
    };
    if cuota.cantidad > RESTO {
        return if cuota.hecho + RESTO >= cuota.cantidad {
            Pedido::Hecho
        } else {
            Pedido::SinHacer
        };
    }
    // Uno de una sola vez ya acabado no vuelve a pedir nada nunca: es como si no estuviera.
    if periodo == Periodo::Unico && situacion.estado == EstadoObjetivo::Cumplido {
        Pedido::SinPlan
    } else {
        Pedido::Nada
    }
}

/// Lo que pedía un objetivo un día ya pasado, con lo que se sabía al acabar ese día.
pub fn pedido_en(objetivo: &Objetivo, historia: &Historia, dia: Dia) -> Pedido {
    if dia < objetivo.desde {
        return Pedido::SinPlan;
    }
    let mut entonces = historia.clone();
    // Por el día en que empezó la sesión: lo escrito pasada la medianoche también es suyo.
    entonces.aportes.retain(|aporte| aporte.empezo <= dia);
    pedido(objetivo.periodo, &situacion(objetivo, &entonces, dia))
}

/// Lo que pedían todos los objetivos juntos: está hecho si lo está lo de cada uno.
pub fn juntar_pedidos(pedidos: impl Iterator<Item = Pedido>) -> Pedido {
    let mut junto = Pedido::SinPlan;
    for pedido in pedidos {
        junto = match (junto, pedido) {
            (Pedido::SinHacer, _) | (_, Pedido::SinHacer) => Pedido::SinHacer,
            (Pedido::Hecho, _) | (_, Pedido::Hecho) => Pedido::Hecho,
            (Pedido::Nada, _) | (_, Pedido::Nada) => Pedido::Nada,
            _ => Pedido::SinPlan,
        };
    }
    junto
}

/// Un día en la racha de objetivos.
pub fn dia_de_objetivos(pedido: Pedido) -> DiaDeRacha {
    match pedido {
        Pedido::Hecho => DiaDeRacha::Suma,
        Pedido::SinHacer => DiaDeRacha::Rompe,
        Pedido::Nada | Pedido::SinPlan => DiaDeRacha::NoCuenta,
    }
}

/// Un día en la racha de escritura. Escribir suma siempre, también en un día libre. Sin
/// escribir, la rompe si tocaba algo o si no hay ningún plan que diga qué días se escribe.
pub fn dia_de_escritura(escrito: bool, pedido: Pedido, libre: bool) -> DiaDeRacha {
    if escrito {
        DiaDeRacha::Suma
    } else if libre || pedido == Pedido::Nada {
        DiaDeRacha::NoCuenta
    } else {
        DiaDeRacha::Rompe
    }
}

/// La racha de unos días seguidos, del más antiguo a hoy. Hoy no la rompe hasta que acaba.
pub fn racha(dias: &[DiaDeRacha]) -> Racha {
    let mut racha = Racha::default();
    for (posicion, dia) in dias.iter().enumerate() {
        let es_hoy = posicion + 1 == dias.len();
        match dia {
            DiaDeRacha::Suma => racha.actual += 1,
            DiaDeRacha::Rompe if !es_hoy => racha.actual = 0,
            DiaDeRacha::Rompe | DiaDeRacha::NoCuenta => {}
        }
        racha.mejor = racha.mejor.max(racha.actual);
    }
    racha
}

/// Si con esos días seguidos hay algo que celebrar.
pub fn es_escalon(dias: i64) -> bool {
    let ultimo = ESCALONES[ESCALONES.len() - 1];
    ESCALONES.contains(&dias) || (dias > ultimo && dias % DESPUES_CADA == 0)
}

/// Si a un objetivo le queda algo por hacer entre mañana y el domingo.
pub fn queda_esta_semana(objetivo: &Objetivo, historia: &Historia, hoy: Dia) -> bool {
    let ahora = situacion(objetivo, historia, hoy);
    let cumplido = ahora.estado == EstadoObjetivo::Cumplido;
    // La agenda reparte lo que faltaba al empezar el día. Si hoy se ha completado el periodo,
    // en lo que queda de él ya no hay nada que hacer.
    let ya_esta = |dia: Dia| cumplido && ahora.periodo.is_none_or(|(_, ultimo)| dia <= ultimo);
    agenda(objetivo, historia, hoy, (hoy.mas(1), hoy.lunes().mas(6)))
        .into_iter()
        .any(|(dia, cuanto)| cuanto > RESTO && !ya_esta(dia))
}

/// Cuántas semanas enteras seguidas se ha hecho todo lo que tocaba, con la de hoy, que se da
/// por acabada. `dias` va del más antiguo a hoy. Las semanas en las que no tocaba nada no
/// cuentan ni rompen.
pub fn semanas_redondas(dias: &[DiaDeRacha], hoy: Dia) -> i64 {
    let mut semanas = 0;
    let mut resto = dias;
    let mut de_esta = hoy.de_la_semana() + 1;
    while !resto.is_empty() {
        // `split_at` parte la lista en dos: lo de antes y los días de esta semana.
        let (antes, semana) = resto.split_at(resto.len().saturating_sub(de_esta));
        if semana.contains(&DiaDeRacha::Rompe) {
            break;
        }
        if semana.contains(&DiaDeRacha::Suma) {
            semanas += 1;
        }
        resto = antes;
        de_esta = 7;
    }
    semanas
}

#[cfg(test)]
mod pruebas {
    use super::DiaDeRacha::{NoCuenta, Rompe, Suma};
    use super::*;
    use crate::objetivo::pruebas::{aporte, dia, historia, objetivo};
    use crate::Plazo;

    #[test]
    fn los_dias_que_no_cuentan_no_rompen_y_hoy_tampoco() {
        let dias = [Suma, Suma, Suma, Rompe, Suma, NoCuenta, Suma, Rompe];
        assert_eq!(
            racha(&dias),
            Racha {
                actual: 2,
                mejor: 3
            }
        );
        assert_eq!(racha(&[]), Racha::default());
    }

    #[test]
    fn se_celebra_a_los_3_5_10_20_30_50_100_y_despues_cada_50() {
        let celebrados: Vec<i64> = (0..=250).filter(|dias| es_escalon(*dias)).collect();
        assert_eq!(celebrados, [3, 5, 10, 20, 30, 50, 100, 150, 200, 250]);
    }

    #[test]
    fn un_dia_esta_hecho_si_lo_esta_lo_de_todos() {
        let juntar = |pedidos: &[Pedido]| juntar_pedidos(pedidos.iter().copied());
        assert_eq!(juntar(&[Pedido::Hecho, Pedido::SinHacer]), Pedido::SinHacer);
        assert_eq!(juntar(&[Pedido::Nada, Pedido::Hecho]), Pedido::Hecho);
        assert_eq!(juntar(&[Pedido::SinPlan, Pedido::Nada]), Pedido::Nada);
        assert_eq!(juntar(&[]), Pedido::SinPlan);
    }

    #[test]
    fn un_dia_en_blanco_rompe_la_de_escritura_solo_si_tocaba_o_no_hay_plan() {
        assert_eq!(dia_de_escritura(false, Pedido::SinHacer, false), Rompe);
        assert_eq!(dia_de_escritura(false, Pedido::Nada, false), NoCuenta);
        assert_eq!(dia_de_escritura(false, Pedido::SinPlan, false), Rompe);
        assert_eq!(dia_de_escritura(false, Pedido::SinPlan, true), NoCuenta);
        assert_eq!(dia_de_escritura(true, Pedido::SinPlan, true), Suma);
    }

    #[test]
    fn un_diario_pide_su_meta_cada_dia_que_toca() {
        let mut diario = objetivo(Periodo::Diario, vec![]);
        diario.desde = dia("2026-12-21");
        diario.semana = [true, true, true, true, true, false, false];
        let hecho = historia(
            500.0,
            vec![
                aporte(1, dia("2026-12-21"), 500.0),
                aporte(2, dia("2026-12-22"), 499.0),
            ],
        );
        let en = |texto: &str| pedido_en(&diario, &hecho, dia(texto));
        assert_eq!(en("2026-12-20"), Pedido::SinPlan);
        assert_eq!(en("2026-12-21"), Pedido::Hecho);
        assert_eq!(en("2026-12-22"), Pedido::SinHacer);
        // Un sábado en el que no se escribe
        assert_eq!(en("2026-12-26"), Pedido::Nada);
    }

    #[test]
    fn uno_acabado_deja_de_pedir_desde_el_dia_siguiente() {
        let mut unico = objetivo(Periodo::Unico, vec![Plazo::Fecha(dia("2026-12-31"))]);
        unico.desde = dia("2026-12-21");
        let hecho = historia(1_000.0, vec![aporte(1, dia("2026-12-21"), 1_000.0)]);
        assert_eq!(pedido_en(&unico, &hecho, dia("2026-12-21")), Pedido::Hecho);
        assert_eq!(
            pedido_en(&unico, &hecho, dia("2026-12-22")),
            Pedido::SinPlan
        );
    }

    #[test]
    fn la_semana_acaba_con_el_ultimo_dia_que_tocaba() {
        let mut diario = objetivo(Periodo::Diario, vec![]);
        diario.desde = dia("2026-12-21");
        diario.semana = [true, true, true, true, true, false, false];
        let hecho = historia(500.0, vec![]);
        assert!(queda_esta_semana(&diario, &hecho, dia("2026-12-24")));
        assert!(!queda_esta_semana(&diario, &hecho, dia("2026-12-25")));
    }

    #[test]
    fn un_semanal_completado_antes_de_tiempo_deja_la_semana_acabada() {
        let mut semanal = objetivo(Periodo::Semanal, vec![]);
        semanal.desde = dia("2026-12-21");
        let a_medias = historia(3_000.0, vec![aporte(1, dia("2026-12-23"), 600.0)]);
        let entero = historia(3_000.0, vec![aporte(1, dia("2026-12-23"), 3_000.0)]);
        assert!(queda_esta_semana(&semanal, &a_medias, dia("2026-12-23")));
        assert!(!queda_esta_semana(&semanal, &entero, dia("2026-12-23")));
    }

    #[test]
    fn las_semanas_redondas_se_cuentan_hacia_atras() {
        // Hoy es viernes 25. La semana del 14 fue entera; la del 7, no.
        let hoy = dia("2026-12-25");
        let mut dias = vec![Suma, Rompe, Suma, Suma, Suma, NoCuenta, NoCuenta];
        dias.extend([Suma, Suma, Suma, Suma, Suma, NoCuenta, NoCuenta]);
        dias.extend([Suma; 5]);
        assert_eq!(semanas_redondas(&dias, hoy), 2);
        // Una semana de vacaciones por medio no la corta.
        let mut con_vacaciones = vec![Suma; 7];
        con_vacaciones.extend([NoCuenta; 7]);
        con_vacaciones.extend([Suma; 5]);
        assert_eq!(semanas_redondas(&con_vacaciones, hoy), 2);
    }
}
