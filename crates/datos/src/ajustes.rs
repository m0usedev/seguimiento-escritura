//! Preferencias generales, como pares de clave y valor.

use nucleo::Lado;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::logros::{Grupo, TipoLogro};
use crate::{Base, ErrorDatos, Resultado};

/// Proyecto con el que empieza la próxima sesión.
const PROYECTO_ACTUAL: &str = "proyecto_actual";

/// Con qué colores se ve una ventana.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tema {
    /// Los que tenga Windows.
    Sistema,
    Claro,
    Oscuro,
}

impl Tema {
    /// El nombre con el que se guarda.
    fn texto(self) -> &'static str {
        match self {
            Self::Sistema => "sistema",
            Self::Claro => "claro",
            Self::Oscuro => "oscuro",
        }
    }
}

/// Una de las dos ventanas de la aplicación.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Ventana {
    Principal,
    Widget,
}

impl Ventana {
    /// El nombre con el que se guarda, que es también el que le da Tauri.
    pub fn texto(self) -> &'static str {
        match self {
            Self::Principal => "principal",
            Self::Widget => "widget",
        }
    }
}

/// La esquina de la pantalla en la que salen los logros.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Esquina {
    ArribaIzquierda,
    ArribaDerecha,
    AbajoIzquierda,
    AbajoDerecha,
}

impl Esquina {
    /// El nombre con el que se guarda.
    fn texto(self) -> &'static str {
        match self {
            Self::ArribaIzquierda => "arriba_izquierda",
            Self::ArribaDerecha => "arriba_derecha",
            Self::AbajoIzquierda => "abajo_izquierda",
            Self::AbajoDerecha => "abajo_derecha",
        }
    }

    /// A qué lados de la pantalla se arrima: a lo ancho y a lo alto.
    pub fn lados(self) -> (Lado, Lado) {
        match self {
            Self::ArribaIzquierda => (Lado::Principio, Lado::Principio),
            Self::ArribaDerecha => (Lado::Final, Lado::Principio),
            Self::AbajoIzquierda => (Lado::Principio, Lado::Final),
            Self::AbajoDerecha => (Lado::Final, Lado::Final),
        }
    }
}

/// Lo que se elige en los ajustes sobre cómo se ve y suena la aplicación. La ventana
/// principal y el widget van por separado. Las alarmas de las metas van en cada plantilla.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Preferencias {
    /// Calla de una vez las dos ventanas y las alarmas, sin tocar lo elegido para cada una.
    pub silencio: bool,
    /// Apaga o enciende a la vez todo lo que suena en la ventana principal.
    pub sonido_principal: bool,
    /// De 0 a 100.
    pub volumen_principal: i64,
    pub premios_principal: bool,
    pub botones_principal: bool,
    pub reducir_movimiento_principal: bool,
    /// Lo mismo, para el widget.
    pub sonido_widget: bool,
    pub volumen_widget: i64,
    pub hitos_widget: bool,
    pub premios_widget: bool,
    pub botones_widget: bool,
    pub reducir_movimiento_widget: bool,
    /// Cada cuántas palabras hay un hito, si la plantilla no dice otra cosa. Con 0 no hay.
    pub palabras_por_hito: i64,
    /// Si los logros salen en la pantalla. Sin esto no salen, diga lo que diga la sesión.
    pub logros: bool,
    /// Los grupos de logros de serie que salen en la pantalla. Los demás se guardan igual.
    pub logros_rachas: bool,
    pub logros_concentracion: bool,
    pub logros_superarse: bool,
    pub logros_progreso: bool,
    /// Los segundos que se queda cada uno, de 2 a 30.
    pub segundos_logro: i64,
    pub esquina_logros: Esquina,
    /// La que se abre al interrumpir una sesión por cumplir su meta, si no hay widget.
    pub noticia_sin_widget: Ventana,
    pub tema_principal: Tema,
    pub tema_widget: Tema,
    /// En tanto por ciento, como en un navegador.
    pub zoom_principal: i64,
    pub zoom_widget: i64,
    /// En tanto por ciento, del 40 al 100.
    pub opacidad_widget: i64,
    /// Si con el ratón encima tiene otra opacidad, y cuál.
    pub cambiar_opacidad_encima: bool,
    pub opacidad_widget_encima: i64,
    /// No se puede arrastrar, para no moverlo sin querer.
    pub bloquear_widget: bool,
    /// Si se ve el calendario en el apartado de los objetivos.
    pub calendario_objetivos: bool,
    /// Los días que lo borrado aguanta en la papelera.
    pub dias_papelera: i64,
}

impl Preferencias {
    /// Si un logro sale en la pantalla. Los que no son de serie no tienen grupo que apagar.
    pub fn ensena(&self, tipo: TipoLogro) -> bool {
        let su_grupo = match tipo.grupo() {
            None => true,
            Some(Grupo::Rachas) => self.logros_rachas,
            Some(Grupo::Concentracion) => self.logros_concentracion,
            Some(Grupo::Superarse) => self.logros_superarse,
            Some(Grupo::Progreso) => self.logros_progreso,
        };
        self.logros && su_grupo
    }
}

impl Default for Preferencias {
    fn default() -> Self {
        Self {
            silencio: false,
            sonido_principal: true,
            volumen_principal: 60,
            premios_principal: true,
            botones_principal: false,
            reducir_movimiento_principal: false,
            sonido_widget: true,
            volumen_widget: 60,
            hitos_widget: true,
            premios_widget: true,
            botones_widget: false,
            reducir_movimiento_widget: false,
            palabras_por_hito: 100,
            logros: true,
            logros_rachas: true,
            logros_concentracion: true,
            logros_superarse: true,
            logros_progreso: true,
            segundos_logro: 5,
            esquina_logros: Esquina::AbajoDerecha,
            noticia_sin_widget: Ventana::Widget,
            tema_principal: Tema::Sistema,
            tema_widget: Tema::Oscuro,
            zoom_principal: 100,
            zoom_widget: 100,
            opacidad_widget: 100,
            cambiar_opacidad_encima: false,
            opacidad_widget_encima: 100,
            bloquear_widget: false,
            calendario_objetivos: true,
            dias_papelera: 5,
        }
    }
}

impl Base {
    /// Lee un ajuste. `None` si nunca se ha guardado.
    pub fn ajuste(&self, clave: &str) -> Resultado<Option<String>> {
        let valor = self
            .conexion
            .query_row(
                "SELECT valor FROM ajuste WHERE clave = ?1",
                [clave],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(valor)
    }

    /// Guarda un ajuste o cambia el que hubiera.
    pub fn guardar_ajuste(&self, clave: &str, valor: &str) -> Resultado<()> {
        self.conexion.execute(
            "INSERT INTO ajuste (clave, valor) VALUES (?1, ?2)
             ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor",
            params![clave, valor],
        )?;
        Ok(())
    }

    /// Las preferencias guardadas. Las que nunca se han tocado salen con su valor de fábrica.
    pub fn preferencias(&self) -> Resultado<Preferencias> {
        let fabrica = Preferencias::default();
        Ok(Preferencias {
            silencio: self.si_o_no("silencio", fabrica.silencio)?,
            sonido_principal: self.si_o_no("sonido_principal", fabrica.sonido_principal)?,
            premios_principal: self.si_o_no("premios_principal", fabrica.premios_principal)?,
            botones_principal: self.si_o_no("botones_principal", fabrica.botones_principal)?,
            reducir_movimiento_principal: self.si_o_no(
                "reducir_movimiento_principal",
                fabrica.reducir_movimiento_principal,
            )?,
            sonido_widget: self.si_o_no("sonido_widget", fabrica.sonido_widget)?,
            hitos_widget: self.si_o_no("hitos_widget", fabrica.hitos_widget)?,
            premios_widget: self.si_o_no("premios_widget", fabrica.premios_widget)?,
            botones_widget: self.si_o_no("botones_widget", fabrica.botones_widget)?,
            reducir_movimiento_widget: self.si_o_no(
                "reducir_movimiento_widget",
                fabrica.reducir_movimiento_widget,
            )?,
            volumen_principal: self.numero("volumen_principal", fabrica.volumen_principal)?,
            volumen_widget: self.numero("volumen_widget", fabrica.volumen_widget)?,
            palabras_por_hito: self.numero("palabras_por_hito", fabrica.palabras_por_hito)?,
            logros: self.si_o_no("logros", fabrica.logros)?,
            logros_rachas: self.si_o_no("logros_rachas", fabrica.logros_rachas)?,
            logros_concentracion: self
                .si_o_no("logros_concentracion", fabrica.logros_concentracion)?,
            logros_superarse: self.si_o_no("logros_superarse", fabrica.logros_superarse)?,
            logros_progreso: self.si_o_no("logros_progreso", fabrica.logros_progreso)?,
            segundos_logro: self.numero("segundos_logro", fabrica.segundos_logro)?,
            esquina_logros: match self.ajuste("esquina_logros")?.as_deref() {
                Some("arriba_izquierda") => Esquina::ArribaIzquierda,
                Some("arriba_derecha") => Esquina::ArribaDerecha,
                Some("abajo_izquierda") => Esquina::AbajoIzquierda,
                Some("abajo_derecha") => Esquina::AbajoDerecha,
                _ => fabrica.esquina_logros,
            },
            noticia_sin_widget: match self.ajuste("noticia_sin_widget")?.as_deref() {
                Some("principal") => Ventana::Principal,
                Some("widget") => Ventana::Widget,
                _ => fabrica.noticia_sin_widget,
            },
            tema_principal: self.tema("tema_principal", fabrica.tema_principal)?,
            tema_widget: self.tema("tema_widget", fabrica.tema_widget)?,
            zoom_principal: self.numero("zoom_principal", fabrica.zoom_principal)?,
            zoom_widget: self.numero("zoom_widget", fabrica.zoom_widget)?,
            opacidad_widget: self.numero("opacidad_widget", fabrica.opacidad_widget)?,
            cambiar_opacidad_encima: self
                .si_o_no("cambiar_opacidad_encima", fabrica.cambiar_opacidad_encima)?,
            opacidad_widget_encima: self
                .numero("opacidad_widget_encima", fabrica.opacidad_widget_encima)?,
            bloquear_widget: self.si_o_no("bloquear_widget", fabrica.bloquear_widget)?,
            calendario_objetivos: self
                .si_o_no("calendario_objetivos", fabrica.calendario_objetivos)?,
            dias_papelera: self.numero("dias_papelera", fabrica.dias_papelera)?,
        })
    }

    /// Guarda todas las preferencias.
    pub fn guardar_preferencias(&self, nuevas: &Preferencias) -> Resultado<()> {
        let volumenes = [nuevas.volumen_principal, nuevas.volumen_widget];
        if !volumenes.iter().all(|volumen| (0..=100).contains(volumen)) {
            return Err(ErrorDatos::NoValido("El volumen va de 0 a 100."));
        }
        if !(0..=100_000).contains(&nuevas.palabras_por_hito) {
            return Err(ErrorDatos::NoValido(
                "Las palabras entre hitos van de 0 a 100.000.",
            ));
        }
        if !(2..=30).contains(&nuevas.segundos_logro) {
            return Err(ErrorDatos::NoValido(
                "Los logros se quedan entre 2 y 30 segundos.",
            ));
        }
        let zooms = [nuevas.zoom_principal, nuevas.zoom_widget];
        if !zooms.iter().all(|zoom| (80..=150).contains(zoom)) {
            return Err(ErrorDatos::NoValido("El zoom va del 80 al 150 %."));
        }
        let opacidades = [nuevas.opacidad_widget, nuevas.opacidad_widget_encima];
        if !opacidades.iter().all(|una| (40..=100).contains(una)) {
            return Err(ErrorDatos::NoValido("La opacidad va del 40 al 100 %."));
        }
        if !(1..=365).contains(&nuevas.dias_papelera) {
            return Err(ErrorDatos::NoValido(
                "Los días de la papelera van de 1 a 365.",
            ));
        }
        for (clave, valor) in [
            ("silencio", i64::from(nuevas.silencio)),
            ("sonido_principal", i64::from(nuevas.sonido_principal)),
            ("premios_principal", i64::from(nuevas.premios_principal)),
            ("botones_principal", i64::from(nuevas.botones_principal)),
            (
                "reducir_movimiento_principal",
                i64::from(nuevas.reducir_movimiento_principal),
            ),
            ("sonido_widget", i64::from(nuevas.sonido_widget)),
            ("hitos_widget", i64::from(nuevas.hitos_widget)),
            ("premios_widget", i64::from(nuevas.premios_widget)),
            ("botones_widget", i64::from(nuevas.botones_widget)),
            (
                "reducir_movimiento_widget",
                i64::from(nuevas.reducir_movimiento_widget),
            ),
            ("volumen_principal", nuevas.volumen_principal),
            ("volumen_widget", nuevas.volumen_widget),
            ("palabras_por_hito", nuevas.palabras_por_hito),
            ("logros", i64::from(nuevas.logros)),
            ("logros_rachas", i64::from(nuevas.logros_rachas)),
            (
                "logros_concentracion",
                i64::from(nuevas.logros_concentracion),
            ),
            ("logros_superarse", i64::from(nuevas.logros_superarse)),
            ("logros_progreso", i64::from(nuevas.logros_progreso)),
            ("segundos_logro", nuevas.segundos_logro),
            ("zoom_principal", nuevas.zoom_principal),
            ("zoom_widget", nuevas.zoom_widget),
            ("opacidad_widget", nuevas.opacidad_widget),
            (
                "cambiar_opacidad_encima",
                i64::from(nuevas.cambiar_opacidad_encima),
            ),
            ("opacidad_widget_encima", nuevas.opacidad_widget_encima),
            ("bloquear_widget", i64::from(nuevas.bloquear_widget)),
            (
                "calendario_objetivos",
                i64::from(nuevas.calendario_objetivos),
            ),
            ("dias_papelera", nuevas.dias_papelera),
        ] {
            self.guardar_ajuste(clave, &valor.to_string())?;
        }
        self.guardar_ajuste("esquina_logros", nuevas.esquina_logros.texto())?;
        self.guardar_ajuste("noticia_sin_widget", nuevas.noticia_sin_widget.texto())?;
        self.guardar_ajuste("tema_principal", nuevas.tema_principal.texto())?;
        self.guardar_ajuste("tema_widget", nuevas.tema_widget.texto())
    }

    /// Un tema guardado. Si falta o no se entiende, vale `si_falta`.
    fn tema(&self, clave: &str, si_falta: Tema) -> Resultado<Tema> {
        Ok(match self.ajuste(clave)?.as_deref() {
            Some("sistema") => Tema::Sistema,
            Some("claro") => Tema::Claro,
            Some("oscuro") => Tema::Oscuro,
            _ => si_falta,
        })
    }

    /// Un ajuste que es un número. Si falta o no se entiende, vale `si_falta`.
    fn numero(&self, clave: &str, si_falta: i64) -> Resultado<i64> {
        let guardado = self.ajuste(clave)?;
        Ok(guardado
            .and_then(|valor| valor.parse().ok())
            .unwrap_or(si_falta))
    }

    /// Un ajuste que se guarda como «1» o «0».
    fn si_o_no(&self, clave: &str, si_falta: bool) -> Resultado<bool> {
        Ok(self.numero(clave, i64::from(si_falta))? != 0)
    }

    /// Número del proyecto elegido, si no está archivado ni en la papelera.
    pub fn proyecto_actual(&self) -> Resultado<Option<i64>> {
        let proyecto = self
            .conexion
            .query_row(
                "SELECT p.id FROM ajuste a JOIN proyecto p ON p.id = a.valor
                 WHERE a.clave = ?1 AND p.archivado = 0 AND p.borrado_en IS NULL",
                [PROYECTO_ACTUAL],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(proyecto)
    }

    /// Elige el proyecto de las próximas sesiones. Si también tiene la plantilla que estaba
    /// elegida, sigue elegida ahí; si no, se queda sin plantilla.
    pub fn elegir_proyecto(&self, proyecto: i64) -> Resultado<()> {
        let plantilla = self.misma_plantilla_en(proyecto)?;
        self.guardar_ajuste(PROYECTO_ACTUAL, &proyecto.to_string())?;
        self.recordar_plantilla(plantilla)
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;

    #[test]
    fn las_preferencias_salen_de_fabrica_y_se_recuerdan() {
        let base = en_memoria();
        assert_eq!(base.preferencias().unwrap(), Preferencias::default());
        let nuevas = Preferencias {
            silencio: true,
            volumen_principal: 0,
            botones_principal: true,
            hitos_widget: false,
            reducir_movimiento_widget: true,
            palabras_por_hito: 250,
            logros: false,
            logros_rachas: false,
            logros_progreso: false,
            segundos_logro: 12,
            esquina_logros: Esquina::ArribaIzquierda,
            noticia_sin_widget: Ventana::Principal,
            tema_principal: Tema::Oscuro,
            tema_widget: Tema::Sistema,
            zoom_principal: 120,
            opacidad_widget: 60,
            cambiar_opacidad_encima: true,
            opacidad_widget_encima: 90,
            bloquear_widget: true,
            calendario_objetivos: false,
            dias_papelera: 30,
            ..Preferencias::default()
        };
        base.guardar_preferencias(&nuevas).unwrap();
        assert_eq!(base.preferencias().unwrap(), nuevas);
    }

    #[test]
    fn un_grupo_apagado_calla_solo_los_suyos() {
        let sin_rachas = Preferencias {
            logros_rachas: false,
            ..Preferencias::default()
        };
        assert!(!sin_rachas.ensena(TipoLogro::SemanaRedonda));
        assert!(sin_rachas.ensena(TipoLogro::RecordDia));
        assert!(sin_rachas.ensena(TipoLogro::Hito));
        let ninguno = Preferencias {
            logros: false,
            ..Preferencias::default()
        };
        assert!(!ninguno.ensena(TipoLogro::RecordDia));
    }

    #[test]
    fn no_guarda_preferencias_imposibles() {
        let base = en_memoria();
        for mala in [
            Preferencias {
                volumen_widget: 101,
                ..Preferencias::default()
            },
            Preferencias {
                palabras_por_hito: -1,
                ..Preferencias::default()
            },
            Preferencias {
                segundos_logro: 1,
                ..Preferencias::default()
            },
            Preferencias {
                zoom_widget: 200,
                ..Preferencias::default()
            },
            Preferencias {
                opacidad_widget: 0,
                ..Preferencias::default()
            },
            Preferencias {
                opacidad_widget_encima: 101,
                ..Preferencias::default()
            },
            Preferencias {
                dias_papelera: 0,
                ..Preferencias::default()
            },
        ] {
            assert!(base.guardar_preferencias(&mala).is_err());
        }
        assert_eq!(base.preferencias().unwrap(), Preferencias::default());
    }
}
