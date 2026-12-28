//! Dónde está el usuario y qué papel tiene ese programa en la sesión.

/// Qué papel tiene un programa durante una sesión.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Papel {
    /// Se cuentan sus palabras.
    Escritura,
    /// No se cuentan, pero usarlo no es una salida.
    Apoyo,
    /// Usarlo es una salida.
    Fuera,
}

/// Qué tiene delante el usuario.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Foco {
    /// Una aplicación de escritura. Lleva su número, o nada si no se ha elegido ninguna y
    /// cuentan todos los programas.
    Escritura(Option<i64>),
    /// Una aplicación de apoyo.
    Apoyo(i64),
    /// Esta misma aplicación: la ventana principal o un widget. Usarla es una salida.
    Propio,
    /// Cualquier otro programa.
    Fuera,
    /// La pantalla de bloqueo de Windows.
    Bloqueo,
    /// Aún no se sabe, o no se ha podido conectar el teclado. No pausa ni reanuda.
    Desconocido,
}

impl Foco {
    /// El papel que se anota. `None` si no se sabe qué hay delante.
    pub fn papel(self) -> Option<Papel> {
        match self {
            Self::Escritura(_) => Some(Papel::Escritura),
            Self::Apoyo(_) => Some(Papel::Apoyo),
            Self::Propio | Self::Fuera | Self::Bloqueo => Some(Papel::Fuera),
            Self::Desconocido => None,
        }
    }

    /// El número de la aplicación, si es una de la lista.
    pub fn aplicacion(self) -> Option<i64> {
        match self {
            Self::Escritura(numero) => numero,
            Self::Apoyo(numero) => Some(numero),
            _ => None,
        }
    }
}

/// El programa que está delante, con su nombre para enseñarlo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Lugar {
    pub foco: Foco,
    /// Nombre del programa, como «Google Chrome». Vacío si no se conoce o no se guarda.
    pub programa: Option<String>,
    /// Dominio de la web, como «youtube.com», si es un navegador y se ha pedido saberlo.
    pub web: Option<String>,
}

/// Las aplicaciones de una sesión.
#[derive(Debug, Clone, Default)]
pub struct Reglas {
    /// Número de cada aplicación y nombre de su ejecutable, en minúsculas.
    escritura: Vec<(i64, String)>,
    apoyo: Vec<(i64, String)>,
}

impl Reglas {
    /// Prepara las reglas con las aplicaciones de escritura y las de apoyo.
    pub fn nuevas(escritura: Vec<(i64, String)>, apoyo: Vec<(i64, String)>) -> Self {
        let en_minusculas = |lista: Vec<(i64, String)>| {
            lista
                .into_iter()
                .map(|(numero, ejecutable)| (numero, ejecutable.to_lowercase()))
                .collect()
        };
        Self {
            escritura: en_minusculas(escritura),
            apoyo: en_minusculas(apoyo),
        }
    }

    /// Dice qué es un programa para la sesión, sin distinguir mayúsculas.
    ///
    /// Sin ninguna aplicación de escritura cuentan todos y no hay salidas.
    pub fn foco(&self, ejecutable: &str) -> Foco {
        if self.escritura.is_empty() {
            return Foco::Escritura(None);
        }
        let ejecutable = ejecutable.to_lowercase();
        let buscar = |lista: &[(i64, String)]| {
            lista
                .iter()
                .find(|(_, nombre)| *nombre == ejecutable)
                .map(|(numero, _)| *numero)
        };
        if let Some(numero) = buscar(&self.escritura) {
            Foco::Escritura(Some(numero))
        } else if let Some(numero) = buscar(&self.apoyo) {
            Foco::Apoyo(numero)
        } else {
            Foco::Fuera
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn reconoce_cada_papel_sin_mirar_mayusculas() {
        let reglas = Reglas::nuevas(
            vec![(1, "Obsidian.exe".into()), (2, "WINWORD.EXE".into())],
            vec![(3, "chrome.exe".into())],
        );
        assert_eq!(reglas.foco("obsidian.EXE"), Foco::Escritura(Some(1)));
        assert_eq!(reglas.foco("winword.exe"), Foco::Escritura(Some(2)));
        assert_eq!(reglas.foco("Chrome.exe"), Foco::Apoyo(3));
        assert_eq!(reglas.foco("WhatsApp.exe"), Foco::Fuera);
    }

    #[test]
    fn sin_aplicaciones_de_escritura_cuentan_todas() {
        let solo_apoyo = Reglas::nuevas(vec![], vec![(3, "chrome.exe".into())]);
        for reglas in [Reglas::default(), solo_apoyo] {
            assert_eq!(reglas.foco("WhatsApp.exe"), Foco::Escritura(None));
        }
    }
}
