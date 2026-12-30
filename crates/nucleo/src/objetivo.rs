//! Qué es un objetivo y cuánto se lleva hecho.
//!
//! El plan y el estado, que parten de aquí, están en `plan.rs`.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::Dia;

/// Qué se mide.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Medida {
    /// Las palabras del proyecto, con las que ya llevaba al crearlo.
    Total,
    /// Lo que ha crecido el texto desde que empezó el objetivo.
    Avance,
    Escritas,
    /// En minutos.
    Tiempo,
    Sesiones,
    /// Días en los que se ha escrito algo.
    Dias,
    /// Un campo propio del proyecto, como las páginas.
    Campo,
}

/// Cada cuánto vuelve a cero.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Periodo {
    Unico,
    Diario,
    Semanal,
    Mensual,
}

impl Periodo {
    /// El primer día y el último del periodo en el que cae uno. El único no tiene.
    pub fn alrededor_de(self, dia: Dia) -> Option<(Dia, Dia)> {
        match self {
            Self::Unico => None,
            Self::Diario => Some((dia, dia)),
            Self::Semanal => Some((dia.lunes(), dia.lunes().mas(6))),
            Self::Mensual => Some((dia.primero_de_mes(), dia.ultimo_de_mes())),
        }
    }
}

/// El límite para llegar a la meta.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(tag = "tipo", content = "valor", rename_all = "snake_case")]
pub enum Plazo {
    Fecha(Dia),
    Horas(f64),
    Sesiones(f64),
    DiasEscritura(f64),
    /// No hay límite: se dice cuánto se quiere hacer y sale una fecha.
    RitmoDiario(f64),
    RitmoSemanal(f64),
}

/// Lo que se elige al crear un objetivo, menos los filtros, que son cosa de los datos.
#[derive(Debug, Clone, PartialEq)]
pub struct Objetivo {
    pub medida: Medida,
    pub periodo: Periodo,
    pub desde: Dia,
    pub plazos: Vec<Plazo>,
    /// Si se escribe cada día de la semana, desde el lunes.
    pub semana: [bool; 7],
    /// Lo que dura una sesión, para repartir el trabajo entre ellas.
    pub minutos_sesion: i64,
    /// Cuánto se hace en una hora. Se usa mientras no haya sesiones para calcularlo.
    pub ritmo_a_mano: Option<f64>,
}

/// Lo hecho en un día por una sesión. Si cruza la medianoche, hay uno por cada día.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Aporte {
    /// Vacío si son palabras añadidas a mano, sin sesión.
    pub sesion: Option<i64>,
    /// El día en que empezó la sesión.
    pub empezo: Dia,
    pub dia: Dia,
    /// Palabras o, si se mide un campo propio, lo apuntado en él.
    pub cantidad: f64,
    pub segundos: i64,
    /// Si ese día se escribió algo.
    pub escrito: bool,
    pub finalizada: bool,
}

/// Todo lo que ha pasado en un objetivo.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Historia {
    /// Todo lo que pasa sus filtros, también lo de antes de que empezara.
    pub aportes: Vec<Aporte>,
    /// Lo que ya había al empezar. Solo si se mide el total del proyecto.
    pub inicial: f64,
    /// La meta desde cada día. La primera vale también para todo lo anterior.
    pub metas: Vec<(Dia, f64)>,
    /// Los días sin trabajo asignado, los suyos y los de todos.
    pub libres: BTreeSet<Dia>,
    /// Los días con el trabajo cambiado a mano: el de cuántos días se hace en cada uno. Hay
    /// uno si no tocaba escribir y se ha puesto, y más si se han juntado varios.
    pub extra: BTreeMap<Dia, i64>,
    /// Sesiones de dos días que cuentan también en el segundo, y cuál es.
    pub marcadas: Vec<(i64, Dia)>,
}

impl Historia {
    /// La meta que había un día. Cambiarla no toca lo que ya se había cumplido.
    pub fn meta_en(&self, dia: Dia) -> f64 {
        let vigente = self.metas.iter().rev().find(|(desde, _)| *desde <= dia);
        vigente
            .or(self.metas.first())
            .map_or(0.0, |(_, meta)| *meta)
    }
}

impl Objetivo {
    /// Si ese día se escribe.
    pub fn toca(&self, dia: Dia, historia: &Historia) -> bool {
        self.jornadas(dia, historia) > 0
    }

    /// El trabajo de cuántos días se hace en uno. Lo normal es que sea el suyo y ya.
    pub fn jornadas(&self, dia: Dia, historia: &Historia) -> i64 {
        if historia.libres.contains(&dia) {
            return 0;
        }
        let de_la_semana = i64::from(self.semana[dia.de_la_semana()]);
        historia.extra.get(&dia).copied().unwrap_or(de_la_semana)
    }

    /// La meta del periodo en el que cae un día. En un diario crece si ese día se hace el
    /// trabajo de varios: con 500 palabras al día, el de dos son 1.000.
    pub fn meta_de(&self, dia: Dia, historia: &Historia) -> f64 {
        let veces = match self.periodo {
            Periodo::Diario => self.jornadas(dia, historia).max(1),
            _ => 1,
        };
        historia.meta_en(dia) * veces as f64
    }

    /// Cuántos días de escritura hay entre dos, ambos incluidos. El que tiene el trabajo de
    /// varios cuenta por todos ellos.
    pub fn dias_de_escritura(&self, desde: Dia, hasta: Dia, historia: &Historia) -> i64 {
        desde
            .hasta(hasta)
            .map(|dia| self.jornadas(dia, historia))
            .sum()
    }

    /// Los días que abarca el periodo de una fecha. El único va del inicio en adelante.
    pub fn tramo(&self, dia: Dia) -> (Dia, Dia) {
        match self.periodo.alrededor_de(dia) {
            Some((primero, ultimo)) => (primero.max(self.desde), ultimo),
            None => (self.desde, Dia::NUNCA),
        }
    }

    /// Lo que cuenta en el periodo de una fecha, con el día al que se apunta.
    ///
    /// En los objetivos con periodo, una sesión que cruza de uno a otro es entera de aquel
    /// en el que empezó. El segundo solo recibe su parte si se ha marcado.
    pub fn lo_que_cuenta<'a>(&self, dia: Dia, historia: &'a Historia) -> Vec<(Dia, &'a Aporte)> {
        let (primero, ultimo) = self.tramo(dia);
        let dentro = |dia: Dia| (primero..=ultimo).contains(&dia);
        let marcada = |aporte: &Aporte| {
            historia
                .marcadas
                .iter()
                .any(|(sesion, dia)| aporte.sesion == Some(*sesion) && dentro(*dia))
        };
        historia
            .aportes
            .iter()
            .filter(|aporte| {
                if self.periodo == Periodo::Unico {
                    dentro(aporte.dia)
                } else {
                    dentro(aporte.empezo) || (dentro(aporte.dia) && marcada(aporte))
                }
            })
            .map(|aporte| (aporte.dia.min(ultimo), aporte))
            .collect()
    }

    /// Suma lo hecho, en la unidad de la medida.
    pub fn sumar<'a>(&self, aportes: impl Iterator<Item = (Dia, &'a Aporte)>) -> f64 {
        match self.medida {
            Medida::Total | Medida::Avance | Medida::Escritas | Medida::Campo => {
                // El «+ 0.0» quita el signo a la suma de una lista vacía, que en Rust es -0.
                aportes.map(|(_, aporte)| aporte.cantidad).sum::<f64>() + 0.0
            }
            Medida::Tiempo => segundos(aportes) as f64 / 60.0,
            Medida::Sesiones => sesiones(aportes) as f64,
            Medida::Dias => dias_escritos(aportes) as f64,
        }
    }

    /// Las sesiones que empezaron en un periodo y siguieron en otro: lo hecho en el segundo.
    pub fn segundas_partes(&self, historia: &Historia) -> Vec<SegundaParte> {
        // Lo de cada sesión y periodo, junto: puede haber palabras por un lado y tiempo por otro.
        let mut juntas: BTreeMap<(i64, Dia), Vec<(Dia, &Aporte)>> = BTreeMap::new();
        for aporte in &historia.aportes {
            let periodo = self.tramo(aporte.dia).0;
            if let Some(sesion) = aporte.sesion {
                if aporte.dia >= self.desde && periodo > aporte.empezo {
                    let suyas = juntas.entry((sesion, periodo)).or_default();
                    suyas.push((aporte.dia, aporte));
                }
            }
        }
        juntas
            .into_iter()
            .map(|((sesion, periodo), aportes)| SegundaParte {
                sesion,
                empezo: aportes[0].1.empezo,
                dia: periodo,
                cantidad: self.sumar(aportes.into_iter()),
                marcada: historia.marcadas.contains(&(sesion, periodo)),
            })
            .collect()
    }

    /// Los periodos que ya han acabado, del último al primero.
    pub fn anteriores(&self, historia: &Historia, hoy: Dia, cuantos: usize) -> Vec<Pasado> {
        let mut pasados = Vec::new();
        let mut dia = self.tramo(hoy).0.mas(-1);
        while self.periodo != Periodo::Unico && dia >= self.desde && pasados.len() < cuantos {
            pasados.push(self.pasado(dia, historia));
            dia = self.tramo(dia).0.mas(-1);
        }
        pasados
    }

    /// Cómo quedó el periodo en el que cae un día.
    pub fn pasado(&self, dia: Dia, historia: &Historia) -> Pasado {
        let (desde, hasta) = self.tramo(dia);
        let meta = self.meta_de(hasta, historia);
        let hecho = self.sumar(self.lo_que_cuenta(dia, historia).into_iter());
        Pasado {
            desde,
            hasta,
            hecho,
            meta,
            cumplido: hecho >= meta,
            tocaba: self.dias_de_escritura(desde, hasta, historia) > 0,
        }
    }
}

/// Lo que hizo una sesión después de pasar a otro periodo.
#[derive(Debug, Clone, PartialEq)]
pub struct SegundaParte {
    pub sesion: i64,
    pub empezo: Dia,
    /// El primer día del segundo periodo.
    pub dia: Dia,
    pub cantidad: f64,
    /// Si se ha pedido que cuente también ahí.
    pub marcada: bool,
}

/// Un periodo que ya ha acabado.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Pasado {
    pub desde: Dia,
    pub hasta: Dia,
    pub hecho: f64,
    pub meta: f64,
    pub cumplido: bool,
    /// Si había algún día de escritura. Uno libre no se ha incumplido.
    pub tocaba: bool,
}

/// El tiempo trabajado.
pub(crate) fn segundos<'a>(aportes: impl Iterator<Item = (Dia, &'a Aporte)>) -> i64 {
    aportes.map(|(_, aporte)| aporte.segundos).sum()
}

/// Cuántas sesiones finalizadas hay. La que cruza la medianoche cuenta una vez.
pub(crate) fn sesiones<'a>(aportes: impl Iterator<Item = (Dia, &'a Aporte)>) -> usize {
    aportes
        .filter(|(_, aporte)| aporte.finalizada)
        .filter_map(|(_, aporte)| aporte.sesion)
        .collect::<BTreeSet<_>>()
        .len()
}

/// En cuántos días distintos se escribió algo.
pub(crate) fn dias_escritos<'a>(aportes: impl Iterator<Item = (Dia, &'a Aporte)>) -> usize {
    aportes
        .filter(|(_, aporte)| aporte.escrito)
        .map(|(dia, _)| dia)
        .collect::<BTreeSet<_>>()
        .len()
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;

    pub fn dia(texto: &str) -> Dia {
        Dia::leer(texto).unwrap()
    }

    /// Un objetivo de avance, de lunes a viernes y con sesiones de media hora.
    pub fn objetivo(periodo: Periodo, plazos: Vec<Plazo>) -> Objetivo {
        Objetivo {
            medida: Medida::Avance,
            periodo,
            desde: dia("2026-12-01"),
            plazos,
            semana: [true, true, true, true, true, false, false],
            minutos_sesion: 30,
            ritmo_a_mano: None,
        }
    }

    /// Una sesión finalizada de media hora.
    pub fn aporte(sesion: i64, dia: Dia, cantidad: f64) -> Aporte {
        Aporte {
            sesion: Some(sesion),
            empezo: dia,
            dia,
            cantidad,
            segundos: 1_800,
            escrito: true,
            finalizada: true,
        }
    }

    pub fn historia(meta: f64, aportes: Vec<Aporte>) -> Historia {
        Historia {
            aportes,
            metas: vec![(dia("2026-01-01"), meta)],
            ..Historia::default()
        }
    }

    /// La sesión de 23:30 a 00:30 del documento: 600 palabras el primer día y 200 el segundo.
    fn de_dos_dias(primero: &str) -> Vec<Aporte> {
        let primero = dia(primero);
        let segundo = Aporte {
            empezo: primero,
            ..aporte(1, primero.mas(1), 200.0)
        };
        vec![aporte(1, primero, 600.0), segundo]
    }

    fn hecho(objetivo: &Objetivo, historia: &Historia, en: &str) -> f64 {
        objetivo.sumar(objetivo.lo_que_cuenta(dia(en), historia).into_iter())
    }

    #[test]
    fn la_sesion_de_dos_dias_es_del_primero_salvo_que_se_marque() {
        let diario = objetivo(Periodo::Diario, vec![]);
        let mut pasado = historia(500.0, de_dos_dias("2026-12-22"));
        assert_eq!(hecho(&diario, &pasado, "2026-12-22"), 800.0);
        assert_eq!(hecho(&diario, &pasado, "2026-12-23"), 0.0);

        pasado.marcadas = vec![(1, dia("2026-12-23"))];
        assert_eq!(hecho(&diario, &pasado, "2026-12-22"), 800.0);
        assert_eq!(hecho(&diario, &pasado, "2026-12-23"), 200.0);
        // En uno sin periodo se cuenta una sola vez.
        assert_eq!(
            hecho(&objetivo(Periodo::Unico, vec![]), &pasado, "2026-12-24"),
            800.0
        );
    }

    #[test]
    fn la_misma_regla_vale_entre_dos_semanas() {
        let semanal = objetivo(Periodo::Semanal, vec![]);
        // De domingo a lunes
        let mut pasado = historia(500.0, de_dos_dias("2026-12-20"));
        assert_eq!(hecho(&semanal, &pasado, "2026-12-20"), 800.0);
        assert_eq!(hecho(&semanal, &pasado, "2026-12-21"), 0.0);
        pasado.marcadas = vec![(1, dia("2026-12-21"))];
        assert_eq!(hecho(&semanal, &pasado, "2026-12-24"), 200.0);
        // Dentro de una misma semana no hay nada que marcar.
        let pasado = historia(500.0, de_dos_dias("2026-12-22"));
        assert_eq!(hecho(&semanal, &pasado, "2026-12-24"), 800.0);
    }

    #[test]
    fn cada_medida_suma_lo_suyo() {
        let mut aportes = de_dos_dias("2026-12-22");
        aportes.push(aporte(2, dia("2026-12-23"), 100.0));
        aportes.push(Aporte {
            finalizada: false,
            ..aporte(3, dia("2026-12-24"), 50.0)
        });
        let pasado = historia(1.0, aportes);
        for (medida, esperado) in [
            (Medida::Avance, 950.0),
            (Medida::Tiempo, 120.0),
            (Medida::Sesiones, 2.0),
            (Medida::Dias, 3.0),
        ] {
            let objetivo = Objetivo {
                medida,
                ..objetivo(Periodo::Unico, vec![])
            };
            assert_eq!(hecho(&objetivo, &pasado, "2026-12-24"), esperado);
        }
    }

    #[test]
    fn cambiar_la_meta_no_toca_los_dias_ya_cumplidos() {
        let diario = objetivo(Periodo::Diario, vec![]);
        let mut pasado = historia(500.0, vec![aporte(1, dia("2026-12-22"), 600.0)]);
        pasado.metas.push((dia("2026-12-23"), 1_000.0));
        pasado.libres.insert(dia("2026-12-21"));

        let anteriores = diario.anteriores(&pasado, dia("2026-12-24"), 3);
        let resumen: Vec<_> = anteriores
            .iter()
            .map(|uno| (uno.desde.to_string(), uno.meta, uno.cumplido, uno.tocaba))
            .collect();
        assert_eq!(
            resumen,
            [
                ("2026-12-23".into(), 1_000.0, false, true),
                ("2026-12-22".into(), 500.0, true, true),
                ("2026-12-21".into(), 500.0, false, false),
            ]
        );
        // Desde el 1 de diciembre no hay más de 23 días.
        assert_eq!(diario.anteriores(&pasado, dia("2026-12-24"), 99).len(), 23);
    }
}
