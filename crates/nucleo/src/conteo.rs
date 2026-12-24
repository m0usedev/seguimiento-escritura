//! Cuenta palabras a partir de clases de teclas.
//!
//! Recuerda la forma de las últimas palabras (cuántos caracteres y si eran letras o
//! signos) para saber, al retroceder, cuándo desaparece una entera. Nunca qué decían.

use std::collections::VecDeque;

use crate::{Cifras, ClaseTecla, TextoPegado};

/// Cuántas palabras recientes se recuerdan. Más atrás, el borrado se estima.
pub(crate) const RECIENTES_MAXIMAS: usize = 2_000;

/// Letras borradas a ciegas que equivalen a una palabra.
const LETRAS_POR_PALABRA: u32 = 6;

/// La forma de una palabra.
#[derive(Debug, Default)]
pub(crate) struct Palabra {
    /// Un elemento por carácter: `true` si era letra o número, `false` si era un signo.
    pub caracteres: Vec<bool>,
    /// Espacios, Intros o tabuladores que tiene detrás.
    pub separadores: u32,
    /// Si ya se ha sumado como escrita o pegada.
    pub contada: bool,
    /// Si se ha vuelto a ella borrando el espacio que tenía detrás.
    reabierta: bool,
    /// Si se le han cambiado letras después de volver a ella.
    cambiada: bool,
}

impl Palabra {
    /// Un tramo es una palabra si tiene al menos una letra o un número.
    pub fn tiene_letras(&self) -> bool {
        self.caracteres.contains(&true)
    }

    /// Anota que ha cambiado, si es una letra y ya se había terminado antes.
    ///
    /// Añadir o quitar una coma no modifica la palabra.
    fn anotar_cambio(&mut self, es_letra: bool) {
        if es_letra && self.reabierta {
            self.cambiada = true;
        }
    }
}

/// Lleva la cuenta de las palabras de una aplicación.
#[derive(Debug, Default)]
pub struct Contador {
    cifras: Cifras,
    /// Palabras anteriores al cursor, de la más antigua a la más nueva.
    recientes: VecDeque<Palabra>,
    /// La palabra en la que está el cursor. Vacía si se acaba de escribir un espacio.
    actual: Palabra,
    /// Si el cursor se ha movido y desde entonces no se ha escrito ningún espacio.
    tras_movimiento: bool,
    /// Letras borradas sin saber de qué palabra eran.
    letras_a_ciegas: u32,
}

impl Contador {
    /// Las cifras hasta ahora, sin contar la palabra que está a medias.
    pub fn cifras(&self) -> Cifras {
        self.cifras
    }

    /// Aplica una tecla a la cuenta.
    pub fn pulsar(&mut self, tecla: ClaseTecla) {
        match tecla {
            ClaseTecla::Letra => self.escribir(true),
            ClaseTecla::Signo => self.escribir(false),
            ClaseTecla::Separador => self.separar(),
            ClaseTecla::Retroceso => self.retroceder(),
            ClaseTecla::BorrarPalabra => self.borrar_palabra(),
            ClaseTecla::Suprimir => self.borrar_a_ciegas(),
            ClaseTecla::SuprimirPalabra => self.cifras.borradas += 1,
            ClaseTecla::Movimiento => self.mover(),
        }
    }

    /// Suma un texto pegado. Sus palabras se recuerdan por si después se borran.
    pub fn pegar(&mut self, texto: TextoPegado) {
        self.cerrar_palabra();
        self.cifras.pegadas += texto.palabras;
        for palabra in texto.recientes {
            self.recordar(palabra);
        }
        self.tras_movimiento = false;
    }

    /// Da por terminada la palabra actual, aunque no lleve espacio detrás.
    ///
    /// Se usa al pausar o finalizar. Si después se sigue escribiendo sin espacio,
    /// continúa siendo la misma palabra y no se cuenta otra vez.
    pub fn cerrar_palabra(&mut self) {
        if self.actual.caracteres.is_empty() {
            return;
        }
        // `take` saca la palabra y deja una vacía en su lugar.
        let mut palabra = std::mem::take(&mut self.actual);
        self.contar(&mut palabra);
        self.recordar(palabra);
    }

    /// Olvida lo que hay antes del cursor, porque ya no se sabe dónde está.
    pub fn perder_referencia(&mut self) {
        self.cerrar_palabra();
        self.recientes.clear();
        self.tras_movimiento = true;
    }

    /// Letra o signo: lo añade a la palabra actual.
    fn escribir(&mut self, es_letra: bool) {
        self.continuar_la_anterior();
        self.actual.caracteres.push(es_letra);
        self.actual.anotar_cambio(es_letra);
    }

    /// Espacio, Intro o tabulador: termina la palabra actual.
    fn separar(&mut self) {
        self.cerrar_palabra();
        self.tras_movimiento = false;
        match self.recientes.back_mut() {
            Some(anterior) => anterior.separadores += 1,
            // Espacios sin nada conocido delante: se recuerdan para poder borrarlos.
            None => self.recordar(Palabra {
                separadores: 1,
                ..Palabra::default()
            }),
        }
    }

    /// Retroceso: borra un carácter, un espacio o, si no se sabe qué hay, a ciegas.
    fn retroceder(&mut self) {
        self.continuar_la_anterior();
        if !self.actual.caracteres.is_empty() {
            self.borrar_caracter();
            return;
        }
        let Some(mut anterior) = self.recientes.pop_back() else {
            self.borrar_a_ciegas();
            return;
        };
        // Se borra un espacio. Si era el último, el cursor vuelve a tocar la palabra.
        anterior.separadores -= 1;
        if anterior.separadores > 0 {
            self.recientes.push_back(anterior);
        } else if !anterior.caracteres.is_empty() {
            anterior.reabierta = true;
            self.actual = anterior;
        }
    }

    /// Quita el último carácter de la palabra actual. Si no queda nada, la da por borrada.
    fn borrar_caracter(&mut self) {
        if let Some(era_letra) = self.actual.caracteres.pop() {
            self.actual.anotar_cambio(era_letra);
        }
        if self.actual.caracteres.is_empty() {
            self.quitar_actual();
        }
    }

    /// Ctrl + Retroceso: quita entera la palabra actual o, si no hay, la anterior.
    fn borrar_palabra(&mut self) {
        if self.actual.caracteres.is_empty() {
            match self.recientes.pop_back() {
                Some(anterior) => self.actual = anterior,
                None => {
                    self.cifras.borradas += 1;
                    return;
                }
            }
        }
        self.quitar_actual();
    }

    /// Descarta la palabra actual. Solo suma como borrada si ya se había contado.
    fn quitar_actual(&mut self) {
        if self.actual.contada {
            self.cifras.borradas += 1;
        }
        self.actual = Palabra::default();
    }

    /// Se ha borrado algo sin saber qué: se estima una palabra cada seis letras.
    fn borrar_a_ciegas(&mut self) {
        self.letras_a_ciegas += 1;
        if self.letras_a_ciegas == LETRAS_POR_PALABRA {
            self.cifras.borradas += 1;
            self.letras_a_ciegas = 0;
        }
    }

    /// El cursor cambia de sitio.
    fn mover(&mut self) {
        // Letras escritas entre dos movimientos, sin espacio: una corrección en mitad
        // del texto, como añadir la letra que faltaba.
        let es_correccion = self.tras_movimiento && self.actual.tiene_letras();
        if es_correccion && !self.actual.contada {
            self.cifras.modificadas += 1;
            self.actual = Palabra::default();
        }
        self.perder_referencia();
    }

    /// Si la palabra anterior no lleva espacio detrás, el cursor sigue en ella.
    fn continuar_la_anterior(&mut self) {
        let pegada_al_cursor = self
            .recientes
            .back()
            .is_some_and(|anterior| anterior.separadores == 0);
        if self.actual.caracteres.is_empty() && pegada_al_cursor {
            self.actual = self.recientes.pop_back().unwrap_or_default();
        }
    }

    /// Suma una palabra que se acaba de terminar en la cifra que le toca.
    fn contar(&mut self, palabra: &mut Palabra) {
        match (palabra.contada, palabra.tiene_letras()) {
            (false, true) => self.cifras.escritas += 1,
            (true, false) => self.cifras.borradas += 1,
            (true, true) if palabra.cambiada => self.cifras.modificadas += 1,
            _ => {}
        }
        palabra.contada = palabra.tiene_letras();
        palabra.reabierta = false;
        palabra.cambiada = false;
    }

    /// Guarda la forma de una palabra y olvida la más antigua si ya hay demasiadas.
    fn recordar(&mut self, palabra: Palabra) {
        if self.recientes.len() == RECIENTES_MAXIMAS {
            self.recientes.pop_front();
        }
        self.recientes.push_back(palabra);
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    /// Simula un texto tecleado. `<` es Retroceso, `«` Ctrl + Retroceso, `>` Supr,
    /// `»` Ctrl + Supr y `^` una flecha.
    fn teclear(contador: &mut Contador, texto: &str) {
        for caracter in texto.chars() {
            contador.pulsar(match caracter {
                '<' => ClaseTecla::Retroceso,
                '«' => ClaseTecla::BorrarPalabra,
                '>' => ClaseTecla::Suprimir,
                '»' => ClaseTecla::SuprimirPalabra,
                '^' => ClaseTecla::Movimiento,
                ' ' | '\n' | '\t' => ClaseTecla::Separador,
                otro if otro.is_alphanumeric() => ClaseTecla::Letra,
                _ => ClaseTecla::Signo,
            });
        }
    }

    /// Teclea un texto y devuelve (escritas, borradas, modificadas, pegadas).
    fn contar(texto: &str) -> (u32, u32, u32, u32) {
        let mut contador = Contador::default();
        teclear(&mut contador, texto);
        en_orden(&contador)
    }

    fn en_orden(contador: &Contador) -> (u32, u32, u32, u32) {
        let cifras = contador.cifras();
        (
            cifras.escritas,
            cifras.borradas,
            cifras.modificadas,
            cifras.pegadas,
        )
    }

    // --- Qué es una palabra ---

    #[test]
    fn una_palabra_cuenta_con_espacio_intro_o_tabulador() {
        assert_eq!(contar("uno dos\ntres\t"), (3, 0, 0, 0));
    }

    #[test]
    fn una_palabra_sin_terminar_aun_no_cuenta() {
        assert_eq!(contar("uno dos"), (1, 0, 0, 0));
    }

    #[test]
    fn varios_espacios_seguidos_no_suman() {
        assert_eq!(contar("  uno   dos \n\n"), (2, 0, 0, 0));
    }

    #[test]
    fn un_guion_o_un_signo_suelto_no_es_palabra() {
        assert_eq!(contar("uno - dos ... "), (2, 0, 0, 0));
    }

    #[test]
    fn un_numero_es_palabra_y_los_signos_no_parten_palabras() {
        assert_eq!(contar("1984 bien-hecho, "), (2, 0, 0, 0));
    }

    // --- Pausar o finalizar ---

    #[test]
    fn la_ultima_palabra_cuenta_al_cerrar() {
        let mut contador = Contador::default();
        teclear(&mut contador, "uno dos");
        contador.cerrar_palabra();
        assert_eq!(contador.cifras().escritas, 2);
    }

    #[test]
    fn seguir_una_palabra_tras_una_pausa_no_la_cuenta_dos_veces() {
        let mut contador = Contador::default();
        teclear(&mut contador, "escri");
        contador.cerrar_palabra();
        teclear(&mut contador, "bir ");
        assert_eq!(en_orden(&contador), (1, 0, 0, 0));
    }

    // --- Borrar ---

    #[test]
    fn una_palabra_borrada_a_medias_no_cuenta() {
        assert_eq!(contar("casa<<<< "), (0, 0, 0, 0));
        assert_eq!(contar("casa« "), (0, 0, 0, 0));
        assert_eq!(contar("-a< "), (0, 0, 0, 0));
    }

    #[test]
    fn borrar_entera_una_palabra_terminada_suma_como_borrada() {
        assert_eq!(contar("uno casa <<<<<"), (2, 1, 0, 0));
        assert_eq!(contar("uno casa «"), (2, 1, 0, 0));
        assert_eq!(contar("uno casa ««"), (2, 2, 0, 0));
    }

    #[test]
    fn ctrl_retroceso_a_mitad_de_una_palabra_reabierta_la_borra() {
        assert_eq!(contar("casa <<«"), (1, 1, 0, 0));
    }

    #[test]
    fn si_solo_queda_un_signo_la_palabra_esta_borrada() {
        assert_eq!(contar("-a << "), (1, 1, 0, 0));
    }

    // --- Modificar ---

    #[test]
    fn corregir_una_palabra_terminada_es_modificarla() {
        // «cassa» por «casa», el ejemplo del documento
        assert_eq!(contar("cassa <<<a "), (1, 0, 1, 0));
    }

    #[test]
    fn corregir_antes_de_terminar_no_es_modificar() {
        assert_eq!(contar("cassa<<a "), (1, 0, 0, 0));
    }

    #[test]
    fn quitar_y_poner_el_espacio_o_una_coma_no_modifica() {
        assert_eq!(contar("casa < "), (1, 0, 0, 0));
        assert_eq!(contar("casa <, "), (1, 0, 0, 0));
    }

    #[test]
    fn modificar_a_medias_cuenta_al_terminar() {
        assert_eq!(contar("casa <<"), (1, 0, 0, 0));
        assert_eq!(contar("casa << "), (1, 0, 1, 0));
    }

    // --- Pegar ---

    #[test]
    fn lo_pegado_cuenta_aparte_y_se_puede_borrar() {
        let mut contador = Contador::default();
        teclear(&mut contador, "hola ");
        contador.pegar(TextoPegado::medir("uno dos tres"));
        assert_eq!(en_orden(&contador), (1, 0, 0, 3));
        assert_eq!(contador.cifras().avance(), 4);
        teclear(&mut contador, "<<<<");
        assert_eq!(en_orden(&contador), (1, 1, 0, 3));
        assert_eq!(contador.cifras().avance(), 3);
    }

    #[test]
    fn el_espacio_despues_de_pegar_no_cuenta_otra_palabra() {
        let mut contador = Contador::default();
        contador.pegar(TextoPegado::medir("uno"));
        teclear(&mut contador, " dos ");
        assert_eq!(en_orden(&contador), (1, 0, 0, 1));
    }

    // --- Sin saber qué hay antes del cursor ---

    #[test]
    fn borrar_a_ciegas_estima_una_palabra_cada_seis_letras() {
        assert_eq!(contar("uno ^<<<<<"), (1, 0, 0, 0));
        assert_eq!(contar("uno ^<<<<<<"), (1, 1, 0, 0));
        assert_eq!(contar(">>>>>>>>>>>>"), (0, 2, 0, 0));
        assert_eq!(contar("^»"), (0, 1, 0, 0));
        assert_eq!(contar("^«"), (0, 1, 0, 0));
    }

    #[test]
    fn mover_el_cursor_termina_la_palabra() {
        assert_eq!(contar("uno dos^"), (2, 0, 0, 0));
    }

    #[test]
    fn unas_letras_entre_dos_movimientos_son_una_correccion() {
        assert_eq!(contar("caa ^^^s^^^"), (1, 0, 1, 0));
    }

    #[test]
    fn escribir_despues_de_mover_el_cursor_cuenta_normal() {
        assert_eq!(contar("uno ^dos tres^"), (3, 0, 0, 0));
    }

    // --- Ejemplos del documento ---

    #[test]
    fn la_tabla_de_ejemplo_del_documento() {
        let mut contador = Contador::default();
        let comprobar = |contador: &Contador, escritas, borradas, avance| {
            let cifras = contador.cifras();
            assert_eq!((cifras.escritas, cifras.borradas), (escritas, borradas));
            assert_eq!(cifras.avance(), avance);
        };

        teclear(&mut contador, &"palabra ".repeat(1_000));
        comprobar(&contador, 1_000, 0, 1_000);

        // Dos veces ocho retrocesos: siete letras y un espacio
        teclear(&mut contador, &"<".repeat(16));
        comprobar(&contador, 1_000, 2, 998);

        teclear(&mut contador, "otras dos ");
        comprobar(&contador, 1_002, 2, 1_000);
    }

    #[test]
    fn solo_se_recuerdan_las_ultimas_palabras() {
        let mut contador = Contador::default();
        teclear(&mut contador, &"a ".repeat(RECIENTES_MAXIMAS + 500));
        assert_eq!(contador.recientes.len(), RECIENTES_MAXIMAS);
        assert_eq!(contador.cifras().escritas as usize, RECIENTES_MAXIMAS + 500);
    }
}
