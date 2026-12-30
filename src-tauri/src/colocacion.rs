//! En qué parte de la pantalla está cada widget.
//!
//! Aparece en el cuadro elegido en los ajustes. Los que coinciden en el mismo se apilan. Si
//! uno se arrastra, se queda donde se suelte hasta que se vuelva a abrir la aplicación o se
//! elija otro cuadro. Con «Donde lo dejé» vuelve siempre al último sitio.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};

use datos::widgets::{Cuadro, LugarWidget, UltimoSitio};
use nucleo::Lado;
use sistema::Monitor;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

use crate::estado::Estado;

/// Lo que se separa del borde de la pantalla y de los demás widgets, al 100 %.
const MARGEN: f64 = 40.0;
const ENTRE_WIDGETS: f64 = 12.0;

/// Un widget abierto que hay que colocar.
pub struct Abierto {
    pub id: i64,
    pub ventana: WebviewWindow,
    /// Lo que ocupa al 100 %.
    pub medidas: (f64, f64),
}

/// Cómo está colocado un widget desde que se abrió la aplicación.
#[derive(Clone, Copy, Default)]
struct Colocado {
    /// Dónde lo ha puesto la aplicación. Si está en otro sitio, es que se ha arrastrado.
    en: Option<(i32, i32)>,
    /// Si se ha arrastrado: entonces manda su último sitio, y no el cuadro.
    arrastrado: bool,
}

/// Cómo está colocado cada uno, por su número.
static COLOCADOS: Mutex<BTreeMap<i64, Colocado>> = Mutex::new(BTreeMap::new());

/// Cuántas veces se ha pedido colocarlos.
static PEDIDAS: AtomicU32 = AtomicU32::new(0);

/// Lo que hace falta saber de un widget para decidir su sitio.
struct Pedido {
    lugar: LugarWidget,
    arrastrado: bool,
    medidas: (f64, f64),
}

/// La esquina de un widget y lo que mide, en píxeles.
type Sitio = ((i32, i32), (i32, i32));

/// Pone cada widget en el sitio que le toca. `abiertos` dice cuáles hay en este momento.
///
/// Se puede pedir desde varios hilos a la vez, por ejemplo cuando dos widgets dicen cuánto
/// miden. Si mientras se colocan se vuelve a pedir, se empieza otra vez con lo que haya
/// entonces: así, acabe quien acabe el último, lo hace con los datos buenos.
pub fn colocar(aplicacion: &AppHandle, abiertos: impl Fn() -> Vec<Abierto>) -> Result<(), String> {
    PEDIDAS.fetch_add(1, Ordering::SeqCst);
    loop {
        let pedidas = PEDIDAS.load(Ordering::SeqCst);
        colocar_una_vez(aplicacion, &abiertos())?;
        if PEDIDAS.load(Ordering::SeqCst) == pedidas {
            return Ok(());
        }
    }
}

fn colocar_una_vez(aplicacion: &AppHandle, abiertos: &[Abierto]) -> Result<(), String> {
    let lugares = aplicacion.state::<Estado>().con_base(|base| {
        let lugares = abiertos.iter().map(|abierto| base.lugar_widget(abierto.id));
        lugares.collect::<datos::Resultado<Vec<_>>>()
    })?;
    let pedidos: Vec<Pedido> = abiertos
        .iter()
        .zip(lugares)
        .map(|(abierto, lugar)| Pedido {
            lugar,
            arrastrado: con_colocado(abierto.id, |colocado| colocado.arrastrado),
            medidas: abierto.medidas,
        })
        .collect();
    // Sin ningún monitor no hay nada que colocar. Al conectar uno se volverá a llamar.
    let sitios = sitios(&pedidos, &sistema::monitores());
    for (abierto, sitio) in abiertos.iter().zip(sitios) {
        if let Some(sitio) = sitio {
            llevar(abierto, sitio)?;
        }
    }
    Ok(())
}

/// Lleva una ventana a su sitio.
fn llevar(abierto: &Abierto, (esquina, tamano): Sitio) -> Result<(), String> {
    con_colocado(abierto.id, |colocado| colocado.en = Some(esquina));
    let ventana = &abierto.ventana;
    let posicion = PhysicalPosition::new(esquina.0, esquina.1);
    // Al pasar a un monitor con otra escala, Windows le cambia el tamaño y puede moverlo un
    // poco. Por eso se mueve dos veces: la segunda, ya con su tamaño.
    ventana
        .set_position(posicion)
        .and_then(|()| ventana.set_size(PhysicalSize::new(tamano.0, tamano.1)))
        .and_then(|()| ventana.set_position(posicion))
        .map_err(|error| error.to_string())
}

/// El sitio de cada widget, en el mismo orden. Vacío si no hay ningún monitor.
fn sitios(pedidos: &[Pedido], monitores: &[Monitor]) -> Vec<Option<Sitio>> {
    let mut sitios: Vec<Option<Sitio>> = pedidos
        .iter()
        .map(|pedido| sitio_suelto(pedido, monitores))
        .collect();

    // Los que no están sueltos se juntan por monitor y cuadro, y cada grupo se apila.
    let mut grupos: Vec<(&Monitor, (Lado, Lado), Vec<usize>)> = Vec::new();
    for (numero, pedido) in pedidos.iter().enumerate() {
        if sitios[numero].is_some() {
            continue;
        }
        let Some((monitor, lados)) = cuadro_en(&pedido.lugar, monitores) else {
            continue;
        };
        let suyo = grupos
            .iter_mut()
            .find(|(otro, sus_lados, _)| otro.id == monitor.id && *sus_lados == lados);
        match suyo {
            Some((_, _, grupo)) => grupo.push(numero),
            None => grupos.push((monitor, lados, vec![numero])),
        }
    }
    for (monitor, lados, grupo) in grupos {
        let en_pixeles = |medida: f64| (medida * monitor.escala).round() as i32;
        let tamanos: Vec<_> = grupo
            .iter()
            .map(|numero| tamano_en(monitor, pedidos[*numero].medidas))
            .collect();
        let esquinas = monitor.libre.apilar(
            &tamanos,
            (en_pixeles(MARGEN), en_pixeles(ENTRE_WIDGETS)),
            lados,
        );
        for ((numero, esquina), tamano) in grupo.into_iter().zip(esquinas).zip(tamanos) {
            sitios[numero] = Some((esquina, tamano));
        }
    }
    sitios
}

/// Lo que mide un widget en un monitor, en píxeles. Uno más alto que la pantalla se queda
/// dentro: lo que no cabe se desplaza.
fn tamano_en(monitor: &Monitor, medidas: (f64, f64)) -> (i32, i32) {
    let en_pixeles = |medida: f64| (medida * monitor.escala).round() as i32;
    let maximo = monitor.libre.alto - 2 * en_pixeles(MARGEN);
    (en_pixeles(medidas.0), en_pixeles(medidas.1).min(maximo))
}

fn conectado<'a>(monitores: &'a [Monitor], id: &str) -> Option<&'a Monitor> {
    monitores.iter().find(|monitor| monitor.id == id)
}

fn principal(monitores: &[Monitor]) -> Option<&Monitor> {
    let principal = monitores.iter().find(|monitor| monitor.principal);
    principal.or(monitores.first())
}

/// El sitio de uno que se ha arrastrado o que está en «Donde lo dejé». Vacío si le toca ir a
/// su cuadro.
fn sitio_suelto(pedido: &Pedido, monitores: &[Monitor]) -> Option<Sitio> {
    let Pedido { lugar, .. } = pedido;
    if !pedido.arrastrado && lugar.cuadro != Cuadro::DondeLoDeje {
        return None;
    }
    let ultimo = lugar.ultimo.as_ref()?;
    let monitor = match conectado(monitores, &ultimo.monitor) {
        Some(monitor) => monitor,
        // Con «Donde lo dejé» no hay cuadro al que volver: pasa al principal, a la misma
        // distancia de la esquina.
        None if lugar.cuadro == Cuadro::DondeLoDeje => principal(monitores)?,
        // Si se arrastró a un monitor que ya no está, vuelve a su cuadro.
        None => return None,
    };
    let esquina = (monitor.area.x + ultimo.x, monitor.area.y + ultimo.y);
    let tamano = tamano_en(monitor, pedido.medidas);
    Some((monitor.area.meter(tamano, esquina), tamano))
}

/// El monitor y los lados del cuadro elegido. Sin su monitor, en el principal.
fn cuadro_en<'a>(
    lugar: &LugarWidget,
    monitores: &'a [Monitor],
) -> Option<(&'a Monitor, (Lado, Lado))> {
    let elegido = lugar.monitor.as_deref();
    let monitor = elegido
        .and_then(|id| conectado(monitores, id))
        .or_else(|| principal(monitores))?;
    // «Donde lo dejé» sin haberlo dejado aún en ningún sitio.
    let lados = lugar
        .cuadro
        .lados()
        .unwrap_or((Lado::Principio, Lado::Principio));
    Some((monitor, lados))
}

/// El usuario ha soltado un widget después de arrastrarlo: se apunta dónde.
pub fn recordar(aplicacion: &AppHandle, id: i64, ventana: &WebviewWindow) -> Result<(), String> {
    let esquina = esquina_de(ventana)?;
    // Se ha pulsado sin llegar a moverlo.
    if con_colocado(id, |colocado| colocado.en == Some(esquina)) {
        return Ok(());
    }
    guardar_sitio(aplicacion, id, ventana, esquina)?;
    con_colocado(id, |colocado| {
        colocado.arrastrado = true;
        colocado.en = Some(esquina);
    });
    Ok(())
}

/// Elige en los ajustes dónde aparece. Desde ese momento manda el cuadro, aunque se hubiera
/// arrastrado. Al elegir «Donde lo dejé», se queda donde está.
pub fn elegir(
    aplicacion: &AppHandle,
    id: i64,
    ventana: Option<&WebviewWindow>,
    cuadro: Cuadro,
    monitor: Option<&str>,
) -> Result<(), String> {
    if let Some(ventana) = ventana.filter(|_| cuadro == Cuadro::DondeLoDeje) {
        guardar_sitio(aplicacion, id, ventana, esquina_de(ventana)?)?;
    }
    aplicacion
        .state::<Estado>()
        .con_base(|base| base.elegir_lugar_widget(id, cuadro, monitor))?;
    con_colocado(id, |colocado| colocado.arrastrado = false);
    Ok(())
}

/// Olvida un widget que se ha borrado.
pub fn olvidar(id: i64) {
    turno().remove(&id);
}

/// Guarda en qué monitor está y a qué distancia de su esquina.
fn guardar_sitio(
    aplicacion: &AppHandle,
    id: i64,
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
        .con_base(|base| base.recordar_sitio_widget(id, &sitio))
}

fn esquina_de(ventana: &WebviewWindow) -> Result<(i32, i32), String> {
    let posicion = ventana
        .outer_position()
        .map_err(|error| error.to_string())?;
    Ok((posicion.x, posicion.y))
}

/// Lee o cambia cómo está colocado uno. Nadie lo retiene mientras habla con una ventana.
fn con_colocado<T>(id: i64, accion: impl FnOnce(&mut Colocado) -> T) -> T {
    accion(turno().entry(id).or_default())
}

fn turno() -> MutexGuard<'static, BTreeMap<i64, Colocado>> {
    COLOCADOS.lock().unwrap_or_else(PoisonError::into_inner)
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

    /// El sitio de un widget que está solo.
    fn sitio(
        lugar: &LugarWidget,
        arrastrado: bool,
        monitores: &[Monitor],
        medidas: (f64, f64),
    ) -> Option<Sitio> {
        let pedido = Pedido {
            lugar: lugar.clone(),
            arrastrado,
            medidas,
        };
        sitios(&[pedido], monitores)[0]
    }

    #[test]
    fn se_apilan_solo_los_que_coinciden_en_cuadro_y_monitor() {
        let pedido = |cuadro, monitor, arrastrado| Pedido {
            lugar: lugar(cuadro, monitor, Some(("A", 700, 500))),
            arrastrado,
            medidas: MEDIDAS,
        };
        let abajo = Cuadro::AbajoDerecha;
        let esquinas: Vec<_> = sitios(
            &[
                pedido(abajo, "A", false),
                pedido(abajo, "B", false),
                pedido(abajo, "A", true),
                pedido(Cuadro::ArribaDerecha, "A", false),
                pedido(abajo, "A", false),
            ],
            &dos(),
        )
        .into_iter()
        .map(|sitio| sitio.unwrap().0)
        .collect();
        let esperado = [
            (1680, 694),
            (3360, 438),
            (700, 500),
            (1680, 40),
            (1680, 466),
        ];
        assert_eq!(esquinas, esperado);
    }

    #[test]
    fn el_mas_alto_que_la_pantalla_se_queda_dentro() {
        let elegido = lugar(Cuadro::ArribaIzquierda, "A", None);
        assert_eq!(
            sitio(&elegido, false, &dos(), (280.0, 3000.0)),
            Some(((40, 40), (280, 870)))
        );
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
