//! Cuenta palabras a partir de clases de teclas.
//!
//! En la fase 0 solo se cuentan las escritas. Borradas, modificadas y pegadas llegan
//! en la fase 1.

use crate::ClaseTecla;

/// Lleva la cuenta de las palabras escritas.
#[derive(Debug, Default)]
pub struct Contador {
    escritas: u32,
    /// La palabra que se está tecleando: un elemento por carácter, que vale `true` si
    /// era letra o número y `false` si era un signo. No dice qué carácter era.
    palabra_actual: Vec<bool>,
}

impl Contador {
    /// Palabras escritas hasta ahora, sin la que está a medias.
    pub fn escritas(&self) -> u32 {
        self.escritas
    }

    /// Aplica una tecla a la cuenta.
    pub fn pulsar(&mut self, tecla: ClaseTecla) {
        match tecla {
            ClaseTecla::Letra => self.palabra_actual.push(true),
            ClaseTecla::Signo => self.palabra_actual.push(false),
            ClaseTecla::Separador => self.cerrar_palabra(),
            // `pop` quita el último carácter. Si no hay ninguno, no hace nada.
            ClaseTecla::Retroceso => {
                self.palabra_actual.pop();
            }
            ClaseTecla::BorrarPalabra => self.palabra_actual.clear(),
        }
    }

    /// Da por terminada la palabra actual y la cuenta si tiene alguna letra o número.
    ///
    /// Se llama también al pausar o finalizar, porque la última puede no llevar espacio.
    pub fn cerrar_palabra(&mut self) {
        if self.palabra_actual.contains(&true) {
            self.escritas += 1;
        }
        self.palabra_actual.clear();
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    /// Simula un texto tecleado. `<` es Retroceso y `«` es Ctrl + Retroceso.
    fn escribir(texto: &str) -> Contador {
        let mut contador = Contador::default();
        for caracter in texto.chars() {
            contador.pulsar(match caracter {
                '<' => ClaseTecla::Retroceso,
                '«' => ClaseTecla::BorrarPalabra,
                ' ' | '\n' | '\t' => ClaseTecla::Separador,
                otro if otro.is_alphanumeric() => ClaseTecla::Letra,
                _ => ClaseTecla::Signo,
            });
        }
        contador
    }

    #[test]
    fn una_palabra_cuenta_con_espacio_intro_o_tabulador() {
        assert_eq!(escribir("uno dos\ntres\t").escritas(), 3);
    }

    #[test]
    fn una_palabra_sin_terminar_aun_no_cuenta() {
        assert_eq!(escribir("uno dos").escritas(), 1);
    }

    #[test]
    fn la_ultima_palabra_cuenta_al_cerrar() {
        let mut contador = escribir("uno dos");
        contador.cerrar_palabra();
        assert_eq!(contador.escritas(), 2);
    }

    #[test]
    fn varios_espacios_seguidos_no_suman() {
        assert_eq!(escribir("uno   dos \n\n").escritas(), 2);
    }

    #[test]
    fn un_guion_o_un_signo_suelto_no_es_palabra() {
        assert_eq!(escribir("uno - dos ... ").escritas(), 2);
    }

    #[test]
    fn un_numero_es_palabra_y_los_signos_no_parten_palabras() {
        assert_eq!(escribir("1984 bien-hecho, ").escritas(), 2);
    }

    #[test]
    fn una_palabra_borrada_a_medias_no_cuenta() {
        assert_eq!(escribir("casa<<<< ").escritas(), 0);
        assert_eq!(escribir("casa« ").escritas(), 0);
    }

    #[test]
    fn corregir_antes_de_terminar_cuenta_una_sola_vez() {
        assert_eq!(escribir("cassa<<a ").escritas(), 1);
    }

    #[test]
    fn si_solo_queda_un_signo_tras_borrar_no_cuenta() {
        assert_eq!(escribir("-a< ").escritas(), 0);
    }
}
