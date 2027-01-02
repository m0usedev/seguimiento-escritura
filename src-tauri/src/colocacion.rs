//! En qué parte de la pantalla está el widget.
//!
//! Aparece en el cuadro elegido en los ajustes. Si se arrastra, se queda donde se suelte
//! hasta que se vuelva a abrir la aplicación o se elija otro cuadro. Con «Donde lo dejé»
//! vuelve siempre al último sitio.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, PoisonError};

use datos::widgets::{Cuadro, LugarWidget, UltimoSitio};
use nucleo::Lado;
use sistema::Monitor;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

use crate::estado::Estado;

/// Lo que se separa del borde de la pantalla, al 100 %.
pub const MARGEN: f64 = 40.0;

/// Cómo está colocado desde que se abrió la aplicación.
struct Colocado {
    /// Dónde lo ha puesto la aplicación. Si está en otro sitio, es que se ha arrastrado.
    en: Option<(i32, i32)>,
    /// Si se ha arrastrado: entonces manda su último sitio, y no el cuadro.
    arrastrado: bool,
}

static COLOCADO: Mutex<Colocado> = Mutex::new(Colocado {
    en: None,
    arrastrado: false,
});

/// Cuántas veces se ha pedido colocarlo.
static PEDIDAS: AtomicU32 = AtomicU32::new(0);

/// Pone el widget en el sitio que le toca. `medidas` dice lo que ocupa al 100 % en este momento.
///
/// Se puede pedir desde varios hilos a la vez, por ejemplo al cambiar de vista mientras se
/// conecta un monitor. Si mientras se coloca se vuelve a pedir, se empieza otra vez con las
/// medidas de entonces: así, acabe quien acabe el último, lo hace con las buenas.
pub fn colocar(
    aplicacion: &AppHandle,
    ventana: &WebviewWindow,
    medidas: impl Fn() -> (f64, f64),
) -> Result<(), String> {
    PEDIDAS.fetch_add(1, Ordering::SeqCst);
    loop {
        let pedidas = PEDIDAS.load(Ordering::SeqCst);
        colocar_una_vez(aplicacion, ventana, medidas())?;
        if PEDIDAS.load(Ordering::SeqCst) == pedidas {
            return Ok(());
        }
    }
}

fn colocar_una_vez(
    aplicacion: &AppHandle,
    ventana: &WebviewWindow,
    medidas: (f64, f64),
) -> Result<(), String> {
    let lugar = aplicacion
        .state::<Estado>()
        .con_base(|base| base.lugar_widget())?;
    let monitores = sistema::monitores();
    let arrastrado = con_colocado(|colocado| colocado.arrastrado);
    let Some((esquina, tamano)) = sitio(&lugar, arrastrado, &monitores, medidas) else {
        // Sin ningún monitor no hay nada que colocar. Al conectar uno se volverá a llamar.
        return Ok(());
    };

    con_colocado(|colocado| colocado.en = Some(esquina));
    let posicion = PhysicalPosition::new(esquina.0, esquina.1);
    // Al pasar a un monitor con otra escala, Windows le cambia el tamaño y puede moverlo un
    // poco. Por eso se mueve dos veces: la segunda, ya con su tamaño.
    ventana
        .set_position(posicion)
        .and_then(|()| ventana.set_size(PhysicalSize::new(tamano.0, tamano.1)))
        .and_then(|()| ventana.set_position(posicion))
        .map_err(|error| error.to_string())
}

/// Dónde va la esquina del widget y cuánto mide, en píxeles.
fn sitio(
    lugar: &LugarWidget,
    arrastrado: bool,
    monitores: &[Monitor],
    medidas: (f64, f64),
) -> Option<((i32, i32), (i32, i32))> {
    // No puede ser más grande que la pantalla: lo que no cabe a lo ancho baja, y a lo alto se
    // desplaza.
    let tamano_en = |monitor: &Monitor| {
        let en_pixeles = |medida: f64| (medida * monitor.escala).round() as i32;
        let margenes = 2 * en_pixeles(MARGEN);
        (
            en_pixeles(medidas.0).min(monitor.libre.ancho - margenes),
            en_pixeles(medidas.1).min(monitor.libre.alto - margenes),
        )
    };
    let conectado = |id: &str| monitores.iter().find(|monitor| monitor.id == id);
    let principal = monitores
        .iter()
        .find(|monitor| monitor.principal)
        .or(monitores.first())?;

    let suelto = arrastrado || lugar.cuadro == Cuadro::DondeLoDeje;
    if let Some(ultimo) = lugar.ultimo.as_ref().filter(|_| suelto) {
        let su_monitor = conectado(&ultimo.monitor);
        // Si se arrastró a un monitor que ya no está, vuelve a su cuadro. Con «Donde lo
        // dejé» no hay cuadro: pasa al principal, a la misma distancia de la esquina.
        if su_monitor.is_some() || lugar.cuadro == Cuadro::DondeLoDeje {
            let monitor = su_monitor.unwrap_or(principal);
            let esquina = (monitor.area.x + ultimo.x, monitor.area.y + ultimo.y);
            let tamano = tamano_en(monitor);
            return Some((monitor.area.meter(tamano, esquina), tamano));
        }
    }

    let monitor = lugar
        .monitor
        .as_deref()
        .and_then(conectado)
        .unwrap_or(principal);
    let tamano = tamano_en(monitor);
    let margen = (MARGEN * monitor.escala).round() as i32;
    // «Donde lo dejé» sin haberlo dejado aún en ningún sitio.
    let lados = lugar
        .cuadro
        .lados()
        .unwrap_or((Lado::Principio, Lado::Principio));
    Some((monitor.libre.arrimar(tamano, margen, lados), tamano))
}

/// El usuario ha soltado el widget después de arrastrarlo: se apunta dónde.
pub fn recordar(aplicacion: &AppHandle, ventana: &WebviewWindow) -> Result<(), String> {
    let esquina = esquina_de(ventana)?;
    // Se ha pulsado sin llegar a moverlo.
    if con_colocado(|colocado| colocado.en == Some(esquina)) {
        return Ok(());
    }
    guardar_sitio(aplicacion, ventana, esquina)?;
    con_colocado(|colocado| {
        colocado.arrastrado = true;
        colocado.en = Some(esquina);
    });
    Ok(())
}

/// Elige en los ajustes dónde aparece. Desde ese momento manda el cuadro, aunque se hubiera
/// arrastrado. Al elegir «Donde lo dejé», se queda donde está.
pub fn elegir(
    aplicacion: &AppHandle,
    ventana: Option<&WebviewWindow>,
    cuadro: Cuadro,
    monitor: Option<&str>,
) -> Result<(), String> {
    if let Some(ventana) = ventana.filter(|_| cuadro == Cuadro::DondeLoDeje) {
        guardar_sitio(aplicacion, ventana, esquina_de(ventana)?)?;
    }
    aplicacion
        .state::<Estado>()
        .con_base(|base| base.elegir_lugar_widget(cuadro, monitor))?;
    con_colocado(|colocado| colocado.arrastrado = false);
    Ok(())
}

/// Guarda en qué monitor está y a qué distancia de su esquina.
fn guardar_sitio(
    aplicacion: &AppHandle,
    ventana: &WebviewWindow,
    esquina: (i32, i32),
) -> Result<(), String> {
    let medidas = ventana.outer_size().map_err(|error| error.to_string())?;
    // Está en el monitor en el que cae su centro.
    let centro = (
        esquina.0 + medidas.width as i32 / 2,
        esquina.1 + medidas.height as i32 / 2,
    );
    let Some(monitor) = sistema::monitores()
        .into_iter()
        .find(|monitor| monitor.area.contiene(centro))
    else {
        // Ha quedado casi fuera de la pantalla: vale el sitio que tenía antes.
        return Ok(());
    };
    let sitio = UltimoSitio {
        x: esquina.0 - monitor.area.x,
        y: esquina.1 - monitor.area.y,
        monitor: monitor.id,
    };
    aplicacion
        .state::<Estado>()
        .con_base(|base| base.recordar_sitio_widget(&sitio))
}

fn esquina_de(ventana: &WebviewWindow) -> Result<(i32, i32), String> {
    let posicion = ventana
        .outer_position()
        .map_err(|error| error.to_string())?;
    Ok((posicion.x, posicion.y))
}

/// Lee o cambia cómo está colocado. Nadie lo retiene mientras habla con una ventana.
fn con_colocado<T>(accion: impl FnOnce(&mut Colocado) -> T) -> T {
    accion(&mut COLOCADO.lock().unwrap_or_else(PoisonError::into_inner))
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use nucleo::Rectangulo;

    const MEDIDAS: (f64, f64) = (280.0, 216.0);

    fn monitor(id: &str, x: i32, principal: bool, escala: f64) -> Monitor {
        let area = Rectangulo {
            x,
            y: 0,
            ancho: 2000,
            alto: 1000,
        };
        Monitor {
            id: id.into(),
            principal,
            area,
            // Con la barra de tareas abajo
            libre: Rectangulo { alto: 950, ..area },
            escala,
        }
    }

    fn dos() -> Vec<Monitor> {
        vec![monitor("A", 0, true, 1.0), monitor("B", 2000, false, 2.0)]
    }

    fn lugar(cuadro: Cuadro, monitor: &str, ultimo: Option<(&str, i32, i32)>) -> LugarWidget {
        LugarWidget {
            cuadro,
            monitor: Some(monitor.into()),
            ultimo: ultimo.map(|(monitor, x, y)| UltimoSitio {
                monitor: monitor.into(),
                x,
                y,
            }),
        }
    }

    #[test]
    fn va_a_su_cuadro_con_la_escala_de_ese_monitor() {
        let en = |cuadro, monitor| sitio(&lugar(cuadro, monitor, None), false, &dos(), MEDIDAS);
        assert_eq!(
            en(Cuadro::ArribaIzquierda, "A"),
            Some(((40, 40), (280, 216)))
        );
        // El doble de grande y el doble de margen, sin tapar la barra de tareas
        assert_eq!(
            en(Cuadro::AbajoDerecha, "B"),
            Some(((3360, 438), (560, 432)))
        );
    }

    #[test]
    fn nunca_es_mas_grande_que_la_pantalla() {
        let en = |monitor| {
            let arriba = lugar(Cuadro::ArribaIzquierda, monitor, None);
            sitio(&arriba, false, &dos(), (280.0, 5000.0))
        };
        assert_eq!(en("A"), Some(((40, 40), (280, 870))));
        assert_eq!(en("B"), Some(((2080, 80), (560, 790))));
        // A lo ancho, en el monitor con la escala al doble
        let ancho = lugar(Cuadro::ArribaIzquierda, "B", None);
        assert_eq!(
            sitio(&ancho, false, &dos(), (1260.0, 200.0)),
            Some(((2080, 80), (1840, 400)))
        );
    }

    #[test]
    fn sin_su_monitor_pasa_al_principal() {
        let solo_uno = [monitor("A", 0, true, 1.0)];
        let elegido = lugar(Cuadro::ArribaDerecha, "B", Some(("B", 10, 10)));
        let esperado = Some(((1680, 40), (280, 216)));
        assert_eq!(sitio(&elegido, false, &solo_uno, MEDIDAS), esperado);
        // Aunque se hubiera arrastrado en el otro
        assert_eq!(sitio(&elegido, true, &solo_uno, MEDIDAS), esperado);
        let suelto = lugar(Cuadro::DondeLoDeje, "B", Some(("B", 10, 900)));
        assert_eq!(
            sitio(&suelto, false, &solo_uno, MEDIDAS),
            Some(((10, 784), (280, 216)))
        );
        assert_eq!(sitio(&suelto, false, &[], MEDIDAS), None);
    }

    #[test]
    fn arrastrado_manda_su_ultimo_sitio_hasta_volver_a_abrir() {
        let elegido = lugar(Cuadro::Centro, "A", Some(("B", 100, 200)));
        assert_eq!(
            sitio(&elegido, true, &dos(), MEDIDAS),
            Some(((2100, 200), (560, 432)))
        );
        assert_eq!(
            sitio(&elegido, false, &dos(), MEDIDAS),
            Some(((860, 367), (280, 216)))
        );
    }

    #[test]
    fn donde_lo_deje_vale_tambien_al_volver_a_abrir() {
        let suelto = lugar(Cuadro::DondeLoDeje, "A", Some(("B", 100, 200)));
        let esperado = Some(((2100, 200), (560, 432)));
        assert_eq!(sitio(&suelto, false, &dos(), MEDIDAS), esperado);
        // Sin haberlo movido nunca, donde sale de fábrica
        let nuevo = lugar(Cuadro::DondeLoDeje, "A", None);
        assert_eq!(
            sitio(&nuevo, false, &dos(), MEDIDAS),
            Some(((40, 40), (280, 216)))
        );
    }
}
