//! Lo que se cambia a mano en un día suelto de un objetivo, y cómo se lleva a otro día.

use serde::{Deserialize, Serialize};

/// Un cambio puesto en un día. Sin ninguno, manda su día de la semana.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Marca {
    /// No tiene trabajo asignado.
    Libre,
    /// Se hace el trabajo de tantos días, aunque por su día de la semana no toque.
    Escritura(i64),
}

/// Un día de un objetivo: si le toca por la semana y lo que se ha cambiado en él.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DiaMarcado {
    pub de_la_semana: bool,
    pub marca: Option<Marca>,
}

impl DiaMarcado {
    /// El trabajo de cuántos días se hace en este: ninguno, el suyo o el de varios juntos.
    pub fn jornadas(self) -> i64 {
        match self.marca {
            Some(Marca::Libre) => 0,
            Some(Marca::Escritura(jornadas)) => jornadas,
            None => i64::from(self.de_la_semana),
        }
    }

    /// La marca que le hace falta para tener el trabajo de tantos días. Ninguna, si ya es lo
    /// que le toca por la semana.
    pub fn con_jornadas(self, jornadas: i64) -> Option<Marca> {
        if jornadas == i64::from(self.de_la_semana) {
            None
        } else if jornadas == 0 {
            Some(Marca::Libre)
        } else {
            Some(Marca::Escritura(jornadas))
        }
    }

    fn es_libre(self) -> bool {
        self.marca == Some(Marca::Libre)
    }
}

/// Lleva a un día lo que hay en otro, y al revés. Devuelve las marcas de los dos.
///
/// - Un día libre cambia de sitio, y el que lo era vuelve a la normalidad.
/// - Un día de escritura llevado a uno en el que no toca escribir lo convierte en día de
///   escritura, y el primero queda libre. Si tenía el trabajo de varios días, van juntos.
/// - Entre dos días iguales no hay nada que mover.
pub fn intercambiar(uno: DiaMarcado, otro: DiaMarcado) -> (Option<Marca>, Option<Marca>) {
    match (uno.es_libre(), otro.es_libre()) {
        (true, false) => (relevar(uno, otro), liberar(otro)),
        (false, true) => (liberar(uno), relevar(otro, uno)),
        (false, false) if uno.jornadas() != otro.jornadas() => (
            uno.con_jornadas(otro.jornadas()),
            otro.con_jornadas(uno.jornadas()),
        ),
        _ => (uno.marca, otro.marca),
    }
}

/// Lleva el trabajo de un día a otro, que se queda con el de los dos. Devuelve sus marcas.
pub fn juntar(uno: DiaMarcado, otro: DiaMarcado) -> (Option<Marca>, Option<Marca>) {
    let juntas = uno.jornadas() + otro.jornadas();
    (uno.con_jornadas(0), otro.con_jornadas(juntas))
}

/// La marca de un día que pasa a ser libre. Si solo se escribía en él por haberlo puesto a mano,
/// basta con quitárselo.
fn liberar(dia: DiaMarcado) -> Option<Marca> {
    match dia.marca {
        Some(Marca::Escritura(_)) if !dia.de_la_semana => None,
        _ => Some(Marca::Libre),
    }
}

/// La marca de un día que era libre y recibe lo que había en `otro`.
fn relevar(dia: DiaMarcado, otro: DiaMarcado) -> Option<Marca> {
    match otro.jornadas() {
        0 => None,
        jornadas => dia.con_jornadas(jornadas),
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const ENTRE_SEMANA: DiaMarcado = DiaMarcado {
        de_la_semana: true,
        marca: None,
    };
    const SABADO: DiaMarcado = DiaMarcado {
        de_la_semana: false,
        marca: None,
    };

    fn con(dia: DiaMarcado, marca: Marca) -> DiaMarcado {
        DiaMarcado {
            marca: Some(marca),
            ..dia
        }
    }

    #[test]
    fn un_dia_libre_cambia_de_sitio() {
        let libre = con(ENTRE_SEMANA, Marca::Libre);
        let esperado = (None, Some(Marca::Libre));
        assert_eq!(intercambiar(libre, ENTRE_SEMANA), esperado);
        assert_eq!(intercambiar(libre, SABADO), esperado);
        // Da igual cuál de los dos se arrastre.
        assert_eq!(
            intercambiar(ENTRE_SEMANA, libre),
            (Some(Marca::Libre), None)
        );
    }

    #[test]
    fn el_trabajo_de_un_martes_se_hace_el_sabado_y_vuelve() {
        let (martes, sabado) = intercambiar(ENTRE_SEMANA, SABADO);
        assert_eq!(
            (martes, sabado),
            (Some(Marca::Libre), Some(Marca::Escritura(1)))
        );
        // Al devolverlo, los dos quedan como estaban, se arrastre el que se arrastre.
        let martes = con(ENTRE_SEMANA, Marca::Libre);
        let sabado = con(SABADO, Marca::Escritura(1));
        assert_eq!(intercambiar(martes, sabado), (None, None));
        assert_eq!(intercambiar(sabado, martes), (None, None));
    }

    #[test]
    fn un_sabado_libre_recibe_el_trabajo_de_un_domingo() {
        let libre = con(SABADO, Marca::Libre);
        let extra = con(SABADO, Marca::Escritura(1));
        assert_eq!(
            intercambiar(libre, extra),
            (Some(Marca::Escritura(1)), None)
        );
    }

    #[test]
    fn un_sabado_de_escritura_pasa_al_domingo() {
        let sabado = con(SABADO, Marca::Escritura(1));
        assert_eq!(
            intercambiar(sabado, SABADO),
            (None, Some(Marca::Escritura(1)))
        );
    }

    #[test]
    fn entre_dos_iguales_no_cambia_nada() {
        let extra = con(SABADO, Marca::Escritura(1));
        let libre = con(ENTRE_SEMANA, Marca::Libre);
        for (uno, otro) in [
            (ENTRE_SEMANA, ENTRE_SEMANA),
            (SABADO, SABADO),
            (extra, ENTRE_SEMANA),
            (libre, libre),
        ] {
            assert_eq!(intercambiar(uno, otro), (uno.marca, otro.marca));
        }
    }

    #[test]
    fn el_trabajo_de_varios_dias_se_mueve_junto() {
        let doble = con(ENTRE_SEMANA, Marca::Escritura(2));
        assert_eq!(
            intercambiar(doble, ENTRE_SEMANA),
            (None, Some(Marca::Escritura(2)))
        );
        assert_eq!(
            intercambiar(doble, SABADO),
            (Some(Marca::Libre), Some(Marca::Escritura(2)))
        );
    }

    #[test]
    fn el_trabajo_de_un_dia_se_suma_al_de_otro() {
        let doble = Some(Marca::Escritura(2));
        assert_eq!(
            juntar(ENTRE_SEMANA, ENTRE_SEMANA),
            (Some(Marca::Libre), doble)
        );
        let extra = con(SABADO, Marca::Escritura(1));
        assert_eq!(juntar(extra, ENTRE_SEMANA), (None, doble));
        // Un martes libre que recibe el trabajo de un miércoles vuelve a ser un martes normal.
        let libre = con(ENTRE_SEMANA, Marca::Libre);
        assert_eq!(juntar(ENTRE_SEMANA, libre), (Some(Marca::Libre), None));
        let triple = con(ENTRE_SEMANA, Marca::Escritura(3));
        assert_eq!(juntar(triple, SABADO).1, Some(Marca::Escritura(3)));
    }
}
