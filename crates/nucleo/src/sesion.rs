//! La sesión: decide cuándo se cuenta.
//!
//! En la fase 0 vive solo en memoria y no guarda nada.

use crate::{ClaseTecla, Contador};

/// Una sesión de escritura y los programas en los que cuenta.
#[derive(Debug)]
pub struct Sesion {
    programas: Vec<String>,
    activa: bool,
    /// Si el programa que está delante es uno de los elegidos.
    dentro: bool,
    contador: Contador,
}

impl Sesion {
    /// Prepara una sesión sin iniciarla. Con la lista vacía cuenta cualquier programa.
    pub fn nueva(programas: &[&str]) -> Self {
        Self {
            programas: programas.iter().map(|nombre| nombre.to_string()).collect(),
            activa: false,
            dentro: false,
            contador: Contador::default(),
        }
    }

    /// Empieza de cero. Hasta saber qué programa está delante, no cuenta.
    pub fn iniciar(&mut self) {
        self.contador = Contador::default();
        self.dentro = false;
        self.activa = true;
    }

    /// Termina la sesión y cuenta la última palabra aunque no lleve espacio.
    pub fn finalizar(&mut self) {
        self.contador.cerrar_palabra();
        self.dentro = false;
        self.activa = false;
    }

    /// Anota si el programa que está delante es uno de los elegidos.
    ///
    /// Salir equivale a una pausa, así que la palabra a medias se da por terminada.
    pub fn cambiar_foco(&mut self, dentro: bool) {
        if !dentro {
            self.contador.cerrar_palabra();
        }
        self.dentro = dentro;
    }

    /// Cuenta una tecla, solo si la sesión está contando.
    pub fn pulsar(&mut self, tecla: ClaseTecla) {
        if self.contando() {
            self.contador.pulsar(tecla);
        }
    }

    /// Indica si en ese programa se cuentan palabras, sin distinguir mayúsculas.
    pub fn es_elegido(&self, programa: &str) -> bool {
        let programa = programa.to_lowercase();
        self.programas.is_empty()
            || self
                .programas
                .iter()
                .any(|elegido| elegido.to_lowercase() == programa)
    }

    /// Si hay una sesión en marcha.
    pub fn activa(&self) -> bool {
        self.activa
    }

    /// Si lo que se escriba ahora mismo cuenta.
    pub fn contando(&self) -> bool {
        self.activa && self.dentro
    }

    /// Palabras escritas en la sesión.
    pub fn escritas(&self) -> u32 {
        self.contador.escritas()
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn escribir_palabra(sesion: &mut Sesion) {
        sesion.pulsar(ClaseTecla::Letra);
        sesion.pulsar(ClaseTecla::Separador);
    }

    #[test]
    fn sin_sesion_activa_no_se_cuenta_nada() {
        let mut sesion = Sesion::nueva(&["Obsidian.exe"]);
        sesion.cambiar_foco(true);
        escribir_palabra(&mut sesion);
        assert!(!sesion.contando());
        assert_eq!(sesion.escritas(), 0);
    }

    #[test]
    fn solo_cuenta_en_el_programa_elegido() {
        let mut sesion = Sesion::nueva(&["Obsidian.exe"]);
        sesion.iniciar();
        sesion.cambiar_foco(true);
        escribir_palabra(&mut sesion);
        sesion.cambiar_foco(false);
        escribir_palabra(&mut sesion);
        assert_eq!(sesion.escritas(), 1);
        sesion.cambiar_foco(true);
        escribir_palabra(&mut sesion);
        assert_eq!(sesion.escritas(), 2);
    }

    #[test]
    fn reconoce_el_programa_sin_mirar_mayusculas() {
        let sesion = Sesion::nueva(&["Obsidian.exe"]);
        assert!(sesion.es_elegido("obsidian.EXE"));
        assert!(!sesion.es_elegido("WhatsApp.exe"));
    }

    #[test]
    fn sin_programas_elegidos_cuenta_en_cualquiera() {
        assert!(Sesion::nueva(&[]).es_elegido("WhatsApp.exe"));
    }

    #[test]
    fn salir_o_finalizar_cuenta_la_palabra_a_medias() {
        let mut sesion = Sesion::nueva(&["Obsidian.exe"]);
        sesion.iniciar();
        sesion.cambiar_foco(true);
        sesion.pulsar(ClaseTecla::Letra);
        sesion.cambiar_foco(false);
        assert_eq!(sesion.escritas(), 1);
        sesion.cambiar_foco(true);
        sesion.pulsar(ClaseTecla::Letra);
        sesion.finalizar();
        assert_eq!(sesion.escritas(), 2);
        assert!(!sesion.activa());
    }

    #[test]
    fn iniciar_otra_sesion_empieza_de_cero() {
        let mut sesion = Sesion::nueva(&["Obsidian.exe"]);
        sesion.iniciar();
        sesion.cambiar_foco(true);
        escribir_palabra(&mut sesion);
        sesion.finalizar();
        assert_eq!(sesion.escritas(), 1);
        sesion.iniciar();
        assert_eq!(sesion.escritas(), 0);
    }
}
