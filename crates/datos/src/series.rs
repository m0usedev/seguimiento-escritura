//! Lee del historial lo que necesitan los logros de serie: las rachas, las marcas que hay que
//! batir y lo que se lleva en la sesión.
//!
//! Las reglas están en `nucleo`, en `rachas` y `superarse`. Guardarlos es cosa de `logros.rs`.

use std::collections::BTreeSet;

use nucleo::{
    dia_de_escritura, dia_de_objetivos, juntar_pedidos, pedido_en, racha, Dia, DiaDeRacha, Jornada,
    Llevado, Marcas, Racha,
};
use rusqlite::{named_params, params, OptionalExtension};
use serde::Serialize;

use crate::objetivos::{leer_dia, leer_libres};
use crate::{Base, Resultado};

/// Las semanas anteriores con las que se compara la de ahora.
const SEMANAS: i64 = 4;

/// Cada sesión finalizada con sus palabras de teclado y sus segundos trabajados. Lo que está en
/// la papelera no cuenta.
const SESIONES: &str = "SELECT s.id, s.dia_inicio AS dia,
    coalesce((SELECT sum(r.escritas) FROM registro_palabras r
      WHERE r.sesion_id = s.id AND r.origen <> 'ajuste'), 0) AS palabras,
    unixepoch(s.fin) - unixepoch(s.inicio) - coalesce((SELECT
      sum(unixepoch(coalesce(pa.fin, s.fin)) - unixepoch(pa.inicio))
      FROM pausa pa WHERE pa.sesion_id = s.id), 0) AS segundos
  FROM sesion s JOIN proyecto p ON p.id = s.proyecto_id
  WHERE s.estado = 'finalizada' AND s.borrado_en IS NULL AND p.borrado_en IS NULL";

/// Las dos rachas, como se enseñan.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct Rachas {
    pub objetivos: Racha,
    pub escritura: Racha,
}

/// Lo que hizo cada día con las dos rachas, del más antiguo a hoy.
#[derive(Debug, Default)]
pub(crate) struct DiasDeRacha {
    pub objetivos: Vec<DiaDeRacha>,
    pub escritura: Vec<DiaDeRacha>,
}

impl Base {
    /// Las rachas de hoy y las mejores.
    pub fn rachas(&self, ahora: i64) -> Resultado<Rachas> {
        self.rachas_en(self.hoy(ahora)?)
    }

    /// Las rachas del día de una sesión, que es al que se apunta lo que se hace en ella.
    pub fn rachas_de_sesion(&self, sesion: i64) -> Resultado<Rachas> {
        self.rachas_en(self.dia_de_sesion(sesion)?)
    }

    fn rachas_en(&self, dia: Dia) -> Resultado<Rachas> {
        let dias = self.dias_de_racha(dia)?;
        Ok(Rachas {
            objetivos: racha(&dias.objetivos),
            escritura: racha(&dias.escritura),
        })
    }

    /// Qué hizo cada día con las rachas, desde el primero en que se usó la aplicación.
    pub(crate) fn dias_de_racha(&self, hoy: Dia) -> Resultado<DiasDeRacha> {
        let escritos = self.dias_escritos()?;
        let cumplidos = self.dias_cumplidos()?;
        let Some(primero) = escritos.iter().chain(&cumplidos).min().copied() else {
            return Ok(DiasDeRacha::default());
        };
        let libres = leer_libres(&self.conexion, None)?;
        let objetivos = self.con_historia()?;
        let mut dias = DiasDeRacha::default();
        for dia in primero.hasta(hoy) {
            let pedido = juntar_pedidos(
                objetivos
                    .iter()
                    .map(|uno| pedido_en(&uno.objetivo, &uno.historia, dia)),
            );
            dias.objetivos.push(if cumplidos.contains(&dia) {
                DiaDeRacha::Suma
            } else {
                dia_de_objetivos(pedido)
            });
            dias.escritura.push(dia_de_escritura(
                escritos.contains(&dia),
                pedido,
                libres.contains(&dia),
            ));
        }
        Ok(dias)
    }

    /// El último día en el que se escribió algo antes de otro.
    pub(crate) fn ultimo_escrito_antes(&self, dia: Dia) -> Resultado<Option<Dia>> {
        Ok(self.dias_escritos()?.range(..dia).next_back().copied())
    }

    /// Los días en los que se escribió algo. Los de las sesiones son los de su inicio; también
    /// cuentan los de las palabras añadidas a mano.
    fn dias_escritos(&self) -> Resultado<BTreeSet<Dia>> {
        self.leer_dias(
            "SELECT DISTINCT coalesce(s.dia_inicio, r.dia)
             FROM v_registro r LEFT JOIN sesion s ON s.id = r.sesion_id
             WHERE r.origen <> 'ajuste' AND r.escritas + r.pegadas > 0",
        )
    }

    /// Los días ganados, aunque después haya cambiado algún objetivo.
    fn dias_cumplidos(&self) -> Resultado<BTreeSet<Dia>> {
        self.leer_dias(
            "SELECT c.dia FROM dia_cumplido c JOIN sesion s ON s.id = c.sesion_id
             JOIN proyecto p ON p.id = s.proyecto_id
             WHERE s.borrado_en IS NULL AND p.borrado_en IS NULL",
        )
    }

    fn leer_dias(&self, orden: &str) -> Resultado<BTreeSet<Dia>> {
        let mut consulta = self.conexion.prepare(orden)?;
        let filas = consulta.query_map([], |fila| fila.get::<_, String>(0))?;
        filas.map(|dia| leer_dia(&dia?)).collect()
    }

    /// Las marcas que tiene que batir una sesión. Se leen una vez y se guardan en la memoria,
    /// porque no cambian mientras dura. `None` si aún hay poco historial.
    pub(crate) fn marcas(&mut self, sesion: i64) -> Resultado<Option<Marcas>> {
        if let Some((de, marcas)) = self.marcas {
            if de == sesion {
                return Ok(marcas);
            }
        }
        let marcas = self.leer_marcas(sesion)?;
        self.marcas = Some((sesion, marcas));
        Ok(marcas)
    }

    fn leer_marcas(&self, sesion: i64) -> Resultado<Option<Marcas>> {
        let hoy = self.dia_de_sesion(sesion)?;
        let mut consulta = self.conexion.prepare(&format!(
            "SELECT dia, sum(palabras), sum(segundos) FROM ({SESIONES})
             WHERE dia < ?1 GROUP BY dia HAVING sum(palabras) > 0 ORDER BY dia"
        ))?;
        let filas = consulta.query_map([hoy.to_string()], |fila| {
            let jornada = Jornada {
                palabras: fila.get(1)?,
                segundos: fila.get(2)?,
            };
            Ok((fila.get::<_, String>(0)?, jornada))
        })?;
        let mut dias = Vec::new();
        // Lo escrito en cada una de las semanas anteriores.
        let mut semanas = [0; SEMANAS as usize];
        for fila in filas {
            let (dia, jornada) = fila?;
            let hace = hoy.lunes().desde(leer_dia(&dia)?.lunes()) / 7;
            if (1..=SEMANAS).contains(&hace) {
                semanas[hace as usize - 1] += jornada.palabras;
            }
            dias.push(jornada);
        }
        // Las sesiones de hoy también valen para las marcas de una sola sesión.
        let (mejor, mas_larga) = self.conexion.query_row(
            &format!(
                "SELECT coalesce(max(palabras), 0), coalesce(max(segundos), 0)
                 FROM ({SESIONES}) WHERE id <> ?1 AND dia <= ?2"
            ),
            params![sesion, hoy.to_string()],
            |fila| Ok((fila.get(0)?, fila.get(1)?)),
        )?;
        Ok(Marcas::sacar(&dias, &semanas, mejor, mas_larga))
    }

    /// Lo que se lleva en la sesión, en su día, en su semana y en su proyecto.
    pub(crate) fn llevado(&self, sesion: i64) -> Resultado<Llevado> {
        let dia = self.dia_de_sesion(sesion)?;
        let desde_el = |primero: Dia| -> Resultado<i64> {
            let palabras = self.conexion.query_row(
                "SELECT coalesce(sum(r.escritas), 0)
                 FROM sesion s JOIN v_registro r ON r.sesion_id = s.id
                 WHERE s.dia_inicio BETWEEN ?1 AND ?2 AND r.origen <> 'ajuste'",
                params![primero.to_string(), dia.to_string()],
                |fila| fila.get(0),
            )?;
            Ok(palabras)
        };
        let jornada = self.jornada_de_sesion(sesion)?;
        let total = self.conexion.query_row(
            "SELECT p.palabras_iniciales + coalesce((SELECT sum(r.escritas + r.pegadas - r.borradas)
                 FROM v_registro r WHERE r.proyecto_id = p.id), 0)
             FROM proyecto p JOIN sesion s ON s.proyecto_id = p.id WHERE s.id = ?1",
            [sesion],
            |fila| fila.get(0),
        )?;
        Ok(Llevado {
            dia: desde_el(dia)?,
            semana: desde_el(dia.lunes())?,
            sesion: jornada.palabras,
            segundos: jornada.segundos,
            total,
        })
    }

    /// Las palabras de teclado de una sesión y sus segundos trabajados, acabada o no.
    pub(crate) fn jornada_de_sesion(&self, sesion: i64) -> Resultado<Jornada> {
        let jornada = self.conexion.query_row(
            "SELECT
               coalesce((SELECT sum(r.escritas) FROM registro_palabras r
                 WHERE r.sesion_id = s.id AND r.origen <> 'ajuste'), 0),
               hasta - unixepoch(s.inicio) - coalesce((SELECT
                 sum(coalesce(unixepoch(pa.fin), hasta) - unixepoch(pa.inicio))
                 FROM pausa pa WHERE pa.sesion_id = s.id), 0)
             FROM (SELECT *, unixepoch(coalesce(fin, ultima_senal)) AS hasta
               FROM sesion WHERE id = ?1) s",
            [sesion],
            |fila| {
                Ok(Jornada {
                    palabras: fila.get(0)?,
                    segundos: fila.get(1)?,
                })
            },
        )?;
        Ok(jornada)
    }

    /// Si un proyecto ya celebró esa cifra redonda. Puede bajar de ella y volver a pasarla.
    pub(crate) fn cifra_ya_celebrada(&self, sesion: i64, cifra: i64) -> Resultado<bool> {
        let celebrada = self
            .conexion
            .query_row(
                "SELECT 1 FROM logro l JOIN sesion s ON s.id = l.sesion_id
                 WHERE l.tipo = 'cifra_redonda' AND l.valor = :cifra
                   AND s.proyecto_id = (SELECT proyecto_id FROM sesion WHERE id = :sesion)",
                named_params! { ":cifra": cifra, ":sesion": sesion },
                |_| Ok(()),
            )
            .optional()?;
        Ok(celebrada.is_some())
    }

    /// El día de una sesión, que es en el que empezó.
    pub(crate) fn dia_de_sesion(&self, sesion: i64) -> Resultado<Dia> {
        let dia: String = self.conexion.query_row(
            "SELECT dia_inicio FROM sesion WHERE id = ?1",
            [sesion],
            |fila| fila.get(0),
        )?;
        leer_dia(&dia)
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::logros::{DeLogros, Logro, TipoLogro};
    use crate::objetivos::pruebas::{dia, ficha, manana, momento};
    use crate::objetivos::FichaObjetivo;
    use crate::papelera::Tipo;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;
    use nucleo::{Cifras, Lote, Periodo, Plazo};

    fn con_novela(palabras: i64) -> (Base, i64) {
        let mut base = en_memoria();
        let novela = base
            .crear_proyecto(&proyecto("Novela", palabras), 0)
            .unwrap();
        (base, novela)
    }

    /// Una sesión de media hora como las de la aplicación, guardando y finalizando con logros.
    /// Devuelve los que se enseñarían.
    fn escribir(base: &mut Base, novela: i64, dia: &str, hora: &str, palabras: u32) -> Vec<Logro> {
        let inicio = momento(base, &format!("{dia} {hora}"));
        let sesion = base
            .iniciar_sesion(novela, None, &Opciones::por_defecto(vec![]), inicio)
            .unwrap();
        let lote = Lote {
            momento: inicio + 60,
            aplicacion: None,
            cifras: Cifras {
                escritas: palabras,
                ..Cifras::default()
            },
        };
        let mut logrados = base
            .con_logros(sesion, inicio + 60, |base| {
                base.guardar_avance(sesion, &[lote], &[], inicio + 60)
            })
            .unwrap();
        let fin = inicio + 1_800;
        logrados.extend(
            base.con_logros(sesion, fin, |base| {
                base.finalizar_sesion(sesion, fin, &Cierre::default(), fin)
            })
            .unwrap(),
        );
        logrados.extend(base.rematar_logros(sesion, fin).unwrap());
        logrados
    }

    fn tipos(logros: &[Logro]) -> Vec<(TipoLogro, f64)> {
        logros.iter().map(|uno| (uno.tipo, uno.valor)).collect()
    }

    fn a_mano(base: &Base, novela: i64, dia: &str, palabras: i64) {
        base.conexion
            .execute(
                "INSERT INTO registro_palabras (proyecto_id, momento, dia, escritas, origen)
                 VALUES (?1, ?2 || 'T10:00:00Z', ?2, ?3, 'manual')",
                params![novela, dia, palabras],
            )
            .unwrap();
    }

    /// 500 palabras de lunes a viernes, desde el lunes 7 de diciembre de 2026.
    fn entre_semana() -> FichaObjetivo {
        FichaObjetivo {
            desde: dia("2026-12-07"),
            semana: [true, true, true, true, true, false, false],
            ..ficha(Periodo::Diario, 500.0)
        }
    }

    #[test]
    fn el_fin_de_semana_no_rompe_las_rachas_y_la_semana_sale_redonda() {
        let (mut base, novela) = con_novela(0);
        let ahora = momento(&base, "2026-12-07 09:00:00");
        base.guardar_objetivo(None, &entre_semana(), ahora).unwrap();
        let mut salen = Vec::new();
        for dia in ["07", "08", "09", "10", "11", "14"] {
            let dia = format!("2026-12-{dia}");
            salen.push(tipos(&escribir(&mut base, novela, &dia, "10:00:00", 500)));
        }
        let meta = (TipoLogro::ObjetivoMeta, 500.0);
        let rachas = |dias| {
            vec![
                meta,
                (TipoLogro::RachaObjetivos, dias),
                (TipoLogro::RachaEscritura, dias),
            ]
        };
        assert_eq!(salen[1], [meta]);
        assert_eq!(salen[2], rachas(3.0));
        // El viernes acaba la semana, aunque falten el sábado y el domingo.
        let mut viernes = rachas(5.0);
        viernes.insert(2, (TipoLogro::SemanaRedonda, 1.0));
        assert_eq!(salen[4], viernes);
        // El lunes la racha sigue: va por 6, que no se celebra.
        assert_eq!(salen[5], [meta]);
        let ahora = momento(&base, "2026-12-14 12:00:00");
        let seis = Racha {
            actual: 6,
            mejor: 6,
        };
        assert_eq!(
            base.rachas(ahora).unwrap(),
            Rachas {
                objetivos: seis,
                escritura: seis
            }
        );
    }

    #[test]
    fn un_dia_ganado_no_se_pierde_al_cambiar_el_objetivo() {
        let (mut base, novela) = con_novela(0);
        let ahora = momento(&base, "2026-12-07 09:00:00");
        base.guardar_objetivo(None, &entre_semana(), ahora).unwrap();
        for dia in ["2026-12-07", "2026-12-08"] {
            escribir(&mut base, novela, dia, "10:00:00", 500);
        }
        // Otro objetivo que empezó a la vez y del que no se ha hecho bastante
        let otro = FichaObjetivo {
            meta: 900.0,
            ..entre_semana()
        };
        let ahora = momento(&base, "2026-12-08 12:00:00");
        base.guardar_objetivo(None, &otro, ahora).unwrap();
        assert_eq!(base.rachas(ahora).unwrap().objetivos.actual, 2);
    }

    #[test]
    fn lo_borrado_no_cuenta_en_las_rachas() {
        let (mut base, novela) = con_novela(0);
        manana(&mut base, novela, "2026-12-07", 100);
        let martes = manana(&mut base, novela, "2026-12-08", 100);
        let ahora = momento(&base, "2026-12-08 12:00:00");
        assert_eq!(base.rachas(ahora).unwrap().escritura.actual, 2);
        base.borrar(Tipo::Sesion, martes, ahora).unwrap();
        // El martes es hoy: todavía no ha roto nada.
        assert_eq!(base.rachas(ahora).unwrap().escritura.actual, 1);
    }

    #[test]
    fn lo_anadido_a_mano_salva_la_racha_pero_no_celebra_nada() {
        let (mut base, novela) = con_novela(0);
        escribir(&mut base, novela, "2026-12-07", "10:00:00", 100);
        a_mano(&base, novela, "2026-12-08", 100);
        let salen = escribir(&mut base, novela, "2026-12-09", "10:00:00", 100);
        assert_eq!(tipos(&salen), [(TipoLogro::RachaEscritura, 3.0)]);
        let todos = base.logros(DeLogros::Dia(dia("2026-12-08"))).unwrap();
        assert!(todos.is_empty());
    }

    #[test]
    fn de_los_records_sale_el_mas_importante_y_se_guardan_todos() {
        let (mut base, novela) = con_novela(0);
        // Del 1 al 10 de noviembre, 500 palabras cada mañana
        for numero in 1..=10 {
            manana(&mut base, novela, &format!("2026-11-{numero:02}"), 500);
        }
        // Un día sí y otro no, para que no haya una racha que celebrar
        let salen = escribir(&mut base, novela, "2026-11-12", "10:00:00", 1_200);
        assert_eq!(
            tipos(&salen),
            [
                (TipoLogro::RecordDia, 1_200.0),
                // Con las 1.000 del lunes y el martes. La media es de 2.000.
                (TipoLogro::SemanaEnAlza, 2_200.0),
                (TipoLogro::BuenRitmo, 2_400.0)
            ]
        );
        let guardados = base.logros(DeLogros::Dia(dia("2026-11-12"))).unwrap();
        let guardados: Vec<TipoLogro> = guardados.iter().map(|uno| uno.tipo).collect();
        for tipo in [
            TipoLogro::RecordDia,
            TipoLogro::RecordSesion,
            TipoLogro::DiaGrande,
        ] {
            assert!(guardados.contains(&tipo), "falta {tipo:?}");
        }

        // Otra sesión del mismo día no repite el récord, pero lo deja en lo que se ha llegado.
        let salen = escribir(&mut base, novela, "2026-11-12", "17:00:00", 300);
        assert!(salen.is_empty(), "{salen:?}");
        let record = base
            .logros(DeLogros::Dia(dia("2026-11-12")))
            .unwrap()
            .into_iter()
            .find(|uno| uno.tipo == TipoLogro::RecordDia);
        assert_eq!(record.unwrap().valor, 1_500.0);
    }

    #[test]
    fn volver_tras_una_semana_en_blanco() {
        let (mut base, novela) = con_novela(0);
        // La primera de todas no es una vuelta.
        assert!(escribir(&mut base, novela, "2026-12-01", "10:00:00", 50).is_empty());
        let salen = escribir(&mut base, novela, "2026-12-09", "10:00:00", 50);
        assert_eq!(tipos(&salen), [(TipoLogro::DeVuelta, 7.0)]);
        assert!(escribir(&mut base, novela, "2026-12-09", "12:00:00", 50).is_empty());
    }

    #[test]
    fn una_cifra_redonda_se_celebra_una_vez_en_cada_proyecto() {
        let (mut base, novela) = con_novela(9_900);
        let salen = escribir(&mut base, novela, "2026-12-01", "10:00:00", 150);
        assert_eq!(tipos(&salen), [(TipoLogro::CifraRedonda, 10_000.0)]);
        // Baja de diez mil y las vuelve a pasar otro día
        base.conexion
            .execute("UPDATE proyecto SET palabras_iniciales = 9800", [])
            .unwrap();
        assert!(escribir(&mut base, novela, "2026-12-03", "10:00:00", 150).is_empty());
    }

    #[test]
    fn un_objetivo_con_retraso_que_se_recupera() {
        let (mut base, novela) = con_novela(0);
        let ahora = momento(&base, "2026-12-07 09:00:00");
        // 1.000 palabras en diez días
        let objetivo = FichaObjetivo {
            desde: dia("2026-12-07"),
            plazos: vec![Plazo::Fecha(dia("2026-12-16"))],
            ..ficha(Periodo::Unico, 1_000.0)
        };
        base.guardar_objetivo(None, &objetivo, ahora).unwrap();
        // El jueves tendría que llevar 300 al empezar y no lleva nada.
        let salen = tipos(&escribir(&mut base, novela, "2026-12-10", "10:00:00", 400));
        assert!(salen.contains(&(TipoLogro::Remontada, 400.0)), "{salen:?}");
    }

    #[test]
    fn la_concentracion_se_apunta_una_vez_por_escalon() {
        let (mut base, novela) = con_novela(0);
        let inicio = momento(&base, "2026-12-07 10:00:00");
        let sesion = base
            .iniciar_sesion(novela, None, &Opciones::por_defecto(vec![]), inicio)
            .unwrap();
        let a_los = |minutos: i64| {
            base.apuntar_concentracion(sesion, minutos, inicio + minutos * 60)
                .unwrap()
                .map(|uno| uno.valor)
        };
        assert_eq!(a_los(24), None);
        assert_eq!(a_los(25), Some(25.0));
        assert_eq!(a_los(26), None);
        assert_eq!(a_los(50), Some(50.0));
    }

    /// Con un año de sesiones y seis objetivos. Con dos, en la versión optimizada, tardó 41 ms.
    #[test]
    fn un_ano_de_historial_se_recorre_entero() {
        let (mut base, novela) = con_novela(0);
        let primero = dia("2026-01-01");
        for numero in 0..365 {
            let dia = primero.mas(numero).to_string();
            manana(&mut base, novela, &dia, 400);
        }
        let ahora = momento(&base, "2026-12-31 12:00:00");
        for periodo in [Periodo::Diario, Periodo::Semanal, Periodo::Mensual] {
            for meta in [300.0, 12_000.0] {
                let objetivo = FichaObjetivo {
                    desde: primero,
                    ..ficha(periodo, meta)
                };
                base.guardar_objetivo(None, &objetivo, ahora).unwrap();
            }
        }
        let rachas = base.rachas(ahora).unwrap();
        assert_eq!(rachas.escritura.actual, 365);
    }
}
