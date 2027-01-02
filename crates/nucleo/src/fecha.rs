//! Un día del calendario, sin hora. Con él se hacen las cuentas de plazos y semanas.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer};

/// Un día, como los que han pasado desde el 1 de enero de 1970. Así restar dos fechas o
/// pasar a la siguiente es sumar y restar números.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Dia(i64);

impl Dia {
    /// Más lejos de lo que llega ningún plazo. Para los objetivos que no tienen final.
    pub const NUNCA: Self = Self(i64::MAX);

    /// Lee una fecha como «2026-12-24». `None` si no existe ese día.
    pub fn leer(texto: &str) -> Option<Self> {
        let mut partes = texto.splitn(3, '-').map(|parte| parte.parse::<i64>().ok());
        let (ano, mes, dia) = (partes.next()??, partes.next()??, partes.next()??);
        let leido = Self::de(ano, mes, dia);
        // Al volver a escribirlo, un 31 de febrero sale como 3 de marzo.
        (leido.partes() == (ano, mes, dia)).then_some(leido)
    }

    /// El día que cae tantos después, o antes si son negativos.
    pub fn mas(self, dias: i64) -> Self {
        Self(self.0.saturating_add(dias))
    }

    /// Cuántos días hay desde otro hasta este.
    pub fn desde(self, otro: Self) -> i64 {
        self.0.saturating_sub(otro.0)
    }

    /// El día de la semana: 0 es lunes y 6, domingo.
    pub fn de_la_semana(self) -> usize {
        // El 1 de enero de 1970 fue jueves.
        (self.0 + 3).rem_euclid(7) as usize
    }

    /// El lunes de su semana.
    pub fn lunes(self) -> Self {
        self.mas(-(self.de_la_semana() as i64))
    }

    /// El primer día de su mes.
    pub fn primero_de_mes(self) -> Self {
        let (ano, mes, _) = self.partes();
        Self::de(ano, mes, 1)
    }

    /// El 1 de enero de su año.
    pub fn primero_de_anio(self) -> Self {
        let (ano, _, _) = self.partes();
        Self::de(ano, 1, 1)
    }

    /// El último día de su mes.
    pub fn ultimo_de_mes(self) -> Self {
        // Desde el día 1, a 31 días siempre se está en el mes siguiente.
        self.primero_de_mes().mas(31).primero_de_mes().mas(-1)
    }

    /// Todos los días entre dos, ambos incluidos.
    pub fn hasta(self, ultimo: Self) -> impl Iterator<Item = Self> {
        (self.0..=ultimo.0).map(Self)
    }

    /// Pasa año, mes y día a días desde 1970.
    ///
    /// Se cuenta como si el año empezara en marzo: así el día que sobra en los bisiestos
    /// cae al final. Un ciclo de 400 años tiene siempre 146.097 días.
    fn de(ano: i64, mes: i64, dia: i64) -> Self {
        let ano = if mes <= 2 { ano - 1 } else { ano };
        let ciclo = ano.div_euclid(400);
        let ano_del_ciclo = ano.rem_euclid(400);
        let mes_desde_marzo = (mes + 9) % 12;
        let dia_del_ano = (153 * mes_desde_marzo + 2) / 5 + dia - 1;
        let dia_del_ciclo =
            ano_del_ciclo * 365 + ano_del_ciclo / 4 - ano_del_ciclo / 100 + dia_del_ano;
        Self(ciclo * 146_097 + dia_del_ciclo - 719_468)
    }

    /// Lo contrario de `de`: año, mes y día.
    fn partes(self) -> (i64, i64, i64) {
        let dias = self.0.saturating_add(719_468);
        let ciclo = dias.div_euclid(146_097);
        let dia_del_ciclo = dias.rem_euclid(146_097);
        let ano_del_ciclo = (dia_del_ciclo - dia_del_ciclo / 1_460 + dia_del_ciclo / 36_524
            - dia_del_ciclo / 146_096)
            / 365;
        let dia_del_ano =
            dia_del_ciclo - (365 * ano_del_ciclo + ano_del_ciclo / 4 - ano_del_ciclo / 100);
        let mes_desde_marzo = (5 * dia_del_ano + 2) / 153;
        let dia = dia_del_ano - (153 * mes_desde_marzo + 2) / 5 + 1;
        let mes = (mes_desde_marzo + 2) % 12 + 1;
        let ano = ciclo * 400 + ano_del_ciclo + i64::from(mes <= 2);
        (ano, mes, dia)
    }
}

impl fmt::Display for Dia {
    fn fmt(&self, salida: &mut fmt::Formatter<'_>) -> fmt::Result {
        let (ano, mes, dia) = self.partes();
        write!(salida, "{ano:04}-{mes:02}-{dia:02}")
    }
}

// A la interfaz y a la base de datos va siempre como texto: «2026-12-24».
impl Serialize for Dia {
    fn serialize<S: Serializer>(&self, salida: S) -> Result<S::Ok, S::Error> {
        salida.collect_str(self)
    }
}

impl<'de> Deserialize<'de> for Dia {
    fn deserialize<D: Deserializer<'de>>(entrada: D) -> Result<Self, D::Error> {
        let texto = String::deserialize(entrada)?;
        Self::leer(&texto).ok_or_else(|| serde::de::Error::custom("ese día no existe"))
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn dia(texto: &str) -> Dia {
        Dia::leer(texto).unwrap()
    }

    #[test]
    fn va_y_vuelve_sin_perder_ningun_dia() {
        assert_eq!(dia("1970-01-01"), Dia(0));
        let mut anterior = dia("1999-12-31");
        for siguiente in dia("2000-01-01").hasta(dia("2101-01-01")) {
            assert_eq!(Dia::leer(&siguiente.to_string()), Some(siguiente));
            assert_eq!(siguiente.desde(anterior), 1);
            anterior = siguiente;
        }
        assert_eq!(anterior.to_string(), "2101-01-01");
    }

    #[test]
    fn no_admite_dias_que_no_existen() {
        for malo in [
            "2027-02-29",
            "2026-13-01",
            "2026-04-31",
            "hoy",
            "",
            "2026-12",
        ] {
            assert_eq!(Dia::leer(malo), None, "{malo}");
        }
        assert!(Dia::leer("2028-02-29").is_some());
    }

    #[test]
    fn sabe_de_semanas_y_meses() {
        let jueves = dia("2026-12-24");
        assert_eq!(jueves.de_la_semana(), 3);
        assert_eq!(jueves.lunes(), dia("2026-12-21"));
        assert_eq!(jueves.ultimo_de_mes(), dia("2026-12-31"));
        assert_eq!(dia("2028-02-10").ultimo_de_mes(), dia("2028-02-29"));
        assert_eq!(dia("2027-06-30").primero_de_mes(), dia("2027-06-01"));
    }
}
