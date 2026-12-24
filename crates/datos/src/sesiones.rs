//! La vida de cada sesión: inicio, pausas, salidas, metas, cierre inesperado y final.

use nucleo::{Anterior, Cifras, Hecho, Lote, Meta, Metas, OrigenPausa, Papel};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;

use crate::etiquetas::{APLICACIONES_DE_SESION, ETIQUETAS_DE_SESION};
use crate::plantillas::Opciones;
use crate::registros::sumar_lote;
use crate::{Base, ErrorDatos, Resultado};

/// Una sesión sin finalizar, tal como quedó guardada.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SesionAbierta {
    pub numero: i64,
    pub proyecto: i64,
    pub opciones: Opciones,
    pub metas: Metas,
    pub anterior: Anterior,
    /// La última vez que se supo de ella.
    pub ultima_senal: i64,
}

/// Lo que se rellena en el resumen antes de finalizar.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Cierre {
    pub nota: String,
    pub etiquetas: Vec<i64>,
    /// Total del proyecto según el editor, si se quiere corregir.
    pub total: Option<i64>,
}

impl Base {
    /// Crea una sesión activa y devuelve su número.
    pub fn iniciar_sesion(
        &mut self,
        proyecto: i64,
        plantilla: Option<i64>,
        opciones: &Opciones,
        ahora: i64,
    ) -> Resultado<i64> {
        opciones.validar()?;
        let transaccion = self.conexion.transaction()?;
        transaccion.execute(
            "INSERT INTO sesion (proyecto_id, plantilla_id, al_salir, margen_salida_s,
               reanudar_al_volver, meta_minutos, meta_palabras, alarma_tiempo,
               alarma_palabras, sonido, volumen, estado, inicio, dia_inicio, ultima_senal)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'activa',
               strftime('%Y-%m-%dT%H:%M:%SZ', ?12, 'unixepoch'),
               date(?12, 'unixepoch', 'localtime'),
               strftime('%Y-%m-%dT%H:%M:%SZ', ?12, 'unixepoch'))",
            params![
                proyecto,
                plantilla,
                opciones.al_salir(),
                opciones.margen_salida_s,
                opciones.reanudar_al_volver,
                opciones.meta_minutos,
                opciones.meta_palabras,
                opciones.alarma_tiempo,
                opciones.alarma_palabras,
                opciones.sonido,
                opciones.volumen,
                ahora
            ],
        )?;
        let sesion = transaccion.last_insert_rowid();
        APLICACIONES_DE_SESION.cambiar(&transaccion, sesion, &opciones.aplicaciones)?;
        ETIQUETAS_DE_SESION.cambiar(&transaccion, sesion, &opciones.etiquetas)?;
        transaccion.commit()?;
        Ok(sesion)
    }

    /// Guarda lo pendiente de una sesión junto con su señal de vida, todo o nada.
    pub fn guardar_avance(
        &mut self,
        sesion: i64,
        palabras: &[Lote],
        hechos: &[Hecho],
        ahora: i64,
    ) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        for lote in palabras {
            sumar_lote(&transaccion, sesion, lote)?;
        }
        for hecho in hechos {
            apuntar(&transaccion, sesion, hecho)?;
        }
        transaccion.execute(
            "UPDATE sesion SET
               ultima_senal = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
             WHERE id = ?1",
            params![sesion, ahora],
        )?;
        transaccion.commit()?;
        Ok(())
    }

    /// La sesión sin finalizar, si hay alguna.
    pub fn sesion_abierta(&self) -> Resultado<Option<SesionAbierta>> {
        let abierta = self
            .conexion
            .query_row(
                "SELECT s.*, unixepoch(s.inicio) AS inicio_s,
                   unixepoch(s.ultima_senal) AS senal_s,
                   unixepoch(s.meta_tiempo_en) AS tiempo_en_s,
                   unixepoch(s.meta_palabras_en) AS palabras_en_s,
                   v.pausa_s, v.escritas, v.borradas, v.modificadas, v.pegadas
                 FROM sesion s JOIN v_sesion v ON v.id = s.id
                 WHERE s.estado <> 'finalizada'",
                [],
                |fila| {
                    let opciones = Opciones::de_fila(fila)?;
                    Ok(SesionAbierta {
                        numero: fila.get("id")?,
                        proyecto: fila.get("proyecto_id")?,
                        metas: Metas {
                            tiempo_en: fila.get("tiempo_en_s")?,
                            palabras_en: fila.get("palabras_en_s")?,
                            ..opciones.metas()
                        },
                        opciones,
                        anterior: Anterior {
                            inicio: fila.get("inicio_s")?,
                            pausado: fila.get("pausa_s")?,
                            cifras: Cifras {
                                escritas: fila.get("escritas")?,
                                borradas: fila.get("borradas")?,
                                modificadas: fila.get("modificadas")?,
                                pegadas: fila.get("pegadas")?,
                            },
                        },
                        ultima_senal: fila.get("senal_s")?,
                    })
                },
            )
            .optional()?;
        let Some(mut abierta) = abierta else {
            return Ok(None);
        };
        abierta.opciones.aplicaciones =
            APLICACIONES_DE_SESION.leer(&self.conexion, abierta.numero)?;
        abierta.opciones.etiquetas = ETIQUETAS_DE_SESION.leer(&self.conexion, abierta.numero)?;
        Ok(Some(abierta))
    }

    /// Al abrir la aplicación, marca como interrumpida la sesión que quedara abierta.
    pub fn marcar_interrumpida(&self) -> Resultado<()> {
        self.conexion.execute(
            "UPDATE sesion SET estado = 'interrumpida' WHERE estado <> 'finalizada'",
            [],
        )?;
        Ok(())
    }

    /// Continúa una sesión interrumpida. El tiempo desde la última señal es una pausa.
    pub fn continuar_sesion(&mut self, sesion: i64, ahora: i64) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        for tabla in ["pausa", "tramo_foco"] {
            transaccion.execute(
                &format!(
                    "UPDATE {tabla} SET fin = (SELECT ultima_senal FROM sesion WHERE id = ?1)
                     WHERE sesion_id = ?1 AND fin IS NULL"
                ),
                [sesion],
            )?;
        }
        transaccion.execute(
            "INSERT INTO pausa (sesion_id, inicio, fin, origen)
             SELECT id, ultima_senal, strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'),
               'cierre'
             FROM sesion WHERE id = ?1 AND unixepoch(ultima_senal) < ?2",
            params![sesion, ahora],
        )?;
        transaccion.execute(
            "UPDATE sesion SET estado = 'activa',
               ultima_senal = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
             WHERE id = ?1",
            params![sesion, ahora],
        )?;
        transaccion.commit()?;
        Ok(())
    }

    /// Finaliza una sesión en el momento `fin`, con lo que se ha rellenado en el resumen.
    pub fn finalizar_sesion(
        &mut self,
        sesion: i64,
        fin: i64,
        cierre: &Cierre,
        ahora: i64,
    ) -> Resultado<()> {
        if cierre.total.is_some_and(|total| total < 0) {
            return Err(ErrorDatos::NoValido("El total no puede ser negativo."));
        }
        let transaccion = self.conexion.transaction()?;
        comprobar_fin(&transaccion, sesion, fin, ahora)?;

        // Lo que empezó después del final sobra; lo que seguía abierto termina en él.
        for tabla in ["pausa", "tramo_foco"] {
            transaccion.execute(
                &format!("DELETE FROM {tabla} WHERE sesion_id = ?1 AND unixepoch(inicio) >= ?2"),
                params![sesion, fin],
            )?;
            transaccion.execute(
                &format!(
                    "UPDATE {tabla} SET fin = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
                     WHERE sesion_id = ?1 AND (fin IS NULL OR unixepoch(fin) > ?2)"
                ),
                params![sesion, fin],
            )?;
        }
        let nota = cierre.nota.trim();
        transaccion.execute(
            "UPDATE sesion SET estado = 'finalizada',
               fin = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'),
               ultima_senal = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'),
               dia_fin = date(?2, 'unixepoch', 'localtime'),
               meta_tiempo_en = iif(unixepoch(meta_tiempo_en) <= ?2, meta_tiempo_en, NULL),
               nota = nullif(?3, '')
             WHERE id = ?1",
            params![sesion, fin, nota],
        )?;
        ETIQUETAS_DE_SESION.cambiar(&transaccion, sesion, &cierre.etiquetas)?;
        if let Some(total) = cierre.total {
            ajustar_total(&transaccion, sesion, total, fin)?;
        }
        transaccion.commit()?;
        Ok(())
    }

    /// Anota el motivo de la última pausa.
    pub fn anotar_motivo(&self, sesion: i64, motivo: &str) -> Resultado<()> {
        self.conexion.execute(
            "UPDATE pausa SET motivo = nullif(?2, '')
             WHERE id = (SELECT max(id) FROM pausa WHERE sesion_id = ?1)",
            params![sesion, motivo.trim()],
        )?;
        Ok(())
    }
}

/// Guarda algo que ha pasado en una sesión.
fn apuntar(conexion: &Connection, sesion: i64, hecho: &Hecho) -> Resultado<()> {
    match hecho {
        Hecho::PausaEmpieza { origen, momento } => {
            conexion.execute(
                "INSERT INTO pausa (sesion_id, inicio, origen)
                 VALUES (?1, strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'), ?3)",
                params![sesion, momento, texto_origen(*origen)],
            )?;
            cambiar_estado(conexion, sesion, "en_pausa")?;
        }
        Hecho::PausaTermina { momento } => {
            terminar(conexion, "pausa", sesion, *momento)?;
            cambiar_estado(conexion, sesion, "activa")?;
        }
        Hecho::TramoEmpieza { lugar, momento } => {
            let Some(papel) = lugar.foco.papel() else {
                return Ok(());
            };
            conexion.execute(
                "INSERT INTO tramo_foco (sesion_id, aplicacion_id, programa, papel, inicio)
                 VALUES (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%SZ', ?5, 'unixepoch'))",
                params![
                    sesion,
                    lugar.foco.aplicacion(),
                    lugar.programa,
                    texto_papel(papel),
                    momento
                ],
            )?;
        }
        Hecho::TramoTermina { momento } => terminar(conexion, "tramo_foco", sesion, *momento)?,
        Hecho::MetaAlcanzada { meta, momento } => {
            let columna = match meta {
                Meta::Tiempo => "meta_tiempo_en",
                Meta::Palabras => "meta_palabras_en",
            };
            conexion.execute(
                &format!(
                    "UPDATE sesion
                     SET {columna} = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
                     WHERE id = ?1"
                ),
                params![sesion, momento],
            )?;
        }
    }
    Ok(())
}

/// Pone el final a la pausa o al tramo que esté abierto.
fn terminar(conexion: &Connection, tabla: &str, sesion: i64, momento: i64) -> Resultado<()> {
    conexion.execute(
        &format!(
            "UPDATE {tabla} SET fin = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
             WHERE sesion_id = ?1 AND fin IS NULL"
        ),
        params![sesion, momento],
    )?;
    Ok(())
}

fn cambiar_estado(conexion: &Connection, sesion: i64, estado: &str) -> Resultado<()> {
    conexion.execute(
        "UPDATE sesion SET estado = ?2 WHERE id = ?1",
        params![sesion, estado],
    )?;
    Ok(())
}

/// Comprueba que la hora de finalizar cabe entre lo que ya está guardado y ahora.
fn comprobar_fin(conexion: &Connection, sesion: i64, fin: i64, ahora: i64) -> Resultado<()> {
    if fin > ahora {
        return Err(ErrorDatos::NoValido("Esa hora todavía no ha llegado."));
    }
    let minimo: i64 = conexion.query_row(
        "SELECT max(unixepoch(s.inicio), coalesce((SELECT max(unixepoch(r.momento))
           FROM registro_palabras r WHERE r.sesion_id = s.id), 0))
         FROM sesion s WHERE s.id = ?1",
        [sesion],
        |fila| fila.get(0),
    )?;
    // Las palabras que siguen a una meta se apuntan un segundo después de ella, para poder
    // separarlas. Ese segundo de más no debe impedir finalizar.
    if fin + 1 < minimo {
        return Err(ErrorDatos::NoValido(
            "La sesión no puede acabar antes de sus últimas palabras.",
        ));
    }
    Ok(())
}

/// Guarda la diferencia entre el total del editor y el del proyecto.
fn ajustar_total(conexion: &Connection, sesion: i64, total: i64, momento: i64) -> Resultado<()> {
    let (proyecto, calculado): (i64, i64) = conexion.query_row(
        "SELECT p.id, p.palabras_iniciales
           + coalesce((SELECT sum(r.escritas + r.pegadas - r.borradas)
               FROM registro_palabras r WHERE r.proyecto_id = p.id), 0)
         FROM sesion s JOIN proyecto p ON p.id = s.proyecto_id WHERE s.id = ?1",
        [sesion],
        |fila| Ok((fila.get(0)?, fila.get(1)?)),
    )?;
    let diferencia = total - calculado;
    if diferencia == 0 {
        return Ok(());
    }
    conexion.execute(
        "INSERT INTO registro_palabras (proyecto_id, sesion_id, momento, dia, escritas,
           borradas, origen)
         VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%SZ', ?3, 'unixepoch'),
           date(?3, 'unixepoch', 'localtime'), ?4, ?5, 'ajuste')",
        params![
            proyecto,
            sesion,
            momento,
            diferencia.max(0),
            (-diferencia).max(0)
        ],
    )?;
    Ok(())
}

fn texto_origen(origen: OrigenPausa) -> &'static str {
    match origen {
        OrigenPausa::Manual => "manual",
        OrigenPausa::Salida => "salida",
        OrigenPausa::Suspension => "suspension",
        OrigenPausa::Cierre => "cierre",
    }
}

fn texto_papel(papel: Papel) -> &'static str {
    match papel {
        Papel::Escritura => "escritura",
        Papel::Apoyo => "apoyo",
        Papel::Fuera => "fuera",
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::proyectos::pruebas::ficha;
    use nucleo::{ClaseTecla, Foco, Lugar, Sesion};

    fn normales() -> Opciones {
        Opciones::por_defecto(vec![])
    }

    /// Una base con un proyecto de 100 palabras y una sesión empezada en el segundo 1.000.
    fn con_sesion(opciones: &Opciones) -> (Base, i64) {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 100), 0).unwrap();
        let sesion = base
            .iniciar_sesion(proyecto, None, opciones, 1_000)
            .unwrap();
        (base, sesion)
    }

    fn tiempos(base: &Base) -> (i64, i64, i64) {
        base.conexion
            .query_row(
                "SELECT total_s, pausa_s, trabajado_s FROM v_sesion",
                [],
                |fila| Ok((fila.get(0)?, fila.get(1)?, fila.get(2)?)),
            )
            .unwrap()
    }

    fn cuantas(base: &Base, consulta: &str) -> i64 {
        base.conexion
            .query_row(consulta, [], |fila| fila.get(0))
            .unwrap()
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

    fn lugar(foco: Foco, programa: &str) -> Lugar {
        Lugar {
            foco,
            programa: Some(programa.into()),
        }
    }

    fn escribir(sesion: &mut Sesion, palabras: usize, ahora: i64) {
        for _ in 0..palabras {
            sesion.pulsar(ClaseTecla::Letra, ahora);
            sesion.pulsar(ClaseTecla::Separador, ahora);
        }
    }

    #[test]
    fn solo_puede_haber_una_sesion_abierta() {
        let (mut base, sesion) = con_sesion(&normales());
        assert!(base.iniciar_sesion(1, None, &normales(), 2_000).is_err());
        base.finalizar_sesion(sesion, 3_000, &Cierre::default(), 3_000)
            .unwrap();
        assert!(base.iniciar_sesion(1, None, &normales(), 4_000).is_ok());
    }

    /// La primera mitad de la condición de la fase 2, hasta la base de datos.
    #[test]
    fn salir_pausa_y_volver_reanuda() {
        let (mut base, numero) = con_sesion(&normales());
        let mut sesion = Sesion::iniciar(normales().condiciones(), Metas::default(), 1_000);
        let obsidian = lugar(Foco::Escritura(None), "Obsidian");
        sesion.cambiar_lugar(obsidian.clone(), 1_000);
        sesion.cambiar_lugar(lugar(Foco::Fuera, "WhatsApp"), 1_020);
        sesion.avanzar(1_025);
        guardar(&mut base, numero, &mut sesion, 1_025);
        assert_eq!(
            cuantas(
                &base,
                "SELECT count(*) FROM sesion WHERE estado = 'en_pausa'"
            ),
            1
        );
        sesion.cambiar_lugar(obsidian, 1_100);
        guardar(&mut base, numero, &mut sesion, 1_130);
        assert_eq!(tiempos(&base), (130, 80, 50));

        let detalle = base.detalle_sesion(numero).unwrap();
        assert_eq!(detalle.salidas.len(), 1);
        assert_eq!(detalle.salidas[0].programa.as_deref(), Some("WhatsApp"));
        assert_eq!(detalle.salidas[0].fin, Some(1_100));
    }

    /// La segunda mitad: el proceso muere y se continúa.
    #[test]
    fn continuar_tras_un_cierre_convierte_el_hueco_en_pausa() {
        let opciones = Opciones {
            meta_palabras: Some(5),
            ..normales()
        };
        let (mut base, numero) = con_sesion(&opciones);
        let mut sesion = Sesion::iniciar(opciones.condiciones(), opciones.metas(), 1_000);
        sesion.cambiar_lugar(lugar(Foco::Escritura(None), "Obsidian"), 1_000);
        escribir(&mut sesion, 3, 1_010);
        guardar(&mut base, numero, &mut sesion, 1_020);
        // Estas dos no llegan a guardarse
        escribir(&mut sesion, 2, 1_028);
        drop(sesion);

        base.marcar_interrumpida().unwrap();
        base.continuar_sesion(numero, 5_000).unwrap();
        let abierta = base.sesion_abierta().unwrap().unwrap();
        assert_eq!(abierta.anterior.cifras.escritas, 3);
        assert_eq!(abierta.opciones, opciones);
        let mut sesion = Sesion::continuar(
            abierta.opciones.condiciones(),
            abierta.metas,
            abierta.anterior,
            5_000,
        );
        assert_eq!(sesion.trabajado(5_000), 20, "solo hasta la última señal");
        sesion.cambiar_lugar(lugar(Foco::Escritura(None), "Obsidian"), 5_000);
        escribir(&mut sesion, 2, 5_010);
        assert!(sesion.metas().palabras_en.is_some());
        guardar(&mut base, numero, &mut sesion, 5_010);
        assert_eq!(tiempos(&base), (4_010, 3_980, 30));
        assert_eq!(
            cuantas(&base, "SELECT count(*) FROM pausa WHERE origen = 'cierre'"),
            1
        );
    }

    #[test]
    fn continuar_una_sesion_que_estaba_en_pausa_no_cuenta_dos_veces_el_hueco() {
        let (mut base, numero) = con_sesion(&normales());
        let mut sesion = Sesion::iniciar(normales().condiciones(), Metas::default(), 1_000);
        sesion.pausar(1_030);
        guardar(&mut base, numero, &mut sesion, 1_030);
        base.marcar_interrumpida().unwrap();
        base.continuar_sesion(numero, 2_000).unwrap();
        let abierta = base.sesion_abierta().unwrap().unwrap();
        assert_eq!(abierta.anterior.pausado, 970);
        assert_eq!(tiempos(&base).2, 30);
    }

    #[test]
    fn una_interrumpida_se_puede_finalizar_con_otra_hora() {
        let (mut base, numero) = con_sesion(&normales());
        let lote = Lote {
            momento: 1_050,
            aplicacion: None,
            cifras: Cifras {
                escritas: 4,
                ..Cifras::default()
            },
        };
        base.guardar_avance(numero, &[lote], &[], 1_070).unwrap();
        base.marcar_interrumpida().unwrap();
        let abierta = base.sesion_abierta().unwrap().unwrap();
        assert_eq!(abierta.ultima_senal, 1_070);

        let cierre = Cierre::default();
        for mala in [900, 1_040, 9_000] {
            assert!(
                base.finalizar_sesion(numero, mala, &cierre, 8_000).is_err(),
                "{mala}"
            );
        }
        base.finalizar_sesion(numero, 1_300, &cierre, 8_000)
            .unwrap();
        assert_eq!(tiempos(&base), (300, 0, 300));
        assert!(base.sesion_abierta().unwrap().is_none());
    }

    #[test]
    fn se_puede_finalizar_en_el_mismo_segundo_en_que_se_alcanza_la_meta() {
        let opciones = Opciones {
            meta_palabras: Some(2),
            ..normales()
        };
        let (mut base, numero) = con_sesion(&opciones);
        let mut sesion = Sesion::iniciar(opciones.condiciones(), opciones.metas(), 1_000);
        sesion.cambiar_lugar(lugar(Foco::Escritura(None), "Obsidian"), 1_000);
        escribir(&mut sesion, 3, 1_010);
        sesion.pausar(1_010);
        guardar(&mut base, numero, &mut sesion, 1_010);
        base.finalizar_sesion(numero, 1_010, &Cierre::default(), 1_010)
            .unwrap();
        let ficha = base.ficha_sesion(numero).unwrap();
        assert_eq!(ficha.avance, 3);
        assert_eq!(ficha.meta_palabras_en, Some(1_010));
    }

    #[test]
    fn finalizar_descarta_la_pausa_del_resumen() {
        let (mut base, numero) = con_sesion(&normales());
        let mut sesion = Sesion::iniciar(normales().condiciones(), Metas::default(), 1_000);
        sesion.avanzar(1_030);
        // Al pulsar «Finalizar» el tiempo se para, y el resumen se guarda un rato después
        sesion.pausar(1_060);
        guardar(&mut base, numero, &mut sesion, 1_060);
        base.finalizar_sesion(numero, 1_060, &Cierre::default(), 1_200)
            .unwrap();
        assert_eq!(tiempos(&base), (60, 0, 60));
        assert_eq!(cuantas(&base, "SELECT count(*) FROM pausa"), 0);
    }

    #[test]
    fn el_total_del_editor_corrige_el_avance_y_no_lo_escrito() {
        for (total, ajuste) in [(125, 15), (104, -6), (110, 0)] {
            let (mut base, numero) = con_sesion(&normales());
            let lote = Lote {
                momento: 1_010,
                aplicacion: None,
                cifras: Cifras {
                    escritas: 12,
                    borradas: 2,
                    ..Cifras::default()
                },
            };
            base.guardar_avance(numero, &[lote], &[], 1_010).unwrap();
            let cierre = Cierre {
                nota: "  capítulo 3 ".into(),
                total: Some(total),
                ..Cierre::default()
            };
            base.finalizar_sesion(numero, 1_020, &cierre, 1_020)
                .unwrap();
            assert_eq!(base.proyectos().unwrap()[0].total, total);
            let pasada = &base.historial(10).unwrap()[0];
            assert_eq!((pasada.escritas, pasada.borradas), (12, 2));
            assert_eq!((pasada.ajuste, pasada.avance), (ajuste, 10 + ajuste));
            assert_eq!(pasada.nota.as_deref(), Some("capítulo 3"));
        }
    }

    #[test]
    fn el_motivo_se_anota_en_la_ultima_pausa() {
        let (mut base, numero) = con_sesion(&normales());
        let mut sesion = Sesion::iniciar(normales().condiciones(), Metas::default(), 1_000);
        sesion.pausar(1_010);
        sesion.reanudar(1_020);
        sesion.pausar(1_030);
        guardar(&mut base, numero, &mut sesion, 1_030);
        base.anotar_motivo(numero, " café ").unwrap();
        let motivos: Vec<Option<String>> = base
            .detalle_sesion(numero)
            .unwrap()
            .pausas
            .into_iter()
            .map(|pausa| pausa.motivo)
            .collect();
        assert_eq!(motivos, [None, Some("café".into())]);
    }

    #[test]
    fn cambiar_la_plantilla_no_altera_las_sesiones_hechas() {
        use crate::plantillas::pruebas::plantilla;
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let opciones = Opciones {
            meta_minutos: Some(30),
            ..normales()
        };
        let numero = base
            .guardar_plantilla(None, &plantilla("Mañanas", opciones.clone()))
            .unwrap();
        base.iniciar_sesion(proyecto, Some(numero), &opciones, 1_000)
            .unwrap();
        base.borrar_plantilla(numero).unwrap();
        let abierta = base.sesion_abierta().unwrap().unwrap();
        assert_eq!(abierta.opciones.meta_minutos, Some(30));
    }
}
