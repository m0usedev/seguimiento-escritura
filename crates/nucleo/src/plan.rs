//! Cuánto hay que hacer para llegar a la meta de un objetivo, y si se va bien.
//!
//! Casi todo se calcula con lo que había hecho al empezar el día. Por eso la cuota de hoy no
//! se mueve mientras se escribe, y hoy no cuenta como retraso hasta que acaba.

use std::collections::BTreeMap;

use serde::Serialize;

use crate::objetivo::{dias_escritos, segundos, sesiones};
use crate::{Aporte, Dia, Historia, Medida, Objetivo, Periodo, Plazo};

/// Lo que se puede alejar de la marca y seguir estando al día.
const MARGEN: f64 = 0.05;

/// Cuántas veces el ritmo habitual tiene que ser el necesario para estar en riesgo.
const RIESGO: f64 = 1.5;

/// Los días que se miran para saber el ritmo habitual, y las sesiones que hacen falta.
const DIAS_DEL_RITMO: i64 = 30;
const SESIONES_DEL_RITMO: usize = 2;

/// Las semanas que tiene un mes de media.
const SEMANAS_DEL_MES: f64 = 365.25 / 12.0 / 7.0;

/// Hasta dónde se busca una fecha: unos cien años. Más allá se da por imposible.
const DIAS_QUE_SE_BUSCAN: i64 = 36_525;

/// Cómo va un objetivo, o uno de sus plazos.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EstadoObjetivo {
    Cumplido,
    PorDelante,
    AlDia,
    ConRetraso,
    EnRiesgo,
    Agotado,
    /// No hay ningún plazo con el que comparar.
    SinPlazo,
    /// Empieza otro día.
    PorEmpezar,
}

/// El ritmo de los últimos 30 días. Vacío lo que todavía no se sabe.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Habitual {
    pub por_hora: Option<f64>,
    /// Entre todos los días de escritura, se escribiera o no.
    pub por_dia: Option<f64>,
    /// Solo entre los días en los que se escribió.
    pub por_dia_escrito: Option<f64>,
    /// Si no ha salido de las sesiones, sino que lo ha puesto el usuario.
    pub a_mano: bool,
}

/// El trabajo repartido de todas las formas a la vez. Vacío lo que no se puede saber.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Reparto {
    pub por_dia: Option<f64>,
    /// Lo que se tarda en hacer lo de un día, al ritmo habitual.
    pub minutos_al_dia: Option<f64>,
    pub por_semana: Option<f64>,
    pub por_mes: Option<f64>,
    pub por_hora: Option<f64>,
    pub por_sesion: Option<f64>,
    /// Cuántas sesiones hacen falta.
    pub sesiones: Option<f64>,
}

/// Un plazo, con lo gastado y lo que obliga a hacer.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct EstadoPlazo {
    pub plazo: Plazo,
    pub estado: EstadoObjetivo,
    /// En la unidad del plazo: días de escritura, horas o sesiones.
    pub total: f64,
    pub queda: f64,
    /// Dónde se debería estar al acabar el día de hoy.
    pub marca: f64,
    /// Lo que se lleva de ventaja o, si es negativo, de retraso.
    pub diferencia: f64,
    pub reparto: Reparto,
    /// El último día, si se sabe: el de la fecha límite o el que sale de un ritmo fijo.
    pub acaba: Option<Dia>,
    /// Lo que se gastaría del plazo al ritmo habitual, si no es una fecha.
    pub previsto: Option<f64>,
    /// Cuánto aprieta. Con varios plazos, manda el que más.
    #[serde(skip)]
    exigencia: f64,
}

/// Lo que toca hacer hoy.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Cuota {
    pub cantidad: f64,
    pub hecho: f64,
}

/// Todo lo que se enseña de un objetivo.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Situacion {
    pub estado: EstadoObjetivo,
    pub hecho: f64,
    pub meta: f64,
    /// Los días del periodo actual. Vacío si no tiene.
    pub periodo: Option<(Dia, Dia)>,
    /// Si hoy es un día de escritura.
    pub hoy_toca: bool,
    /// Vacía si no hay plazo o si el que manda no va por días.
    pub cuota: Option<Cuota>,
    /// Cuándo se acabaría al ritmo habitual.
    pub prevision: Option<Dia>,
    pub habitual: Habitual,
    /// Primero el que manda.
    pub plazos: Vec<EstadoPlazo>,
}

impl Situacion {
    /// Lo que se le pide a una sesión que empieza ahora: lo que queda de la cuota de hoy o, si
    /// el plazo no va por días, lo que toca por sesión. Vacío si no hay nada que pedir.
    pub fn para_una_sesion(&self) -> Option<f64> {
        if self.estado == EstadoObjetivo::Cumplido {
            return None;
        }
        let queda = match &self.cuota {
            Some(cuota) => cuota.cantidad - cuota.hecho,
            None => {
                let manda = self.plazos.first()?;
                manda.reparto.por_sesion?.min(self.meta - self.hecho)
            }
        };
        // Un resto de los decimales no es trabajo pendiente.
        Some(redondear_arriba(queda)).filter(|queda| *queda > 0.0)
    }
}

/// Las cifras de las que sale todo lo demás.
struct Cuentas<'a> {
    objetivo: &'a Objetivo,
    historia: &'a Historia,
    hoy: Dia,
    /// El primer día que cuenta en el periodo actual.
    primero: Dia,
    cuentan: Vec<(Dia, &'a Aporte)>,
    meta: f64,
    hecho: f64,
    /// Lo hecho al empezar el día.
    hecho_antes: f64,
    hoy_toca: bool,
    habitual: Habitual,
}

/// Cómo va un objetivo hoy.
pub fn situacion(objetivo: &Objetivo, historia: &Historia, hoy: Dia) -> Situacion {
    let periodo = objetivo.periodo.alrededor_de(hoy);
    let cuentas = Cuentas::hacer(objetivo, historia, hoy);
    let cumplido = cuentas.hecho >= cuentas.meta;

    // En los que tienen periodo, el plazo es que se acabe.
    let plazos = match periodo {
        Some((_, ultimo)) => vec![Plazo::Fecha(ultimo)],
        None => objetivo.plazos.clone(),
    };
    let mut plazos: Vec<EstadoPlazo> = plazos
        .into_iter()
        .map(|plazo| cuentas.estado_del_plazo(plazo))
        .collect();
    // De más a menos exigente. `total_cmp` ordena también los infinitos.
    plazos.sort_by(|uno, otro| otro.exigencia.total_cmp(&uno.exigencia));

    let manda = plazos.first();
    let estado = if cumplido {
        EstadoObjetivo::Cumplido
    } else if hoy < objetivo.desde {
        EstadoObjetivo::PorEmpezar
    } else {
        manda.map_or(EstadoObjetivo::SinPlazo, |plazo| plazo.estado)
    };
    let cuota = manda
        .filter(|plazo| plazo.estado != EstadoObjetivo::Agotado)
        .and_then(|plazo| match plazo.plazo {
            Plazo::Horas(_) | Plazo::Sesiones(_) => None,
            _ if !cuentas.hoy_toca => Some(0.0),
            _ => plazo
                .reparto
                .por_dia
                .map(|por_dia| cuentas.en_un_dia(por_dia, hoy)),
        })
        .map(|cantidad| Cuota {
            cantidad,
            hecho: cuentas.hecho - cuentas.hecho_antes,
        });
    Situacion {
        estado,
        hecho: cuentas.hecho,
        meta: cuentas.meta,
        periodo,
        hoy_toca: cuentas.hoy_toca,
        cuota,
        prevision: (!cumplido).then(|| cuentas.prevision()).flatten(),
        habitual: cuentas.habitual,
        plazos,
    }
}

/// Lo que toca hacer cada día entre dos, visto desde hoy. Solo salen los que tienen trabajo.
///
/// En los días que ya han pasado no toca nada: de ellos importa lo que se hizo. Tampoco hay
/// nada que repartir sin un plazo que vaya por días, como cuando solo se limitan las horas.
pub fn agenda(
    objetivo: &Objetivo,
    historia: &Historia,
    hoy: Dia,
    (desde, hasta): (Dia, Dia),
) -> BTreeMap<Dia, f64> {
    let mut agenda = BTreeMap::new();
    let mut dia = desde.max(hoy).max(objetivo.desde);
    while dia <= hasta {
        // Los periodos que aún no han empezado se miran como si hoy fuera su primer día.
        let (primero, ultimo) = objetivo.tramo(dia);
        let cuentas = Cuentas::hacer(objetivo, historia, hoy.max(primero));
        let tramo = cuentas.por_dia_hasta(ultimo);
        let fin = ultimo.min(hasta);
        if let Some((por_dia, acaba)) = tramo {
            let suyos = dia.hasta(fin.min(acaba));
            agenda.extend(
                suyos
                    .filter(|dia| objetivo.toca(*dia, historia))
                    .map(|dia| (dia, cuentas.en_un_dia(por_dia, dia))),
            );
        }
        dia = fin.mas(1);
    }
    agenda
}

/// Lo que tocaba hacer en cada día ya pasado, entre dos: la cuota que tenía al empezar, con lo
/// hecho hasta entonces y el plan de ahora. Solo salen los que tenían trabajo.
pub fn lo_que_tocaba(
    objetivo: &Objetivo,
    historia: &Historia,
    hoy: Dia,
    (desde, hasta): (Dia, Dia),
) -> BTreeMap<Dia, f64> {
    desde
        .max(objetivo.desde)
        .hasta(hasta.min(hoy.mas(-1)))
        .filter(|dia| objetivo.toca(*dia, historia))
        .filter_map(|dia| {
            let mut entonces = historia.clone();
            entonces.aportes.retain(|aporte| aporte.dia < dia);
            let suyo = agenda(objetivo, &entonces, dia, (dia, dia));
            suyo.into_iter().find(|(_, cuanto)| *cuanto > 0.0)
        })
        .collect()
}

impl<'a> Cuentas<'a> {
    fn hacer(objetivo: &'a Objetivo, historia: &'a Historia, hoy: Dia) -> Self {
        let cuentan = objetivo.lo_que_cuenta(hoy, historia);
        let antes = cuentan.iter().copied().filter(|(dia, _)| *dia < hoy);
        Self {
            objetivo,
            historia,
            hoy,
            primero: objetivo.tramo(hoy).0,
            meta: objetivo.meta_de(hoy, historia),
            hecho: historia.inicial + objetivo.sumar(cuentan.iter().copied()),
            hecho_antes: historia.inicial + objetivo.sumar(antes),
            hoy_toca: hoy >= objetivo.desde && objetivo.toca(hoy, historia),
            habitual: ritmo_habitual(objetivo, historia, hoy),
            cuentan,
        }
    }

    /// Lo que faltaba al empezar el día.
    fn falta(&self) -> f64 {
        (self.meta - self.hecho_antes).max(0.0)
    }

    /// Lo que toca en un día, que puede tener el trabajo de varios. Nunca más de lo que falta.
    fn en_un_dia(&self, por_dia: f64, dia: Dia) -> f64 {
        let jornadas = self.objetivo.jornadas(dia, self.historia) as f64;
        (por_dia * jornadas).min(self.falta())
    }

    /// El primer día en el que se puede trabajar.
    fn empieza(&self) -> Dia {
        self.hoy.max(self.primero)
    }

    /// Los días de escritura que hay entre dos.
    fn dias(&self, desde: Dia, hasta: Dia) -> f64 {
        self.objetivo.dias_de_escritura(desde, hasta, self.historia) as f64
    }

    /// Lo gastado de un plazo por días de escritura al empezar el de hoy.
    fn dias_gastados(&self) -> f64 {
        let antes = self.cuentan.iter().copied();
        dias_escritos(antes.filter(|(dia, _)| *dia < self.hoy)) as f64
    }

    /// El día en el que se acaba si hacen falta tantos días de escritura.
    fn fecha_tras(&self, dias: f64) -> Option<Dia> {
        let dias = redondear_arriba(dias).max(1.0);
        let desde = self.empieza();
        // Se van sumando los días hasta que hay bastantes: alguno puede valer por varios.
        let mut suma = 0.0;
        desde.hasta(desde.mas(DIAS_QUE_SE_BUSCAN)).find(|dia| {
            suma += self.objetivo.jornadas(*dia, self.historia) as f64;
            suma >= dias
        })
    }

    /// Lo que toca cada día de escritura y hasta cuándo, según el plazo que más aprieta de los
    /// que van por días. `ultimo` es el último día del periodo, si lo hay.
    fn por_dia_hasta(&self, ultimo: Dia) -> Option<(f64, Dia)> {
        if self.hecho >= self.meta {
            return None;
        }
        let plazos = match self.objetivo.periodo {
            Periodo::Unico => self.objetivo.plazos.clone(),
            _ => vec![Plazo::Fecha(ultimo)],
        };
        plazos
            .into_iter()
            .map(|plazo| self.estado_del_plazo(plazo))
            .filter_map(|estado| {
                let acaba = estado.acaba.or_else(|| self.fecha_tras(estado.queda));
                Some((estado.reparto.por_dia?, acaba?))
            })
            .max_by(|(uno, _), (otro, _)| uno.total_cmp(otro))
    }

    fn prevision(&self) -> Option<Dia> {
        self.fecha_tras(self.falta() / self.habitual.por_dia?)
    }

    /// Lo gastado, lo que queda y lo que obliga a hacer un plazo.
    fn estado_del_plazo(&self, plazo: Plazo) -> EstadoPlazo {
        let hoy = if self.hoy_toca {
            self.objetivo.jornadas(self.hoy, self.historia) as f64
        } else {
            0.0
        };
        // Con cada plazo: el total, lo gastado al empezar hoy, lo que se gasta hoy y si ya
        // no queda nada. Todo en su unidad.
        let (total, gastado, de_hoy, agotado) = match plazo {
            Plazo::Fecha(ultimo) => {
                let total = self.dias(self.primero, ultimo);
                let queda = self.dias(self.empieza(), ultimo);
                (total, total - queda, hoy, self.hoy > ultimo)
            }
            Plazo::DiasEscritura(total) => {
                let gastado = self.dias_gastados();
                // Es un solo día, aunque se haga en él el trabajo de varios.
                (total, gastado, hoy.min(1.0), gastado >= total)
            }
            Plazo::Horas(total) => {
                let gastado = segundos(self.cuentan.iter().copied()) as f64 / 3_600.0;
                (total, gastado, 0.0, gastado >= total)
            }
            Plazo::Sesiones(total) => {
                let gastado = sesiones(self.cuentan.iter().copied()) as f64;
                (total, gastado, 0.0, gastado >= total)
            }
            // El total son los días que hacen falta a ese ritmo.
            Plazo::RitmoDiario(_) | Plazo::RitmoSemanal(_) => {
                let total = (self.meta - self.historia.inicial) / self.ritmo_fijo(plazo);
                let gastado = self.dias(self.primero, self.hoy.mas(-1)).min(total);
                (total, gastado, hoy, false)
            }
        };
        let queda = (total - gastado).max(0.0);
        // Un día, una semana o un mes enteros libres no piden nada, así que no hay retraso.
        let todo_libre = total == 0.0 && self.objetivo.periodo != Periodo::Unico;
        let necesario = match plazo {
            _ if todo_libre => 0.0,
            Plazo::RitmoDiario(_) | Plazo::RitmoSemanal(_) => self.ritmo_fijo(plazo),
            _ => self.falta() / queda,
        };
        let marca_en = |gastado: f64| {
            let parte = if total > 0.0 {
                gastado / total
            } else if todo_libre {
                0.0
            } else {
                1.0
            };
            self.historia.inicial + (self.meta - self.historia.inicial) * parte.min(1.0)
        };
        let (marca_antes, marca) = (marca_en(gastado), marca_en(gastado + de_hoy));

        let habitual = self.habitual_para(plazo);
        let estado = self.estado(plazo, agotado, necesario, habitual, (marca_antes, marca));
        let sin_retraso = (self.meta - self.historia.inicial) / total;
        EstadoPlazo {
            plazo,
            estado,
            total,
            queda,
            marca,
            diferencia: if self.hecho > marca {
                self.hecho - marca
            } else {
                (self.hecho - marca_antes).min(0.0)
            },
            reparto: self.reparto(plazo, necesario, queda),
            acaba: match plazo {
                Plazo::Fecha(ultimo) => Some(ultimo),
                Plazo::RitmoDiario(_) | Plazo::RitmoSemanal(_) => {
                    self.fecha_tras(self.falta() / necesario)
                }
                _ => None,
            },
            previsto: match plazo {
                Plazo::Horas(_) | Plazo::Sesiones(_) | Plazo::DiasEscritura(_) => {
                    habitual.map(|habitual| gastado + self.falta() / habitual)
                }
                _ => None,
            },
            // Lo que hay que hacer frente a lo que se suele hacer o, si no se sabe, frente a
            // lo que habría hecho falta sin retrasos.
            exigencia: if agotado {
                f64::INFINITY
            } else {
                necesario / habitual.unwrap_or(sin_retraso)
            },
        }
    }

    fn estado(
        &self,
        plazo: Plazo,
        agotado: bool,
        necesario: f64,
        habitual: Option<f64>,
        (marca_antes, marca): (f64, f64),
    ) -> EstadoObjetivo {
        // Un ritmo fijo no tiene límite que ampliar, y uno diario vuelve a empezar mañana.
        let puede_peligrar = self.objetivo.periodo != Periodo::Diario
            && !matches!(plazo, Plazo::RitmoDiario(_) | Plazo::RitmoSemanal(_));
        let demasiado = habitual.is_some_and(|habitual| necesario > habitual * RIESGO);

        if self.hecho >= self.meta {
            EstadoObjetivo::Cumplido
        } else if agotado {
            EstadoObjetivo::Agotado
        } else if puede_peligrar && (demasiado || necesario.is_infinite()) {
            EstadoObjetivo::EnRiesgo
        } else if self.hecho < marca_antes * (1.0 - MARGEN) {
            EstadoObjetivo::ConRetraso
        } else if self.hecho > marca * (1.0 + MARGEN) {
            EstadoObjetivo::PorDelante
        } else {
            EstadoObjetivo::AlDia
        }
    }

    /// Lo que pide al día un plazo de ritmo fijo. El semanal se reparte entre sus días.
    fn ritmo_fijo(&self, plazo: Plazo) -> f64 {
        match plazo {
            Plazo::RitmoSemanal(ritmo) => ritmo / self.dias_por_semana(),
            Plazo::RitmoDiario(ritmo) => ritmo,
            _ => unreachable!("solo se pide de los ritmos fijos"),
        }
    }

    fn dias_por_semana(&self) -> f64 {
        self.objetivo.semana.iter().filter(|toca| **toca).count() as f64
    }

    /// Lo que dura una sesión, en horas.
    fn horas_de_sesion(&self) -> f64 {
        self.objetivo.minutos_sesion as f64 / 60.0
    }

    /// Lo que se suele hacer en cada unidad de ese plazo.
    fn habitual_para(&self, plazo: Plazo) -> Option<f64> {
        match plazo {
            Plazo::Horas(_) => self.habitual.por_hora,
            Plazo::Sesiones(_) => Some(self.habitual.por_hora? * self.horas_de_sesion()),
            Plazo::DiasEscritura(_) => self.habitual.por_dia_escrito,
            _ => self.habitual.por_dia,
        }
    }

    /// Reparte el trabajo. `necesario` es lo que hay que hacer en cada unidad del plazo.
    fn reparto(&self, plazo: Plazo, necesario: f64, queda: f64) -> Reparto {
        // Sin días por delante no hay entre qué repartir.
        if !necesario.is_finite() || necesario == 0.0 {
            return Reparto::default();
        }
        let falta = self.falta();
        let horas = self.horas_de_sesion();
        match plazo {
            Plazo::Horas(_) => Reparto {
                por_hora: Some(necesario),
                por_sesion: Some(necesario * horas),
                sesiones: Some(queda / horas),
                ..Reparto::default()
            },
            Plazo::Sesiones(_) => Reparto {
                por_hora: Some(necesario / horas),
                por_sesion: Some(necesario),
                sesiones: Some(queda),
                ..Reparto::default()
            },
            _ => {
                let por_dia = necesario.min(falta);
                let por_semana = necesario * self.dias_por_semana();
                let por_hora = self.habitual.por_hora;
                Reparto {
                    por_dia: Some(por_dia),
                    // Si lo que se mide es el tiempo, serían los mismos minutos otra vez.
                    minutos_al_dia: por_hora
                        .filter(|_| self.objetivo.medida != Medida::Tiempo)
                        .map(|por_hora| por_dia / por_hora * 60.0),
                    por_semana: Some(por_semana.min(falta)),
                    por_mes: Some((por_semana * SEMANAS_DEL_MES).min(falta)),
                    sesiones: por_hora.map(|por_hora| falta / (por_hora * horas)),
                    ..Reparto::default()
                }
            }
        }
    }
}

/// La media de los últimos 30 días con los mismos filtros. Con pocas sesiones no dice nada, y
/// vale lo que haya puesto el usuario.
fn ritmo_habitual(objetivo: &Objetivo, historia: &Historia, hoy: Dia) -> Habitual {
    let primero = historia.aportes.iter().map(|aporte| aporte.dia).min();
    let desde = hoy
        .mas(-DIAS_DEL_RITMO)
        .max(primero.unwrap_or(hoy))
        .min(hoy);
    let recientes = || {
        let todos = historia.aportes.iter().map(|aporte| (aporte.dia, aporte));
        todos.filter(move |(dia, _)| (desde..=hoy).contains(dia))
    };
    // Una sesión no dura siempre lo mismo ni se hace en un solo programa: en las medidas que
    // no son cantidades, «por hora» no significa nada.
    let tiene_ritmo = !matches!(objetivo.medida, Medida::Sesiones | Medida::Dias);
    if sesiones(recientes()) < SESIONES_DEL_RITMO {
        return Habitual {
            por_hora: match objetivo.medida {
                Medida::Tiempo => Some(60.0),
                _ => objetivo.ritmo_a_mano.filter(|_| tiene_ritmo),
            },
            a_mano: true,
            ..Habitual::default()
        };
    }

    // Lo escrito sin sesión no tiene tiempo, así que no sirve para el ritmo por hora.
    let con_sesion = || recientes().filter(|(_, aporte)| aporte.sesion.is_some());
    let horas = segundos(con_sesion()) as f64 / 3_600.0;
    // Hoy no ha acabado y bajaría la media de los días. Solo cuenta si no hay ninguno antes.
    let ultimo = if desde == hoy { hoy } else { hoy.mas(-1) };
    let hasta_el_ultimo = || recientes().filter(|(dia, _)| *dia <= ultimo);
    let hecho = objetivo.sumar(hasta_el_ultimo());
    let dias = objetivo.dias_de_escritura(desde, ultimo, historia) as f64;
    Habitual {
        por_hora: media(objetivo.sumar(con_sesion()), horas).filter(|_| tiene_ritmo),
        por_dia: media(hecho, dias),
        por_dia_escrito: media(hecho, dias_escritos(hasta_el_ultimo()) as f64),
        a_mano: false,
    }
}

/// Una media. Vacía si no hay entre qué repartir o si no se ha avanzado nada.
fn media(cantidad: f64, entre: f64) -> Option<f64> {
    (cantidad > 0.0 && entre > 0.0).then_some(cantidad / entre)
}

/// Redondea hacia arriba sin que un resto de los decimales sume uno de más.
fn redondear_arriba(numero: f64) -> f64 {
    (numero - 1e-9).ceil()
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::objetivo::pruebas::{aporte, dia, historia, objetivo};

    const HOY: &str = "2026-12-24";

    /// Pepe Molina: 42.300 de 100.000 palabras, de lunes a viernes y con el ritmo puesto a
    /// mano en 600 palabras por hora.
    fn pepe(plazos: Vec<Plazo>) -> (Objetivo, Historia) {
        let objetivo = Objetivo {
            medida: Medida::Total,
            desde: dia(HOY),
            ritmo_a_mano: Some(600.0),
            ..objetivo(Periodo::Unico, plazos)
        };
        let historia = Historia {
            inicial: 42_300.0,
            ..historia(100_000.0, vec![])
        };
        (objetivo, historia)
    }

    /// Pepe Molina con algo gastado: tantas sesiones de esos segundos, una al día y sin
    /// ninguna palabra que cambie lo que falta.
    fn pepe_gastado(plazo: Plazo, cuantas: i64, segundos: i64) -> EstadoPlazo {
        let (mut objetivo, mut historia) = pepe(vec![plazo]);
        objetivo.desde = dia("2026-01-01");
        historia.aportes = (0..cuantas)
            .map(|numero| Aporte {
                segundos,
                ..aporte(numero, dia("2026-01-01").mas(numero), 0.0)
            })
            .collect();
        situacion(&objetivo, &historia, dia(HOY)).plazos.remove(0)
    }

    fn arriba(numero: Option<f64>) -> f64 {
        redondear_arriba(numero.unwrap())
    }

    #[test]
    fn el_plan_del_documento_con_fecha() {
        let (objetivo, historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        let plazo = &hoy.plazos[0];
        assert_eq!(plazo.queda, 135.0);
        assert_eq!(arriba(plazo.reparto.por_dia), 428.0);
        assert_eq!(arriba(plazo.reparto.minutos_al_dia), 43.0);
        assert_eq!(arriba(plazo.reparto.por_semana), 2_138.0);
        assert_eq!(arriba(plazo.reparto.sesiones), 193.0);
        assert_eq!(hoy.estado, EstadoObjetivo::AlDia);
        assert_eq!(arriba(hoy.cuota.map(|cuota| cuota.cantidad)), 428.0);
        // Con el ritmo a mano no se sabe cuánto se hace al día.
        assert_eq!(hoy.prevision, None);
    }

    #[test]
    fn el_plan_del_documento_con_los_demas_plazos() {
        let horas = pepe_gastado(Plazo::Horas(100.0), 36, 3_600);
        assert_eq!(horas.queda, 64.0);
        assert_eq!(arriba(horas.reparto.por_hora), 902.0);
        assert_eq!(arriba(horas.reparto.por_sesion), 451.0);

        let sesiones = pepe_gastado(Plazo::Sesiones(150.0), 40, 1_800);
        assert_eq!(sesiones.queda, 110.0);
        assert_eq!(arriba(sesiones.reparto.por_sesion), 525.0);

        let dias = pepe_gastado(Plazo::DiasEscritura(120.0), 30, 1_800);
        assert_eq!(dias.queda, 90.0);
        assert_eq!(arriba(dias.reparto.por_dia), 642.0);
        assert_eq!(arriba(dias.reparto.minutos_al_dia), 65.0);
    }

    #[test]
    fn el_plan_del_documento_con_ritmo_fijo() {
        for ritmo in [Plazo::RitmoDiario(500.0), Plazo::RitmoSemanal(2_500.0)] {
            let (objetivo, historia) = pepe(vec![ritmo]);
            let plazo = &situacion(&objetivo, &historia, dia(HOY)).plazos[0];
            assert_eq!(redondear_arriba(plazo.queda), 116.0);
            assert_eq!(plazo.acaba, Some(dia("2027-06-03")));
            assert_eq!(plazo.reparto.por_dia, Some(500.0));
        }
    }

    /// Los días de escritura anteriores a hoy, con esas palabras en cada uno.
    fn al_ritmo_de(palabras: f64) -> Vec<Aporte> {
        dia("2026-11-24")
            .hasta(dia("2026-12-23"))
            .filter(|dia| dia.de_la_semana() < 5)
            .enumerate()
            .map(|(numero, dia)| aporte(numero as i64, dia, palabras))
            .collect()
    }

    #[test]
    fn la_prevision_del_documento_llega_42_dias_tarde() {
        let (objetivo, mut historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        historia.aportes = al_ritmo_de(350.0);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.habitual.por_dia, Some(350.0));
        assert_eq!(hoy.habitual.por_hora, Some(700.0));
        let prevision = hoy.prevision.unwrap();
        assert_eq!(prevision, dia("2027-08-11"));
        assert_eq!(prevision.desde(dia("2027-06-30")), 42);
        // 428 no llega a ser un 50 % más que 350.
        assert_eq!(hoy.estado, EstadoObjetivo::AlDia);
    }

    /// Un mes de trabajo: 20 días de escritura para 10.000 palabras, 500 cada día. Hoy es el
    /// undécimo, así que la marca está en 5.000 al empezar y en 5.500 al acabar.
    fn a_mitad(hecho_antes: f64, hecho_hoy: f64) -> Situacion {
        let objetivo = Objetivo {
            desde: dia("2026-12-07"),
            ..objetivo(Periodo::Unico, vec![Plazo::Fecha(dia("2027-01-01"))])
        };
        let aportes = vec![
            aporte(1, dia("2026-12-08"), hecho_antes),
            aporte(2, dia("2026-12-21"), hecho_hoy),
        ];
        let historia = historia(10_000.0, aportes);
        situacion(&objetivo, &historia, dia("2026-12-21"))
    }

    #[test]
    fn el_estado_sale_de_la_marca_con_un_cinco_por_ciento_de_margen() {
        use EstadoObjetivo::*;
        for (antes, hoy, esperado) in [
            (4_750.0, 0.0, AlDia),
            (4_749.0, 0.0, ConRetraso),
            // Lo que falta para hoy no es retraso hasta que acaba el día.
            (5_000.0, 0.0, AlDia),
            (5_000.0, 775.0, AlDia),
            (5_000.0, 776.0, PorDelante),
            (5_000.0, 5_000.0, Cumplido),
        ] {
            assert_eq!(a_mitad(antes, hoy).estado, esperado, "{antes} y {hoy}");
        }
        assert_eq!(a_mitad(4_000.0, 0.0).plazos[0].diferencia, -1_000.0);
        assert_eq!(a_mitad(5_000.0, 1_500.0).plazos[0].diferencia, 1_000.0);
        assert_eq!(a_mitad(5_000.0, 200.0).plazos[0].diferencia, 0.0);
    }

    #[test]
    fn la_cuota_no_se_mueve_mientras_se_escribe() {
        let antes = a_mitad(4_000.0, 0.0);
        let despues = a_mitad(4_000.0, 450.0);
        let al_dia = |hoy: &Situacion| hoy.plazos[0].reparto.por_dia;
        assert_eq!(al_dia(&antes), al_dia(&despues));
        let cuota = despues.cuota.unwrap();
        assert_eq!((cuota.cantidad, cuota.hecho), (600.0, 450.0));
    }

    #[test]
    fn una_sesion_pide_lo_que_queda_para_hoy() {
        let (objetivo, mut historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        let pide = |objetivo: &Objetivo, historia: &Historia, hoy: &str| {
            situacion(objetivo, historia, dia(hoy)).para_una_sesion()
        };
        assert_eq!(pide(&objetivo, &historia, HOY), Some(428.0));
        // Con 120 hechas quedan 308. Con la cuota hecha, nada.
        historia.aportes = vec![aporte(1, dia(HOY), 120.0)];
        assert_eq!(pide(&objetivo, &historia, HOY), Some(308.0));
        historia.aportes = vec![aporte(1, dia(HOY), 500.0)];
        assert_eq!(pide(&objetivo, &historia, HOY), None);
        // Un sábado no toca escribir.
        assert_eq!(pide(&objetivo, &historia, "2026-12-26"), None);
    }

    #[test]
    fn una_sesion_pide_su_parte_si_el_plazo_no_va_por_dias() {
        let (objetivo, historia) = pepe(vec![Plazo::Sesiones(110.0)]);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.para_una_sesion(), Some(525.0));
        let (objetivo, historia) = pepe(vec![]);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.para_una_sesion(), None);
    }

    #[test]
    fn en_riesgo_si_hace_falta_mucho_mas_de_lo_habitual() {
        let (objetivo, mut historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        historia.aportes = al_ritmo_de(280.0);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.estado, EstadoObjetivo::EnRiesgo);
        // Se propone una fecha realista.
        assert!(hoy.prevision.unwrap() > dia("2027-06-30"));
    }

    #[test]
    fn los_dias_libres_no_tienen_trabajo_pero_cuentan() {
        let (objetivo, mut historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        historia.libres.insert(dia(HOY));
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.plazos[0].queda, 134.0);
        assert!(!hoy.hoy_toca);
        assert_eq!(hoy.cuota.unwrap().cantidad, 0.0);

        historia.aportes = vec![aporte(1, dia(HOY), 700.0)];
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.hecho, 43_000.0);
    }

    #[test]
    fn se_agota_el_dia_despues_y_nada_se_cierra_solo() {
        let (objetivo, historia) = pepe(vec![Plazo::Fecha(dia(HOY))]);
        let ultimo_dia = situacion(&objetivo, &historia, dia(HOY));
        assert_ne!(ultimo_dia.estado, EstadoObjetivo::Agotado);
        let despues = situacion(&objetivo, &historia, dia("2026-12-25"));
        assert_eq!(despues.estado, EstadoObjetivo::Agotado);
        assert_eq!(despues.cuota, None);
        assert_eq!(despues.hecho, 42_300.0);
        // Un fin de semana antes de la fecha no queda ningún día, pero aún no se ha agotado.
        let (objetivo, historia) = pepe(vec![Plazo::Fecha(dia("2026-12-27"))]);
        let sabado = situacion(&objetivo, &historia, dia("2026-12-26"));
        assert_eq!(sabado.estado, EstadoObjetivo::EnRiesgo);
        assert_eq!(sabado.plazos[0].reparto, Reparto::default());
    }

    #[test]
    fn con_varios_plazos_manda_el_mas_exigente() {
        let lejos = Plazo::Fecha(dia("2027-12-31"));
        let (objetivo, mut historia) = pepe(vec![lejos, Plazo::Horas(40.0)]);
        historia.aportes = al_ritmo_de(350.0);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        // Hacen falta más de 1.400 palabras por hora y se suelen hacer 700.
        assert_eq!(hoy.plazos[0].plazo, Plazo::Horas(40.0));
        assert_eq!(hoy.estado, EstadoObjetivo::EnRiesgo);
        assert_eq!(hoy.plazos[1].estado, EstadoObjetivo::AlDia);
    }

    #[test]
    fn los_que_tienen_periodo_reparten_hasta_que_acaba() {
        // Jueves: quedan hoy y mañana para 1.500 palabras.
        let semanal = objetivo(Periodo::Semanal, vec![]);
        let pasado = historia(
            2_500.0,
            vec![
                aporte(1, dia("2026-12-18"), 9_000.0),
                aporte(2, dia("2026-12-21"), 1_000.0),
                aporte(3, dia(HOY), 300.0),
            ],
        );
        let hoy = situacion(&semanal, &pasado, dia(HOY));
        assert_eq!(hoy.hecho, 1_300.0);
        let cuota = hoy.cuota.unwrap();
        assert_eq!((cuota.cantidad, cuota.hecho), (750.0, 300.0));

        let diario = objetivo(Periodo::Diario, vec![]);
        let hoy = situacion(&diario, &pasado, dia(HOY));
        assert_eq!((hoy.hecho, hoy.estado), (300.0, EstadoObjetivo::AlDia));
        assert_eq!(hoy.cuota.unwrap().cantidad, 2_500.0);
    }

    #[test]
    fn el_tiempo_se_planea_en_minutos() {
        let objetivo = Objetivo {
            medida: Medida::Tiempo,
            desde: dia(HOY),
            ..objetivo(Periodo::Unico, vec![Plazo::Fecha(dia("2027-06-30"))])
        };
        // 50 horas
        let hoy = situacion(&objetivo, &historia(3_000.0, vec![]), dia(HOY));
        let reparto = &hoy.plazos[0].reparto;
        assert_eq!(arriba(reparto.por_dia), 23.0);
        assert_eq!(reparto.sesiones, Some(100.0));
        assert_eq!(reparto.minutos_al_dia, None);
    }

    #[test]
    fn sin_plazo_o_sin_empezar_no_hay_con_que_comparar() {
        let (objetivo, historia) = pepe(vec![]);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!((hoy.estado, hoy.cuota), (EstadoObjetivo::SinPlazo, None));

        let (mut objetivo, historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        objetivo.desde = dia("2027-01-04");
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.estado, EstadoObjetivo::PorEmpezar);
        assert_eq!(hoy.plazos[0].queda, 128.0);
        assert!(!hoy.hoy_toca);
    }

    #[test]
    fn el_ritmo_sale_con_dos_sesiones() {
        let objetivo = objetivo(Periodo::Unico, vec![]);
        let mut aportes = al_ritmo_de(350.0);
        aportes.truncate(1);
        let pocas = historia(1_000.0, aportes);
        let hoy = situacion(&objetivo, &pocas, dia(HOY));
        assert_eq!(
            hoy.habitual,
            Habitual {
                a_mano: true,
                ..Habitual::default()
            }
        );

        // La media sale de los días que han pasado desde la primera, no de 30.
        let dos = vec![
            aporte(1, dia("2026-12-21"), 200.0),
            aporte(2, dia("2026-12-23"), 400.0),
        ];
        let hoy = situacion(&objetivo, &historia(2_600.0, dos), dia(HOY));
        assert_eq!(hoy.habitual.por_hora, Some(600.0));
        assert_eq!(hoy.habitual.por_dia, Some(200.0));
        assert_eq!(hoy.habitual.por_dia_escrito, Some(300.0));
        assert!(hoy.prevision.is_some());

        // Si las dos son de hoy, hoy es lo único que hay para saberlo.
        let hoy_mismo = vec![aporte(1, dia(HOY), 200.0), aporte(2, dia(HOY), 100.0)];
        let hoy = situacion(&objetivo, &historia(1_000.0, hoy_mismo), dia(HOY));
        assert_eq!(hoy.habitual.por_dia, Some(300.0));
    }

    /// Los días con trabajo y cuánto, redondeado, entre dos fechas.
    fn agenda_de(
        objetivo: &Objetivo,
        historia: &Historia,
        (desde, hasta): (&str, &str),
    ) -> Vec<(String, f64)> {
        agenda(objetivo, historia, dia(HOY), (dia(desde), dia(hasta)))
            .into_iter()
            .map(|(dia, cuanto)| (dia.to_string(), redondear_arriba(cuanto)))
            .collect()
    }

    #[test]
    fn la_agenda_dice_que_dias_hay_trabajo_y_cuanto() {
        let (objetivo, mut historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        historia.libres.insert(dia("2026-12-28"));
        // Jueves 24 y viernes 25; ni el fin de semana ni el lunes libre; martes 29.
        let dias = agenda_de(&objetivo, &historia, ("2026-12-01", "2026-12-29"));
        let esperado = ["2026-12-24", "2026-12-25", "2026-12-29"];
        assert_eq!(dias, esperado.map(|dia| (dia.to_string(), 431.0)));
        // Pasada la fecha límite no toca nada.
        let julio = agenda_de(&objetivo, &historia, ("2027-06-30", "2027-07-31"));
        assert_eq!(julio.len(), 1);
    }

    #[test]
    fn los_dias_pasados_dicen_lo_que_tocaba() {
        let tramo = (dia("2026-12-01"), dia("2026-12-31"));
        let diario = objetivo(Periodo::Diario, vec![]);
        let hecho = historia(500.0, vec![aporte(1, dia("2026-12-22"), 800.0)]);
        // Lunes, martes y miércoles, se cumpliera o no. Hoy ya lo dice la agenda.
        let desde = diario.desde.max(dia("2026-12-21"));
        let dias = lo_que_tocaba(&diario, &hecho, dia(HOY), (desde, tramo.1));
        assert_eq!(dias.len() as i64, dia(HOY).desde(desde));
        assert!(dias.values().all(|cuanto| *cuanto == 500.0));

        // En uno semanal, lo que quedaba: 2.500 entre cinco días y, tras hacerlo todo, nada.
        let semanal = objetivo(Periodo::Semanal, vec![]);
        let hecho = historia(2_500.0, vec![aporte(1, dia("2026-12-22"), 2_500.0)]);
        let dias = lo_que_tocaba(&semanal, &hecho, dia(HOY), (dia("2026-12-21"), tramo.1));
        assert_eq!(dias.get(&dia("2026-12-22")), Some(&625.0));
        assert_eq!(dias.get(&dia("2026-12-23")), None);
        // Sin nada que repartir por días, tampoco tocaba nada.
        let (sin_plazo, historia) = pepe(vec![]);
        assert!(lo_que_tocaba(&sin_plazo, &historia, dia(HOY), tramo).is_empty());
    }

    #[test]
    fn la_agenda_de_cada_plazo() {
        let mes = ("2026-12-24", "2027-12-31");
        for (plazo, cuantos) in [
            (Plazo::DiasEscritura(120.0), 120),
            (Plazo::RitmoDiario(500.0), 116),
            // Con estos no se sabe qué días se gastarán.
            (Plazo::Horas(100.0), 0),
            (Plazo::Sesiones(150.0), 0),
        ] {
            let (objetivo, historia) = pepe(vec![plazo]);
            assert_eq!(agenda_de(&objetivo, &historia, mes).len(), cuantos);
        }
        let (objetivo, historia) = pepe(vec![]);
        assert_eq!(agenda_de(&objetivo, &historia, mes), []);
        // Aunque aprieten más las horas, la fecha dice qué días tocan.
        let juntos = vec![Plazo::Horas(1.0), Plazo::Fecha(dia("2026-12-25"))];
        let (objetivo, historia) = pepe(juntos);
        assert_eq!(agenda_de(&objetivo, &historia, mes).len(), 2);
    }

    #[test]
    fn la_agenda_de_los_que_se_repiten() {
        let mes = ("2026-12-21", "2026-12-31");
        let diario = objetivo(Periodo::Diario, vec![]);
        let dias = agenda_de(&diario, &historia(500.0, vec![]), mes);
        assert_eq!(dias.len(), 6);
        assert!(dias.iter().all(|(_, cuanto)| *cuanto == 500.0));

        // Esta semana queda hoy y mañana para 1.500; la que viene, 2.500 entre cinco días.
        let semanal = objetivo(Periodo::Semanal, vec![]);
        let hecho = historia(2_500.0, vec![aporte(1, dia("2026-12-21"), 1_000.0)]);
        let dias: Vec<f64> = agenda_de(&semanal, &hecho, mes)
            .into_iter()
            .map(|(_, cuanto)| cuanto)
            .collect();
        assert_eq!(dias, [750.0, 750.0, 500.0, 500.0, 500.0, 500.0]);

        // Con la semana cumplida, lo siguiente es el lunes.
        let hecho = historia(2_500.0, vec![aporte(1, dia("2026-12-21"), 2_600.0)]);
        let dias = agenda_de(&semanal, &hecho, mes);
        assert_eq!(dias[0].0, "2026-12-28");
    }

    #[test]
    fn un_dia_suelto_de_escritura_tambien_reparte() {
        let (objetivo, mut historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        // Un sábado.
        historia.extra.insert(dia("2026-12-26"), 1);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.plazos[0].queda, 136.0);
        // Si además se marca libre, manda lo último.
        historia.libres.insert(dia("2026-12-26"));
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.plazos[0].queda, 135.0);
    }

    #[test]
    fn el_trabajo_de_dos_dias_junto_pide_el_doble() {
        // Una hora hoy y otra el viernes; al llevar la de hoy al viernes, son dos.
        let diario = Objetivo {
            medida: Medida::Tiempo,
            ..objetivo(Periodo::Diario, vec![])
        };
        let mut historia = historia(60.0, vec![]);
        historia.extra.insert(dia("2026-12-25"), 2);
        historia.libres.insert(dia(HOY));
        let dias = agenda_de(&diario, &historia, ("2026-12-24", "2026-12-28"));
        assert_eq!(
            dias,
            [("2026-12-25".into(), 120.0), ("2026-12-28".into(), 60.0)]
        );

        let viernes = situacion(&diario, &historia, dia("2026-12-25"));
        assert_eq!(
            (viernes.meta, viernes.cuota.unwrap().cantidad),
            (120.0, 120.0)
        );
        historia.aportes = vec![Aporte {
            segundos: 3_600,
            ..aporte(1, dia("2026-12-25"), 0.0)
        }];
        assert!(!diario.pasado(dia("2026-12-25"), &historia).cumplido);
        historia.aportes[0].segundos = 7_200;
        assert!(diario.pasado(dia("2026-12-25"), &historia).cumplido);
    }

    #[test]
    fn juntar_dos_dias_no_cambia_lo_que_toca_en_los_demas() {
        let (objetivo, mut historia) = pepe(vec![Plazo::Fecha(dia("2027-06-30"))]);
        let antes = situacion(&objetivo, &historia, dia(HOY));
        historia.libres.insert(dia("2026-12-25"));
        historia.extra.insert(dia(HOY), 2);
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.plazos[0].queda, antes.plazos[0].queda);
        assert_eq!(hoy.plazos[0].reparto, antes.plazos[0].reparto);
        let (antes, ahora) = (antes.cuota.unwrap(), hoy.cuota.unwrap());
        assert_eq!(ahora.cantidad, antes.cantidad * 2.0);

        // A ritmo fijo se acaba el mismo día: lo de mañana se hace hoy.
        let (objetivo, mut historia) = pepe(vec![Plazo::RitmoDiario(500.0)]);
        historia.libres.insert(dia("2026-12-25"));
        historia.extra.insert(dia(HOY), 2);
        let plazo = &situacion(&objetivo, &historia, dia(HOY)).plazos[0];
        assert_eq!(plazo.acaba, Some(dia("2027-06-03")));
    }

    #[test]
    fn un_dia_libre_no_pide_nada_ni_cuenta_como_retraso() {
        let objetivo = objetivo(Periodo::Diario, vec![]);
        let mut historia = historia(500.0, vec![]);
        historia.libres.insert(dia(HOY));
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.estado, EstadoObjetivo::AlDia);
        assert_eq!(hoy.cuota.unwrap().cantidad, 0.0);
        assert_eq!(hoy.plazos[0].reparto, Reparto::default());

        // Lo que se escriba en él es ventaja.
        historia.aportes = vec![aporte(1, dia(HOY), 200.0)];
        let hoy = situacion(&objetivo, &historia, dia(HOY));
        assert_eq!(hoy.estado, EstadoObjetivo::PorDelante);
        assert_eq!(hoy.plazos[0].diferencia, 200.0);
    }
}
