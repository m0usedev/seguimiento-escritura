//! Inicio, señal de vida y final de cada sesión.

use rusqlite::params;

use crate::{Base, Resultado};

impl Base {
    /// Crea una sesión activa y devuelve su número.
    pub fn iniciar_sesion(
        &mut self,
        proyecto: i64,
        aplicaciones: &[i64],
        ahora: i64,
    ) -> Resultado<i64> {
        let transaccion = self.conexion.transaction()?;
        transaccion.execute(
            "INSERT INTO sesion (proyecto_id, estado, inicio, dia_inicio, ultima_senal)
             VALUES (?1, 'activa',
               strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'),
               date(?2, 'unixepoch', 'localtime'),
               strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'))",
            params![proyecto, ahora],
        )?;
        let sesion = transaccion.last_insert_rowid();
        for aplicacion in aplicaciones {
            transaccion.execute(
                "INSERT INTO sesion_aplicacion (sesion_id, aplicacion_id) VALUES (?1, ?2)",
                params![sesion, aplicacion],
            )?;
        }
        transaccion.commit()?;
        Ok(sesion)
    }

    /// Marca el final de una sesión.
    pub fn finalizar_sesion(&self, sesion: i64, ahora: i64) -> Resultado<()> {
        self.conexion.execute(
            "UPDATE sesion SET estado = 'finalizada',
               fin = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'),
               ultima_senal = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'),
               dia_fin = date(?2, 'unixepoch', 'localtime')
             WHERE id = ?1",
            params![sesion, ahora],
        )?;
        Ok(())
    }

    /// Finaliza la sesión que quedara abierta por un cierre inesperado.
    ///
    /// Su final es la última señal de vida. En la fase 2 se podrá elegir si continuarla.
    pub fn cerrar_sesiones_a_medias(&self) -> Resultado<usize> {
        let cerradas = self.conexion.execute(
            "UPDATE sesion SET estado = 'finalizada', fin = ultima_senal,
               dia_fin = date(ultima_senal, 'localtime')
             WHERE estado <> 'finalizada'",
            [],
        )?;
        Ok(cerradas)
    }
}

#[cfg(test)]
mod pruebas {
    use crate::base::pruebas::en_memoria;
    use crate::proyectos::pruebas::ficha;

    #[test]
    fn solo_puede_haber_una_sesion_abierta() {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let sesion = base.iniciar_sesion(proyecto, &[], 1_000).unwrap();
        assert!(base.iniciar_sesion(proyecto, &[], 2_000).is_err());
        base.finalizar_sesion(sesion, 3_000).unwrap();
        assert!(base.iniciar_sesion(proyecto, &[], 4_000).is_ok());
    }

    #[test]
    fn una_sesion_a_medias_termina_en_su_ultima_senal() {
        let mut base = en_memoria();
        let proyecto = base.crear_proyecto(&ficha("Novela", 0), 0).unwrap();
        let sesion = base.iniciar_sesion(proyecto, &[], 1_000).unwrap();
        base.guardar_palabras(sesion, &[], 1_070).unwrap();

        assert_eq!(base.cerrar_sesiones_a_medias().unwrap(), 1);
        assert_eq!(base.cerrar_sesiones_a_medias().unwrap(), 0);
        let (estado, segundos): (String, i64) = base
            .conexion
            .query_row("SELECT estado, total_s FROM v_sesion", [], |fila| {
                Ok((fila.get(0)?, fila.get(1)?))
            })
            .unwrap();
        assert_eq!((estado.as_str(), segundos), ("finalizada", 70));
    }
}
