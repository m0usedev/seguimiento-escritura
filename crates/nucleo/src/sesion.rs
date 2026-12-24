//! La sesión: decide cuándo se cuenta y en qué aplicación.

use std::collections::BTreeMap;

use crate::{Cifras, ClaseTecla, Contador, TextoPegado};

/// Dónde está el usuario, según las aplicaciones elegidas.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Foco {
    /// En un programa que no cuenta.
    Fuera,
    /// En uno que cuenta. Lleva el número de la aplicación, o nada si no se ha elegido
    /// ninguna y cuentan todas.
    Dentro(Option<i64>),
}

/// Las aplicaciones en las que se cuentan palabras.
#[derive(Debug, Clone, Default)]
pub struct Reglas {
    /// Número de cada aplicación y nombre de su ejecutable, en minúsculas.
    escritura: Vec<(i64, String)>,
}

impl Reglas {
    /// Prepara las reglas. Sin ninguna aplicación, cuenta cualquier programa.
    pub fn nuevas(escritura: impl IntoIterator<Item = (i64, String)>) -> Self {
        Self {
            escritura: escritura
                .into_iter()
                .map(|(numero, ejecutable)| (numero, ejecutable.to_lowercase()))
                .collect(),
        }
    }

    /// Dice si en un programa se cuenta, sin distinguir mayúsculas.
    pub fn foco(&self, programa: &str) -> Foco {
        if self.escritura.is_empty() {
            return Foco::Dentro(None);
        }
        let programa = programa.to_lowercase();
        self.escritura
            .iter()
            .find(|(_, ejecutable)| *ejecutable == programa)
            .map_or(Foco::Fuera, |(numero, _)| Foco::Dentro(Some(*numero)))
    }
}

/// Palabras hechas en un minuto y una aplicación, aún sin guardar.
///
/// `minuto` son los minutos desde 1970. Anotarlo al teclear, y no al guardar, hace que
/// lo escrito antes de medianoche quede siempre en su día.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Lote {
    pub minuto: i64,
    pub aplicacion: Option<i64>,
    pub cifras: Cifras,
}

/// Una sesión de escritura. Nace activa y termina con `finalizar`.
#[derive(Debug)]
pub struct Sesion {
    activa: bool,
    foco: Foco,
    /// Un contador por aplicación: cada una tiene su texto y su cursor.
    contadores: BTreeMap<Option<i64>, Contador>,
    pendientes: Vec<Lote>,
}

impl Sesion {
    /// Empieza una sesión. Hasta saber qué programa está delante, no cuenta.
    pub fn iniciar() -> Self {
        Self {
            activa: true,
            foco: Foco::Fuera,
            contadores: BTreeMap::new(),
            pendientes: Vec::new(),
        }
    }

    /// Termina la sesión y cuenta la última palabra aunque no lleve espacio.
    pub fn finalizar(&mut self, minuto: i64) {
        self.cambiar_foco(Foco::Fuera, minuto);
        self.activa = false;
    }

    /// Anota que ha cambiado el programa que está delante.
    ///
    /// Dejar una aplicación equivale a una pausa: su palabra a medias se da por terminada.
    pub fn cambiar_foco(&mut self, foco: Foco, minuto: i64) {
        self.anotar(minuto, |contador| contador.cerrar_palabra());
        // Si cuentan todos los programas, el contador es común y el texto, otro.
        if self.foco == Foco::Dentro(None) {
            self.anotar(minuto, |contador| contador.perder_referencia());
        }
        self.foco = foco;
    }

    /// Cuenta una tecla, solo si la sesión está contando.
    pub fn pulsar(&mut self, tecla: ClaseTecla, minuto: i64) {
        self.anotar(minuto, |contador| contador.pulsar(tecla));
    }

    /// Cuenta un texto pegado, solo si la sesión está contando.
    pub fn pegar(&mut self, texto: TextoPegado, minuto: i64) {
        self.anotar(minuto, |contador| contador.pegar(texto));
    }

    /// Si no ha terminado.
    pub fn activa(&self) -> bool {
        self.activa
    }

    /// Si lo que se escriba ahora mismo cuenta.
    pub fn contando(&self) -> bool {
        self.activa && self.foco != Foco::Fuera
    }

    /// La suma de todas las aplicaciones.
    pub fn cifras(&self) -> Cifras {
        let mut total = Cifras::default();
        for contador in self.contadores.values() {
            total += contador.cifras();
        }
        total
    }

    /// Lo que falta por guardar en la base de datos.
    pub fn pendientes(&self) -> &[Lote] {
        &self.pendientes
    }

    /// Se llama cuando lo pendiente ya está guardado.
    pub fn dar_por_guardado(&mut self) {
        self.pendientes.clear();
    }

    /// Hace algo con el contador de la aplicación actual y apunta lo que ha cambiado.
    fn anotar(&mut self, minuto: i64, accion: impl FnOnce(&mut Contador)) {
        let Foco::Dentro(aplicacion) = self.foco else {
            return;
        };
        if !self.activa {
            return;
        }

        let contador = self.contadores.entry(aplicacion).or_default();
        let antes = contador.cifras();
        accion(contador);
        let cifras = contador.cifras().desde(&antes);
        if cifras.vacias() {
            return;
        }

        let mismo_lote = self
            .pendientes
            .iter_mut()
            .find(|lote| lote.minuto == minuto && lote.aplicacion == aplicacion);
        match mismo_lote {
            Some(lote) => lote.cifras += cifras,
            None => self.pendientes.push(Lote {
                minuto,
                aplicacion,
                cifras,
            }),
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const OBSIDIAN: Foco = Foco::Dentro(Some(1));
    const WORD: Foco = Foco::Dentro(Some(2));

    fn escribir_palabra(sesion: &mut Sesion, minuto: i64) {
        sesion.pulsar(ClaseTecla::Letra, minuto);
        sesion.pulsar(ClaseTecla::Separador, minuto);
    }

    fn lote(minuto: i64, aplicacion: Option<i64>, escritas: u32) -> Lote {
        Lote {
            minuto,
            aplicacion,
            cifras: Cifras {
                escritas,
                ..Cifras::default()
            },
        }
    }

    #[test]
    fn las_reglas_reconocen_la_aplicacion_sin_mirar_mayusculas() {
        let reglas = Reglas::nuevas([(1, "Obsidian.exe".into()), (2, "WINWORD.EXE".into())]);
        assert_eq!(reglas.foco("obsidian.EXE"), OBSIDIAN);
        assert_eq!(reglas.foco("winword.exe"), WORD);
        assert_eq!(reglas.foco("WhatsApp.exe"), Foco::Fuera);
    }

    #[test]
    fn sin_aplicaciones_elegidas_cuenta_en_cualquiera() {
        assert_eq!(Reglas::default().foco("WhatsApp.exe"), Foco::Dentro(None));
    }

    #[test]
    fn solo_cuenta_con_una_aplicacion_elegida_delante() {
        let mut sesion = Sesion::iniciar();
        escribir_palabra(&mut sesion, 0);
        assert!(!sesion.contando());
        sesion.cambiar_foco(OBSIDIAN, 0);
        escribir_palabra(&mut sesion, 0);
        sesion.cambiar_foco(Foco::Fuera, 0);
        escribir_palabra(&mut sesion, 0);
        assert_eq!(sesion.cifras().escritas, 1);
    }

    #[test]
    fn terminada_la_sesion_no_se_cuenta_nada_mas() {
        let mut sesion = Sesion::iniciar();
        sesion.cambiar_foco(OBSIDIAN, 0);
        sesion.pulsar(ClaseTecla::Letra, 0);
        sesion.finalizar(0);
        assert_eq!(sesion.cifras().escritas, 1, "la última, aunque sin espacio");
        sesion.cambiar_foco(OBSIDIAN, 0);
        escribir_palabra(&mut sesion, 0);
        assert_eq!(sesion.cifras().escritas, 1);
        assert!(!sesion.activa());
    }

    #[test]
    fn cada_aplicacion_recuerda_su_propio_texto() {
        let mut sesion = Sesion::iniciar();
        sesion.cambiar_foco(OBSIDIAN, 0);
        escribir_palabra(&mut sesion, 0);
        sesion.cambiar_foco(WORD, 0);
        // En Word no hay nada conocido: esto no borra la palabra de Obsidian
        sesion.pulsar(ClaseTecla::Retroceso, 0);
        sesion.pulsar(ClaseTecla::Retroceso, 0);
        assert_eq!(sesion.cifras().borradas, 0);
        sesion.cambiar_foco(OBSIDIAN, 0);
        sesion.pulsar(ClaseTecla::Retroceso, 0);
        sesion.pulsar(ClaseTecla::Retroceso, 0);
        assert_eq!(sesion.cifras().borradas, 1);
    }

    #[test]
    fn lo_pendiente_se_agrupa_por_minuto_y_aplicacion() {
        let mut sesion = Sesion::iniciar();
        sesion.cambiar_foco(OBSIDIAN, 10);
        escribir_palabra(&mut sesion, 10);
        escribir_palabra(&mut sesion, 10);
        escribir_palabra(&mut sesion, 11);
        sesion.cambiar_foco(WORD, 11);
        escribir_palabra(&mut sesion, 11);
        assert_eq!(
            sesion.pendientes(),
            [
                lote(10, Some(1), 2),
                lote(11, Some(1), 1),
                lote(11, Some(2), 1)
            ]
        );
        sesion.dar_por_guardado();
        assert!(sesion.pendientes().is_empty());
        assert_eq!(sesion.cifras().escritas, 4, "guardar no borra la cuenta");
    }

    #[test]
    fn salir_apunta_la_palabra_a_medias_en_la_aplicacion_que_se_deja() {
        let mut sesion = Sesion::iniciar();
        sesion.cambiar_foco(OBSIDIAN, 5);
        sesion.pulsar(ClaseTecla::Letra, 5);
        sesion.cambiar_foco(WORD, 5);
        assert_eq!(sesion.pendientes(), [lote(5, Some(1), 1)]);
    }
}
