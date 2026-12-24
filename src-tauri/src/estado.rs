//! Une la sesión, el contador y la escucha, y avisa a la interfaz de los cambios.

use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use nucleo::Sesion;
use serde::Serialize;
use sistema::{Aviso, Escucha};
use tauri::{AppHandle, Emitter, Manager};

use crate::bandeja;

/// Programas en los que se cuenta. En la fase 1 se elegirán en la configuración.
const PROGRAMAS: [&str; 1] = ["Obsidian.exe"];

/// Nombre del aviso que recibe la interfaz cuando algo cambia.
const AVISO_SESION: &str = "sesion";

/// El número de palabras se envía a la interfaz una vez por segundo como mucho.
const ENTRE_AVISOS: Duration = Duration::from_secs(1);

/// Lo que la interfaz necesita para pintarse.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Vista {
    activa: bool,
    contando: bool,
    palabras: u32,
}

/// Los dos hilos que existen mientras hay una sesión.
struct EnMarcha {
    escucha: Escucha,
    recuento: JoinHandle<()>,
}

/// Estado común de la aplicación. Tauri guarda uno solo y lo presta a quien lo pide.
///
/// Un `Mutex` es un turno: solo un hilo puede usar lo que hay dentro en cada momento.
pub struct Estado {
    sesion: Mutex<Sesion>,
    en_marcha: Mutex<Option<EnMarcha>>,
}

impl Estado {
    /// Prepara el estado sin iniciar ninguna sesión.
    pub fn nuevo() -> Self {
        Self {
            sesion: Mutex::new(Sesion::nueva(&PROGRAMAS)),
            en_marcha: Mutex::new(None),
        }
    }

    /// Foto de cómo está la sesión ahora mismo.
    pub fn vista(&self) -> Vista {
        let sesion = turno(&self.sesion);
        Vista {
            activa: sesion.activa(),
            contando: sesion.contando(),
            palabras: sesion.escritas(),
        }
    }

    /// Inicia una sesión y conecta la escucha. Si ya hay una, no hace nada.
    pub fn iniciar(&self, aplicacion: &AppHandle) -> Result<(), String> {
        let mut en_marcha = turno(&self.en_marcha);
        if en_marcha.is_some() {
            return Ok(());
        }

        turno(&self.sesion).iniciar();
        let (envio, avisos) = channel();
        let regla = Sesion::nueva(&PROGRAMAS);
        let escucha = match Escucha::iniciar(move |programa| regla.es_elegido(programa), envio) {
            Ok(escucha) => escucha,
            Err(error) => {
                turno(&self.sesion).finalizar();
                return Err(error);
            }
        };

        let copia = aplicacion.clone();
        let recuento = thread::spawn(move || recontar(&copia, avisos));
        *en_marcha = Some(EnMarcha { escucha, recuento });
        drop(en_marcha);

        publicar(aplicacion);
        Ok(())
    }

    /// Desconecta la escucha y termina la sesión. Si no hay ninguna, no hace nada.
    pub fn finalizar(&self, aplicacion: &AppHandle) -> Result<(), String> {
        // `take` saca lo que hubiera y deja el hueco vacío.
        let Some(hilos) = turno(&self.en_marcha).take() else {
            return Ok(());
        };

        // Al parar la escucha se cierra el canal, y con él acaba el hilo del recuento.
        // Se espera a los dos para no perder las últimas teclas.
        let resultado = hilos.escucha.detener();
        if resultado.is_ok() {
            let _ = hilos.recuento.join();
        }
        turno(&self.sesion).finalizar();
        publicar(aplicacion);
        resultado
    }

    /// Aplica a la sesión un aviso de la escucha.
    fn aplicar(&self, aviso: Aviso) {
        let mut sesion = turno(&self.sesion);
        match aviso {
            Aviso::Foco(dentro) => sesion.cambiar_foco(dentro),
            Aviso::Tecla(clase) => sesion.pulsar(clase),
        }
    }
}

/// Pide el turno de un `Mutex`. Si otro hilo falló con él, se sigue con lo que haya.
fn turno<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Recibe los avisos de la escucha y mantiene la interfaz al día hasta que se cierra
/// el canal. Duerme mientras no llega nada.
fn recontar(aplicacion: &AppHandle, avisos: Receiver<Aviso>) {
    let estado = aplicacion.state::<Estado>();
    let mut publicada = estado.vista();
    let mut ultima_vez: Option<Instant> = None;

    loop {
        // Si hay un cambio sin enseñar, espera solo lo que falta para poder enviarlo.
        let hay_pendiente = estado.vista() != publicada;
        let recibido = if hay_pendiente {
            let falta = ultima_vez.map_or(Duration::ZERO, |momento| {
                ENTRE_AVISOS.saturating_sub(momento.elapsed())
            });
            avisos.recv_timeout(falta)
        } else {
            avisos.recv().map_err(|_| RecvTimeoutError::Disconnected)
        };

        // El paso de contar a no contar se enseña al momento; las palabras, por turnos.
        let publicar_ya = match recibido {
            Ok(aviso) => {
                estado.aplicar(aviso);
                matches!(aviso, Aviso::Foco(_))
            }
            Err(RecvTimeoutError::Timeout) => true,
            Err(RecvTimeoutError::Disconnected) => break,
        };
        if publicar_ya {
            publicada = publicar(aplicacion);
            ultima_vez = Some(Instant::now());
        }
    }
}

/// Envía el estado a la interfaz y a la bandeja, y devuelve lo enviado.
fn publicar(aplicacion: &AppHandle) -> Vista {
    let vista = aplicacion.state::<Estado>().vista();
    // Falla si no hay ninguna ventana abierta, que no es un problema.
    let _ = aplicacion.emit(AVISO_SESION, vista);
    bandeja::mostrar_si_cuenta(aplicacion, vista.contando);
    vista
}
