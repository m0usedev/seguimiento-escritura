//! Lo que se cambia a mano en un día suelto de un objetivo, y cómo se lleva a otro día.

/// Un cambio puesto en un día. Sin ninguno, manda su día de la semana.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Marca {
    /// No tiene trabajo asignado.
    Libre,
    /// Se escribe, aunque por su día de la semana no toque.
    Escritura,
}

/// Un día de un objetivo: si le toca por la semana y lo que se ha cambiado en él.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DiaMarcado {
    pub de_la_semana: bool,
    pub marca: Option<Marca>,
}

impl DiaMarcado {
    fn toca(self) -> bool {
        match self.marca {
            Some(marca) => marca == Marca::Escritura,
            None => self.de_la_semana,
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
///   escritura, y el primero queda libre.
/// - Entre dos días iguales no hay nada que mover.
pub fn intercambiar(uno: DiaMarcado, otro: DiaMarcado) -> (Option<Marca>, Option<Marca>) {
    match (uno.es_libre(), otro.es_libre()) {
        (true, false) => (relevar(uno, otro), liberar(otro)),
        (false, true) => (liberar(uno), relevar(otro, uno)),
        (false, false) if uno.toca() != otro.toca() => (al_reves(uno), al_reves(otro)),
        _ => (uno.marca, otro.marca),
    }
}

/// La marca de un día que pasa a ser libre. Si solo se escribía en él por haberlo puesto a mano,
/// basta con quitárselo.
fn liberar(dia: DiaMarcado) -> Option<Marca> {
    if dia.marca == Some(Marca::Escritura) && !dia.de_la_semana {
        None
    } else {
        Some(Marca::Libre)
    }
}

/// La marca de un día que era libre y recibe lo que había en `otro`.
fn relevar(dia: DiaMarcado, otro: DiaMarcado) -> Option<Marca> {
    if otro.toca() && !dia.de_la_semana {
        Some(Marca::Escritura)
    } else {
        None
    }
}

/// La marca que hace que un día en el que se escribe deje de serlo, o al contrario.
fn al_reves(dia: DiaMarcado) -> Option<Marca> {
    match (dia.toca(), dia.de_la_semana) {
        (true, true) => Some(Marca::Libre),
        (false, false) => Some(Marca::Escritura),
        // Al quitarle lo que se le había puesto ya queda como tiene que quedar.
        _ => None,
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
            (Some(Marca::Libre), Some(Marca::Escritura))
        );
        // Al devolverlo, los dos quedan como estaban, se arrastre el que se arrastre.
        let martes = con(ENTRE_SEMANA, Marca::Libre);
        let sabado = con(SABADO, Marca::Escritura);
        assert_eq!(intercambiar(martes, sabado), (None, None));
        assert_eq!(intercambiar(sabado, martes), (None, None));
    }

    #[test]
    fn un_sabado_libre_recibe_el_trabajo_de_un_domingo() {
        let libre = con(SABADO, Marca::Libre);
        let extra = con(SABADO, Marca::Escritura);
        assert_eq!(intercambiar(libre, extra), (Some(Marca::Escritura), None));
    }

    #[test]
    fn un_sabado_de_escritura_pasa_al_domingo() {
        let sabado = con(SABADO, Marca::Escritura);
        assert_eq!(intercambiar(sabado, SABADO), (None, Some(Marca::Escritura)));
    }

    #[test]
    fn entre_dos_iguales_no_cambia_nada() {
        let extra = con(SABADO, Marca::Escritura);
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
}
