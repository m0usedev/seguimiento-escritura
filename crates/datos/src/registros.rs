//! Las palabras: las del teclado, por aplicación y minuto, y las añadidas a mano.

use nucleo::Lote;
use rusqlite::{params, Connection};

use crate::{Base, ErrorDatos, Resultado};

impl Base {
    /// Suma palabras a mano en un día, o las resta si son negativas.
    ///
    /// `dia` es una fecha local como «2026-12-24» y no puede ser posterior a hoy.
    pub fn anadir_a_mano(
        &self,
        proyecto: i64,
        dia: &str,
        palabras: i64,
        ahora: i64,
    ) -> Resultado<()> {
        if palabras == 0 {
            return Err(ErrorDatos::NoValido("Indica cuántas palabras."));
        }
        // SQLite devuelve la misma fecha solo si está bien escrita y existe.
        let valido: Option<bool> = self.conexion.query_row(
            "SELECT date(?1) = ?1 AND ?1 <= date(?2, 'unixepoch', 'localtime')",
            params![dia, ahora],
            |fila| fila.get(0),
        )?;
        if valido != Some(true) {
            return Err(ErrorDatos::NoValido(
                "El día no es válido o todavía no ha llegado.",
            ));
        }
        // Se anota a mediodía: es una hora que existe todos los días del año.
        self.conexion.execute(
            "INSERT INTO registro_palabras
               (proyecto_id, momento, dia, escritas, borradas, origen)
             VALUES (?1, strftime('%Y-%m-%dT%H:%M:%SZ', ?2 || ' 12:00:00', 'utc'),
               ?2, ?3, ?4, 'manual')",
            params![proyecto, dia, palabras.max(0), (-palabras).max(0)],
        )?;
        Ok(())
    }
}

/// Suma un lote a su fila, o la crea si es el primero de ese momento y aplicación.
pub(crate) fn sumar_lote(conexion: &Connection, sesion: i64, lote: &Lote) -> Resultado<()> {
    let cifras = lote.cifras;
    let valores = params![
        sesion,
        lote.aplicacion,
        lote.momento,
        cifras.escritas,
        cifras.borradas,
        cifras.modificadas,
        cifras.pegadas
    ];
    // «IS» compara también cuando no hay aplicación, cosa que «=» no hace.
    let sumadas = conexion.execute(
        "UPDATE registro_palabras SET
           escritas = escritas + ?4, borradas = borradas + ?5,
           modificadas = modificadas + ?6, pegadas = pegadas + ?7
         WHERE sesion_id = ?1 AND aplicacion_id IS ?2 AND origen = 'teclado'
           AND momento = strftime('%Y-%m-%dT%H:%M:%SZ', ?3, 'unixepoch')",
        valores,
    )?;
    if sumadas == 0 {
        conexion.execute(
            "INSERT INTO registro_palabras (proyecto_id, sesion_id, aplicacion_id,
               momento, dia, escritas, borradas, modificadas, pegadas, origen)
             SELECT proyecto_id, id, ?2,
               strftime('%Y-%m-%dT%H:%M:%SZ', ?3, 'unixepoch'),
               date(?3, 'unixepoch', 'localtime'), ?4, ?5, ?6, ?7, 'teclado'
             FROM sesion WHERE id = ?1",
            valores,
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::aplicaciones::Papel;
    use crate::base::pruebas::en_memoria;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha;
    use crate::sesiones::Cierre;
    use nucleo::{Cifras, ClaseTecla, Foco, Lugar, Metas, Sesion};

    /// 24 de diciembre de 2026 a las 12:00 UTC.
    const MEDIODIA: i64 = 1_798_113_600;

    fn cuantas_filas(base: &Base, tabla: &str) -> i64 {
        base.conexion
            .query_row(&format!("SELECT count(*) FROM {tabla}"), [], |fila| {
                fila.get(0)
            })
            .unwrap()
    }

    fn teclear(sesion: &mut Sesion, tecla: ClaseTecla, veces: usize, ahora: i64) {
        for _ in 0..veces {
            sesion.pulsar(tecla, ahora);
        }
    }

    fn escribir_palabras(sesion: &mut Sesion, cuantas: usize, ahora: i64) {
        for _ in 0..cuantas {
            teclear(sesion, ClaseTecla::Letra, 4, ahora);
            sesion.pulsar(ClaseTecla::Separador, ahora);
        }
    }

    fn guardar(base: &mut Base, numero: i64, sesion: &mut Sesion, ahora: i64) {
        base.guardar_avance(
            numero,
            sesion.palabras_pendientes(),
            sesion.hechos_pendientes(),
            ahora,
        )
        .unwrap();
        sesion.dar_por_guardado();
    }

    fn lote(momento: i64, escritas: u32) -> Lote {
        Lote {
            momento,
            aplicacion: None,
            cifras: Cifras {
                escritas,
                ..Cifras::default()
            },
        }
    }

    /// La condición para dar por terminada la fase 1, de la tecla a la base de datos.
    #[test]
    fn mil_palabras_borrar_dos_y_escribir_dos() {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 0), MEDIODIA).unwrap();
        let obsidian = base
            .anadir_aplicacion("Obsidian", "Obsidian.exe", Papel::Escritura)
            .unwrap();
        let opciones = Opciones::por_defecto(vec![obsidian]);
        let numero = base
            .iniciar_sesion(proyecto, None, &opciones, MEDIODIA)
            .unwrap();

        let mut sesion = Sesion::iniciar(opciones.condiciones(), Metas::default(), MEDIODIA);
        let en_obsidian = Lugar {
            foco: Foco::Escritura(Some(obsidian)),
            programa: None,
            web: None,
        };
        sesion.cambiar_lugar(en_obsidian, MEDIODIA);
        // Diez palabras cada seis segundos y un guardado tras cada tanda
        for tanda in 0..100 {
            let ahora = MEDIODIA + tanda * 6;
            escribir_palabras(&mut sesion, 10, ahora);
            guardar(&mut base, numero, &mut sesion, ahora);
        }
        // Dos palabras de cuatro letras con su espacio
        let final_ = MEDIODIA + 600;
        teclear(&mut sesion, ClaseTecla::Retroceso, 10, final_);
        escribir_palabras(&mut sesion, 2, final_);
        sesion.pausar(final_);
        guardar(&mut base, numero, &mut sesion, final_);
        base.finalizar_sesion(numero, final_, &Cierre::default(), final_)
            .unwrap();

        let (escritas, borradas, avance): (i64, i64, i64) = base
            .conexion
            .query_row(
                "SELECT escritas, borradas, avance FROM v_sesion",
                [],
                |fila| Ok((fila.get(0)?, fila.get(1)?, fila.get(2)?)),
            )
            .unwrap();
        assert_eq!((escritas, borradas, avance), (1_002, 2, 1_000));
        assert_eq!(base.proyectos().unwrap()[0].total, 1_000);
        assert_eq!(
            cuantas_filas(&base, "registro_palabras"),
            11,
            "una por minuto"
        );
    }

    #[test]
    fn sin_aplicaciones_elegidas_tambien_se_suma_a_la_misma_fila() {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let sesion = base
            .iniciar_sesion(proyecto, None, &Opciones::por_defecto(vec![]), MEDIODIA)
            .unwrap();
        for ahora in [MEDIODIA, MEDIODIA + 10] {
            base.guardar_avance(sesion, &[lote(MEDIODIA, 3)], &[], ahora)
                .unwrap();
        }
        assert_eq!(cuantas_filas(&base, "registro_palabras"), 1);
        assert_eq!(base.proyectos().unwrap()[0].total, 6);
    }

    #[test]
    fn al_cruzar_la_medianoche_cada_minuto_queda_en_su_dia() {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        // La medianoche local de este ordenador, sea cual sea su zona horaria
        let medianoche: i64 = base
            .conexion
            .query_row(
                "SELECT unixepoch('2026-12-25 00:00:00', 'utc')",
                [],
                |fila| fila.get(0),
            )
            .unwrap();
        let opciones = Opciones::por_defecto(vec![]);
        let sesion = base
            .iniciar_sesion(proyecto, None, &opciones, medianoche - 1_800)
            .unwrap();
        // Se guardan juntas, ya pasada la medianoche
        let lotes = [lote(medianoche - 1, 600), lote(medianoche, 200)];
        base.guardar_avance(sesion, &lotes, &[], medianoche + 5)
            .unwrap();

        let mut consulta = base
            .conexion
            .prepare("SELECT dia, sum(escritas) FROM registro_palabras GROUP BY dia")
            .unwrap();
        let dias: Vec<(String, i64)> = consulta
            .query_map([], |fila| Ok((fila.get(0)?, fila.get(1)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert_eq!(
            dias,
            [("2026-12-24".into(), 600), ("2026-12-25".into(), 200)]
        );
    }

    #[test]
    fn a_mano_se_suma_o_se_resta_y_queda_marcado() {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 100), 0).unwrap();
        base.anadir_a_mano(proyecto, "2026-12-20", 50, MEDIODIA)
            .unwrap();
        base.anadir_a_mano(proyecto, "2026-12-20", -20, MEDIODIA)
            .unwrap();
        assert_eq!(base.proyectos().unwrap()[0].total, 130);
        let manuales: i64 = base
            .conexion
            .query_row(
                "SELECT count(*) FROM registro_palabras WHERE origen = 'manual'",
                [],
                |fila| fila.get(0),
            )
            .unwrap();
        assert_eq!(manuales, 2);
    }

    #[test]
    fn a_mano_no_acepta_fechas_malas_ni_futuras() {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        for dia in ["2026-02-30", "ayer", "", "2027-01-01"] {
            assert!(
                base.anadir_a_mano(proyecto, dia, 5, MEDIODIA).is_err(),
                "{dia}"
            );
        }
        assert!(base
            .anadir_a_mano(proyecto, "2026-12-24", 0, MEDIODIA)
            .is_err());
    }
}
