//! Lo que se consigue al compararse con uno mismo: récords, días grandes, semanas en alza y
//! buen ritmo. También las cifras redondas de un proyecto y volver después de un parón.
//!
//! Solo cuentan las palabras escritas con el teclado en sesiones. Pegar un texto o añadir
//! palabras a mano no es superarse.

/// Los días escritos que hacen falta para saber qué es lo habitual.
const DIAS_DE_HISTORIAL: usize = 10;
/// Los últimos días escritos de los que sale lo habitual.
const DIAS_HABITUALES: usize = 30;
/// Las semanas anteriores con las que se compara la de ahora.
const SEMANAS: usize = 4;

/// Un día grande tiene el doble de palabras de lo normal.
const DIA_GRANDE: f64 = 2.0;
/// Un buen ritmo es un 25 % más rápido, en una sesión de 20 minutos o más.
const BUEN_RITMO: f64 = 1.25;
const MINUTOS_DEL_RITMO: i64 = 20;

/// Los días enteros sin escribir a partir de los que se celebra volver.
const DIAS_PARADO: i64 = 7;

/// Las primeras cifras redondas de un proyecto. Después, cada 50.000.
const REDONDAS: [i64; 3] = [10_000, 25_000, 50_000];

/// Los minutos seguidos, sin salir ni pausar, que se celebran.
const CONCENTRACION: [i64; 3] = [25, 50, 90];

/// Lo escrito y lo trabajado en un día.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Jornada {
    pub palabras: i64,
    pub segundos: i64,
}

/// Las marcas que hay que batir. No cambian mientras dura una sesión, porque solo miran los días
/// anteriores y las sesiones ya acabadas.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Marcas {
    mejor_dia: i64,
    mejor_sesion: i64,
    /// En segundos.
    sesion_mas_larga: i64,
    palabras_habituales: f64,
    /// En palabras por hora.
    ritmo_habitual: f64,
    /// Vacía si no se escribió en ninguna de las 4 semanas anteriores.
    media_semanal: Option<f64>,
}

impl Marcas {
    /// Saca las marcas del historial. `dias` son los días escritos anteriores, del más antiguo
    /// al último, y `semanas`, las palabras de las 4 anteriores. `None` si aún hay poco
    /// historial: con tres días, cualquier cosa sería un récord.
    pub fn sacar(
        dias: &[Jornada],
        semanas: &[i64],
        mejor_sesion: i64,
        sesion_mas_larga: i64,
    ) -> Option<Self> {
        if dias.len() < DIAS_DE_HISTORIAL {
            return None;
        }
        let ultimos = &dias[dias.len().saturating_sub(DIAS_HABITUALES)..];
        let escritas: Vec<i64> = semanas
            .iter()
            .take(SEMANAS)
            .copied()
            .filter(|palabras| *palabras > 0)
            .collect();
        Some(Self {
            mejor_dia: dias.iter().map(|dia| dia.palabras).max().unwrap_or(0),
            mejor_sesion,
            sesion_mas_larga,
            palabras_habituales: mediana(ultimos.iter().map(|dia| dia.palabras as f64)),
            ritmo_habitual: mediana(
                ultimos
                    .iter()
                    .filter(|dia| dia.segundos > 0)
                    .map(|dia| por_hora(dia.palabras, dia.segundos)),
            ),
            media_semanal: (!escritas.is_empty())
                .then(|| escritas.iter().sum::<i64>() as f64 / escritas.len() as f64),
        })
    }

    /// Lo que se acaba de superar, de lo más importante a lo menos.
    pub fn superadas(&self, antes: &Llevado, ahora: &Llevado) -> Vec<Superada> {
        // Solo si se pasa ahora: lo que ya estaba superado no se celebra otra vez.
        let pasa = |marca: f64, antes: i64, ahora: i64| {
            marca > 0.0 && antes as f64 <= marca && ahora as f64 > marca
        };
        let llega = |marca: f64, antes: i64, ahora: i64| {
            marca > 0.0 && (antes as f64) < marca && ahora as f64 >= marca
        };
        let mut superadas = Vec::new();
        if pasa(self.mejor_dia as f64, antes.dia, ahora.dia) {
            superadas.push(Superada::RecordDia);
        }
        if pasa(self.mejor_sesion as f64, antes.sesion, ahora.sesion) {
            superadas.push(Superada::RecordSesion);
        }
        if pasa(self.sesion_mas_larga as f64, antes.segundos, ahora.segundos) {
            superadas.push(Superada::RecordDuracion);
        }
        if llega(self.palabras_habituales * DIA_GRANDE, antes.dia, ahora.dia) {
            superadas.push(Superada::DiaGrande);
        }
        if pasa(
            self.media_semanal.unwrap_or(0.0),
            antes.semana,
            ahora.semana,
        ) {
            superadas.push(Superada::SemanaEnAlza);
        }
        superadas
    }

    /// Las palabras por hora de una sesión acabada, si ha ido bastante más rápida de lo habitual.
    pub fn buen_ritmo(&self, sesion: Jornada) -> Option<f64> {
        let ritmo = por_hora(sesion.palabras, sesion.segundos);
        let vale = sesion.segundos >= MINUTOS_DEL_RITMO * 60
            && self.ritmo_habitual > 0.0
            && ritmo >= self.ritmo_habitual * BUEN_RITMO;
        vale.then_some(ritmo)
    }
}

/// Lo que se lleva en un momento de la sesión.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Llevado {
    /// Palabras del día de la sesión, con las de sus otras sesiones.
    pub dia: i64,
    pub semana: i64,
    pub sesion: i64,
    /// Segundos trabajados en la sesión.
    pub segundos: i64,
    /// El total del proyecto.
    pub total: i64,
}

/// Una marca superada.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Superada {
    RecordDia,
    RecordSesion,
    RecordDuracion,
    DiaGrande,
    SemanaEnAlza,
}

/// La mayor cifra redonda por la que pasa el total de un proyecto, si pasa por alguna.
pub fn cifra_redonda(antes: i64, ahora: i64) -> Option<i64> {
    let ultima = REDONDAS[REDONDAS.len() - 1];
    let alcanzada = if ahora >= ultima {
        ahora / ultima * ultima
    } else {
        // `rfind` busca desde el final: la mayor de las que ya se han alcanzado.
        REDONDAS.into_iter().rfind(|cifra| ahora >= *cifra)?
    };
    (antes < alcanzada).then_some(alcanzada)
}

/// Los días que se ha estado sin escribir, si son bastantes para celebrar la vuelta. Se le dan
/// los que hay desde el último día escrito hasta hoy.
pub fn de_vuelta(desde_el_ultimo: i64) -> Option<i64> {
    let parado = desde_el_ultimo - 1;
    (parado >= DIAS_PARADO).then_some(parado)
}

/// Lo último que se celebra con esos minutos seguidos.
pub fn concentracion(minutos: i64) -> Option<i64> {
    CONCENTRACION.into_iter().rfind(|meta| minutos >= *meta)
}

fn por_hora(palabras: i64, segundos: i64) -> f64 {
    palabras as f64 * 3_600.0 / segundos.max(1) as f64
}

/// El valor de en medio, o la media de los dos de en medio. Un día suelto muy bueno o muy malo
/// no la mueve, al contrario que a la media.
fn mediana(valores: impl Iterator<Item = f64>) -> f64 {
    let mut valores: Vec<f64> = valores.collect();
    valores.sort_by(f64::total_cmp);
    let mitad = valores.len() / 2;
    match valores.len() {
        0 => 0.0,
        cuantos if cuantos % 2 == 1 => valores[mitad],
        _ => (valores[mitad - 1] + valores[mitad]) / 2.0,
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    /// Diez días de 500 palabras en una hora, salvo uno de 900.
    fn marcas() -> Marcas {
        let mut dias = vec![
            Jornada {
                palabras: 500,
                segundos: 3_600,
            };
            9
        ];
        dias.push(Jornada {
            palabras: 900,
            segundos: 3_600,
        });
        Marcas::sacar(&dias, &[2_000, 0, 3_000, 2_500], 700, 5_400).unwrap()
    }

    fn con_dia(palabras: i64) -> Llevado {
        Llevado {
            dia: palabras,
            ..Llevado::default()
        }
    }

    #[test]
    fn con_menos_de_diez_dias_no_hay_con_que_comparar() {
        let dia = Jornada {
            palabras: 500,
            segundos: 3_600,
        };
        assert_eq!(Marcas::sacar(&[dia; 9], &[], 500, 3_600), None);
        assert!(Marcas::sacar(&[dia; 10], &[], 500, 3_600).is_some());
    }

    #[test]
    fn el_record_salta_al_pasarlo_y_una_sola_vez() {
        let marcas = marcas();
        assert!(marcas.superadas(&con_dia(890), &con_dia(900)).is_empty());
        assert_eq!(
            marcas.superadas(&con_dia(900), &con_dia(901)),
            [Superada::RecordDia]
        );
        assert!(marcas.superadas(&con_dia(901), &con_dia(950)).is_empty());
        // El doble de 500, que es lo habitual
        assert_eq!(
            marcas.superadas(&con_dia(950), &con_dia(1_000)),
            [Superada::DiaGrande]
        );
    }

    #[test]
    fn si_coinciden_va_delante_el_mas_importante() {
        let ahora = Llevado {
            dia: 1_200,
            semana: 2_600,
            sesion: 1_200,
            segundos: 5_500,
            total: 0,
        };
        assert_eq!(
            marcas().superadas(&Llevado::default(), &ahora),
            [
                Superada::RecordDia,
                Superada::RecordSesion,
                Superada::RecordDuracion,
                Superada::DiaGrande,
                Superada::SemanaEnAlza
            ]
        );
    }

    #[test]
    fn las_semanas_en_blanco_no_bajan_la_media() {
        // La media de 2.000, 3.000 y 2.500
        let semana = |palabras| Llevado {
            semana: palabras,
            ..Llevado::default()
        };
        assert!(marcas()
            .superadas(&semana(1_900), &semana(2_500))
            .is_empty());
        assert_eq!(
            marcas().superadas(&semana(2_500), &semana(2_501)),
            [Superada::SemanaEnAlza]
        );
    }

    #[test]
    fn el_buen_ritmo_pide_veinte_minutos_y_un_25_por_ciento_mas() {
        let sesion = |palabras: i64, minutos: i64| Jornada {
            palabras,
            segundos: minutos * 60,
        };
        // Lo habitual son 500 por hora: hacen falta 625.
        assert_eq!(marcas().buen_ritmo(sesion(625, 60)), Some(625.0));
        assert_eq!(marcas().buen_ritmo(sesion(624, 60)), None);
        assert_eq!(marcas().buen_ritmo(sesion(500, 19)), None);
        assert_eq!(marcas().buen_ritmo(sesion(500, 20)), Some(1_500.0));
    }

    #[test]
    fn las_cifras_redondas() {
        assert_eq!(cifra_redonda(9_990, 9_999), None);
        assert_eq!(cifra_redonda(9_990, 10_003), Some(10_000));
        assert_eq!(cifra_redonda(10_003, 24_000), None);
        assert_eq!(cifra_redonda(24_999, 25_000), Some(25_000));
        assert_eq!(cifra_redonda(99_000, 100_010), Some(100_000));
        assert_eq!(cifra_redonda(100_010, 149_999), None);
        // Un salto grande, como al pegar, es una sola
        assert_eq!(cifra_redonda(0, 30_000), Some(25_000));
    }

    #[test]
    fn se_vuelve_tras_siete_dias_enteros() {
        // Del lunes al lunes siguiente hay seis días en blanco; al martes, siete.
        assert_eq!(de_vuelta(7), None);
        assert_eq!(de_vuelta(8), Some(7));
    }

    #[test]
    fn la_concentracion_va_por_escalones() {
        assert_eq!(concentracion(24), None);
        assert_eq!(concentracion(49), Some(25));
        assert_eq!(concentracion(50), Some(50));
        assert_eq!(concentracion(200), Some(90));
    }

    #[test]
    fn la_mediana_es_el_valor_de_en_medio() {
        assert_eq!(mediana([3.0, 1.0, 100.0].into_iter()), 3.0);
        assert_eq!(mediana([1.0, 3.0, 5.0, 100.0].into_iter()), 4.0);
        assert_eq!(mediana(std::iter::empty()), 0.0);
    }
}
