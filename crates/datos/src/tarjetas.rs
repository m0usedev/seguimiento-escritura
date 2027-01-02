//! Las tarjetas del panel: lo que tienen en común los calendarios y las gráficas.
//!
//! Están en la misma zona y se mezclan, así que comparten el orden. Cada clase guarda lo suyo en
//! su tabla, y las dos tienen las columnas `orden`, `ancho`, `alto` y `borrado_en`.

use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::{Base, ErrorDatos, Resultado};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Clase {
    Calendario,
    Grafica,
}

/// Cuál es. El número solo no basta: el calendario 1 y la gráfica 1 son dos tarjetas.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tarjeta {
    pub clase: Clase,
    pub id: i64,
}

impl Clase {
    /// La tabla en la que se guarda.
    fn tabla(self) -> &'static str {
        match self {
            Self::Calendario => "calendario",
            Self::Grafica => "grafica",
        }
    }
}

/// El sitio de una tarjeta nueva: detrás de todas, también de las que se han borrado.
pub(crate) const AL_FINAL: &str = "(SELECT coalesce(max(orden), 0) + 1 FROM
    (SELECT orden FROM calendario UNION ALL SELECT orden FROM grafica))";

pub(crate) fn comprobar_tamano(ancho: i64, alto: i64) -> Resultado<()> {
    if (1..=3).contains(&ancho) && (1..=3).contains(&alto) {
        Ok(())
    } else {
        Err(ErrorDatos::NoValido("Ese tamaño no existe."))
    }
}

/// Un color es como «#aa3355». Sin ninguno, se usa el de la aplicación.
pub(crate) fn comprobar_color(color: Option<&str>) -> Resultado<()> {
    let Some(color) = color else {
        return Ok(());
    };
    let cifras = color.strip_prefix('#').unwrap_or_default();
    if cifras.len() == 6 && cifras.chars().all(|cifra| cifra.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err(ErrorDatos::NoValido("El color no es válido."))
    }
}

/// Falla si una orden no ha cambiado ninguna tarjeta.
pub(crate) fn exigir_una(cambiadas: usize) -> Resultado<()> {
    if cambiadas == 0 {
        return Err(ErrorDatos::NoValido("Esa tarjeta ya no existe."));
    }
    Ok(())
}

impl Base {
    /// Cambia solo el tamaño, al estirar la tarjeta.
    pub fn cambiar_tamano_de_tarjeta(&self, cual: Tarjeta, ancho: i64, alto: i64) -> Resultado<()> {
        comprobar_tamano(ancho, alto)?;
        let tabla = cual.clase.tabla();
        exigir_una(self.conexion.execute(
            &format!("UPDATE {tabla} SET ancho = ?2, alto = ?3 WHERE id = ?1"),
            params![cual.id, ancho, alto],
        )?)
    }

    /// Pone las tarjetas en ese orden. Las que no estén en la lista van detrás.
    pub fn ordenar_tarjetas(&mut self, tarjetas: &[Tarjeta]) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        for clase in [Clase::Calendario, Clase::Grafica] {
            transaccion.execute(
                &format!("UPDATE {} SET orden = orden + ?1", clase.tabla()),
                [tarjetas.len() as i64],
            )?;
        }
        for (orden, cual) in tarjetas.iter().enumerate() {
            transaccion.execute(
                &format!("UPDATE {} SET orden = ?2 WHERE id = ?1", cual.clase.tabla()),
                params![cual.id, orden as i64 + 1],
            )?;
        }
        transaccion.commit()?;
        Ok(())
    }

    /// Quita una tarjeta del panel. Se puede recuperar con «Deshacer».
    ///
    /// No sale en la papelera: no tiene datos, solo lo que se eligió para verlos. Se elimina
    /// del todo cuando caduca lo de la papelera.
    pub fn borrar_tarjeta(&self, cual: Tarjeta, ahora: i64) -> Resultado<()> {
        let tabla = cual.clase.tabla();
        exigir_una(self.conexion.execute(
            &format!(
                "UPDATE {tabla} SET borrado_en = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
                 WHERE id = ?1 AND borrado_en IS NULL"
            ),
            params![cual.id, ahora],
        )?)
    }

    /// Devuelve al panel una tarjeta borrada, en el sitio en el que estaba.
    pub fn recuperar_tarjeta(&self, cual: Tarjeta) -> Resultado<()> {
        let tabla = cual.clase.tabla();
        exigir_una(self.conexion.execute(
            &format!("UPDATE {tabla} SET borrado_en = NULL WHERE id = ?1"),
            [cual.id],
        )?)
    }
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::calendarios::pruebas::calendario;
    use crate::graficas::pruebas::grafica;
    use crate::graficas::{Agrupacion, MedidaGrafica};

    pub fn el_calendario(id: i64) -> Tarjeta {
        Tarjeta {
            clase: Clase::Calendario,
            id,
        }
    }

    pub fn la_grafica(id: i64) -> Tarjeta {
        Tarjeta {
            clase: Clase::Grafica,
            id,
        }
    }

    /// Los nombres de todas, como se ven en el panel.
    fn nombres(base: &Base) -> Vec<String> {
        let calendarios = base.calendarios().unwrap().into_iter();
        let graficas = base.graficas().unwrap().into_iter();
        let mut todas: Vec<(i64, String)> = calendarios
            .map(|uno| (uno.orden, uno.ficha.nombre))
            .chain(graficas.map(|una| (una.orden, una.ficha.nombre)))
            .collect();
        todas.sort();
        todas.into_iter().map(|(_, nombre)| nombre).collect()
    }

    #[test]
    fn se_mezclan_y_las_nuevas_van_al_final() {
        let mut base = en_memoria();
        // De partida, los calendarios delante.
        assert_eq!(
            nombres(&base)[..3],
            ["Palabras", "Tiempo", "Palabras por día"]
        );
        let orden = [la_grafica(4), el_calendario(2), la_grafica(1)];
        base.ordenar_tarjetas(&orden).unwrap();
        assert_eq!(
            nombres(&base),
            [
                "Metas alcanzadas",
                "Tiempo",
                "Palabras por día",
                "Palabras",
                "Tiempo por semana",
                "Ritmo por hora del día"
            ]
        );
        let nueva = grafica(MedidaGrafica::Escritas, Agrupacion::Dia);
        base.guardar_grafica(None, &nueva).unwrap();
        base.guardar_calendario(None, &calendario("Otro")).unwrap();
        assert_eq!(nombres(&base)[6..], ["Prueba", "Otro"]);
    }

    #[test]
    fn se_estiran_se_borran_y_vuelven_a_su_sitio() {
        let base = en_memoria();
        let (calendario, grafica) = (el_calendario(1), la_grafica(1));
        base.cambiar_tamano_de_tarjeta(grafica, 1, 2).unwrap();
        // Con el mismo número, la otra no cambia.
        let tamano = base.calendarios().unwrap()[0].ficha.ancho;
        assert_eq!((tamano, base.graficas().unwrap()[0].ficha.ancho), (2, 1));
        assert!(base.cambiar_tamano_de_tarjeta(calendario, 4, 2).is_err());

        let antes = nombres(&base);
        base.borrar_tarjeta(calendario, 1_000).unwrap();
        assert!(base.borrar_tarjeta(calendario, 1_000).is_err());
        assert_eq!(nombres(&base).len(), antes.len() - 1);
        base.recuperar_tarjeta(calendario).unwrap();
        assert_eq!(nombres(&base), antes);
    }

    #[test]
    fn cuando_caducan_ya_no_se_pueden_recuperar() {
        let mut base = en_memoria();
        for cual in [el_calendario(2), la_grafica(2)] {
            base.borrar_tarjeta(cual, 1_000).unwrap();
            base.eliminar_caducados(1, 1_000 + 86_400).unwrap();
            assert!(base.recuperar_tarjeta(cual).is_err());
        }
    }
}
