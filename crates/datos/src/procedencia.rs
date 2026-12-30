//! De qué día viene el trabajo que se ha juntado en otro, para poder devolverlo al suyo.
//!
//! Si el trabajo del martes se lleva al miércoles, el miércoles tiene el de dos días: el suyo y
//! uno del martes. Aquí solo se apunta el que no está en su sitio; el resto es del propio día.

use std::collections::BTreeMap;

use nucleo::Dia;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::objetivos::leer_dia;
use crate::Resultado;

/// El trabajo de un día que está en otro.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Prestado {
    pub de: Dia,
    pub a: Dia,
    pub jornadas: i64,
}

/// Todo lo que un objetivo tiene fuera de su día. La clave es de qué día es y en cuál está.
#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct Procedencia(BTreeMap<(Dia, Dia), i64>);

impl Procedencia {
    pub fn leer(conexion: &Connection, objetivo: i64) -> Resultado<Self> {
        let mut consulta = conexion
            .prepare("SELECT de, a, jornadas FROM objetivo_jornada WHERE objetivo_id = ?1")?;
        let filas = consulta.query_map([objetivo], |fila| {
            Ok((
                fila.get::<_, String>(0)?,
                fila.get::<_, String>(1)?,
                fila.get(2)?,
            ))
        })?;
        let filas = filas.map(|fila| {
            let (de, a, jornadas) = fila?;
            Ok(((leer_dia(&de)?, leer_dia(&a)?), jornadas))
        });
        Ok(Self(filas.collect::<Resultado<_>>()?))
    }

    pub fn guardar(&self, conexion: &Connection, objetivo: i64) -> Resultado<()> {
        conexion.execute(
            "DELETE FROM objetivo_jornada WHERE objetivo_id = ?1",
            [objetivo],
        )?;
        for ((de, a), jornadas) in &self.0 {
            conexion.execute(
                "INSERT INTO objetivo_jornada (objetivo_id, de, a, jornadas) VALUES (?1, ?2, ?3, ?4)",
                params![objetivo, de.to_string(), a.to_string(), jornadas],
            )?;
        }
        Ok(())
    }

    pub fn en_lista(&self) -> Vec<Prestado> {
        let filas = self.0.iter();
        filas
            .map(|((de, a), jornadas)| Prestado {
                de: *de,
                a: *a,
                jornadas: *jornadas,
            })
            .collect()
    }

    pub fn de_lista(lista: &[Prestado]) -> Self {
        let filas = lista.iter();
        Self(filas.map(|uno| ((uno.de, uno.a), uno.jornadas)).collect())
    }

    /// Lleva trabajo de un día a otro. Primero va el que no era suyo: así un día se queda con
    /// lo propio siempre que puede.
    pub fn pasar(&mut self, uno: Dia, otro: Dia, jornadas: i64) {
        let mut faltan = jornadas;
        let ajenos: Vec<Dia> = self
            .0
            .keys()
            .filter(|(_, a)| *a == uno)
            .map(|k| k.0)
            .collect();
        for de in ajenos {
            let van = self.0[&(de, uno)].min(faltan);
            self.sumar(de, uno, -van);
            self.sumar(de, otro, van);
            faltan -= van;
        }
        self.sumar(uno, otro, faltan);
    }

    /// Todo el trabajo de un día que está en otros deja de estarlo. Devuelve dónde estaba.
    pub fn recuperar(&mut self, dia: Dia) -> Vec<(Dia, i64)> {
        let suyos: Vec<_> = self.0.iter().filter(|((de, _), _)| *de == dia).collect();
        let suyos: Vec<_> = suyos.iter().map(|((_, a), n)| (*a, **n)).collect();
        self.0.retain(|(de, _), _| *de != dia);
        suyos
    }

    /// Lo que había en un día se da por perdido.
    pub fn olvidar(&mut self, dia: Dia) {
        self.0.retain(|(_, a), _| *a != dia);
    }

    /// El que llega a su propio día ya no hace falta apuntarlo.
    fn sumar(&mut self, de: Dia, a: Dia, jornadas: i64) {
        if de == a || jornadas == 0 {
            return;
        }
        let hay = self.0.entry((de, a)).or_default();
        *hay += jornadas;
        if *hay == 0 {
            self.0.remove(&(de, a));
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::objetivos::pruebas::dia;

    #[test]
    fn el_trabajo_recuerda_de_que_dia_era_aunque_pase_por_varios() {
        let (lunes, martes, jueves) = (dia("2026-12-21"), dia("2026-12-22"), dia("2026-12-24"));
        let mut procedencia = Procedencia::default();
        procedencia.pasar(lunes, martes, 1);
        // El martes tiene dos, el suyo y el del lunes, y van los dos al jueves.
        procedencia.pasar(martes, jueves, 2);
        assert_eq!(procedencia.recuperar(lunes), [(jueves, 1)]);
        // Queda el del martes, y al volver a su día no queda nada apuntado.
        procedencia.pasar(jueves, martes, 1);
        assert_eq!(procedencia, Procedencia::default());
    }

    #[test]
    fn si_solo_va_una_parte_va_la_que_no_era_suya() {
        let (lunes, martes, jueves) = (dia("2026-12-21"), dia("2026-12-22"), dia("2026-12-24"));
        let mut procedencia = Procedencia::default();
        procedencia.pasar(lunes, martes, 1);
        procedencia.pasar(martes, jueves, 1);
        assert_eq!(procedencia.recuperar(martes), []);
        assert_eq!(procedencia.recuperar(lunes), [(jueves, 1)]);
    }
}
