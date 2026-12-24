//! Mide un texto pegado sin quedarse con él.

use std::collections::VecDeque;

use crate::conteo::{Palabra, RECIENTES_MAXIMAS};

/// Lo que se conserva de un texto pegado: cuántas palabras tiene y la forma de las
/// últimas, por si después se borran.
#[derive(Debug, Default)]
pub struct TextoPegado {
    pub(crate) palabras: u32,
    pub(crate) recientes: VecDeque<Palabra>,
}

impl TextoPegado {
    /// Mide un texto. De cada carácter solo queda si era letra, signo o espacio.
    pub fn medir(texto: &str) -> Self {
        let mut medido = Self::default();
        let mut actual = Palabra::default();
        for caracter in texto.chars() {
            if caracter.is_whitespace() {
                actual.separadores += 1;
                continue;
            }
            // El primer carácter después de los espacios empieza otra palabra.
            if actual.separadores > 0 {
                medido.anotar(std::mem::take(&mut actual));
            }
            actual.caracteres.push(caracter.is_alphanumeric());
        }
        medido.anotar(actual);
        medido
    }

    /// Cuántas palabras tiene.
    pub fn palabras(&self) -> u32 {
        self.palabras
    }

    /// Añade una palabra ya completa.
    fn anotar(&mut self, mut palabra: Palabra) {
        if palabra.caracteres.is_empty() && palabra.separadores == 0 {
            return;
        }
        if palabra.tiene_letras() {
            palabra.contada = true;
            self.palabras += 1;
        }
        if self.recientes.len() == RECIENTES_MAXIMAS {
            self.recientes.pop_front();
        }
        self.recientes.push_back(palabra);
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn cuenta_con_las_mismas_reglas_que_el_teclado() {
        assert_eq!(TextoPegado::medir("uno dos tres").palabras(), 3);
        assert_eq!(TextoPegado::medir("  uno -  dos\r\n\t1984 ").palabras(), 3);
        assert_eq!(TextoPegado::medir("árbol niño").palabras(), 2);
        assert_eq!(TextoPegado::medir("").palabras(), 0);
        assert_eq!(TextoPegado::medir(" - ... ").palabras(), 0);
    }

    #[test]
    fn un_texto_enorme_no_ocupa_memoria_de_mas() {
        let medido = TextoPegado::medir(&"palabra ".repeat(50_000));
        assert_eq!(medido.palabras(), 50_000);
        assert_eq!(medido.recientes.len(), RECIENTES_MAXIMAS);
    }
}
