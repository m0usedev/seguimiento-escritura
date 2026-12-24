//! Une la sesión, la escucha y la base de datos, y avisa a la interfaz de los cambios.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use datos::aplicaciones::Papel;
use datos::Base;
use nucleo::{Cifras, Reglas, Sesion};
use serde::Serialize;
use sistema::{Aviso, Escucha};
use tauri::{AppHandle, Emitter, Manager};

use crate::{bandeja, textos};

/// Nombre del aviso que recibe la interfaz cuando algo cambia.
const AVISO_SESION: &str = "sesion";

/// Las cifras se envían a la interfaz una vez por segundo como mucho.
const ENTRE_AVISOS: Duration = Duration::from_secs(1);

/// Cada cuánto se guardan las palabras y la señal de que la sesión sigue viva.
const ENTRE_GUARDADOS: Duration = Duration::from_secs(10);

/// Ajuste con la carpeta de copias elegida por el usuario.
const CARPETA_COPIAS: &str = "carpeta_copias";

/// Lo que se enseña del proyecto en el widget.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VistaProyecto {
    id: i64,
    nombre: String,
    color: String,
}

/// Lo que la interfaz necesita para pintar la sesión.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Vista {
    activa: bool,
    contando: bool,
    escritas: u32,
    borradas: u32,
    avance: i64,
    proyecto: Option<VistaProyecto>,
    fallo_al_guardar: bool,
}

/// La última sesión, en marcha o ya terminada.
struct Abierta {
    /// Su número en la base de datos.
    numero: i64,
    sesion: Sesion,
    /// Momento en que terminó, mientras quede por apuntar en la base de datos.
    fin_por_guardar: Option<i64>,
}

/// Los dos hilos que existen mientras hay una sesión.
struct EnMarcha {
    escucha: Escucha,
    recuento: JoinHandle<()>,
}

/// Estado común de la aplicación. Tauri guarda uno solo y lo presta a quien lo pide.
///
/// Un `Mutex` es un turno: solo un hilo puede usar lo que hay dentro en cada momento.
/// Si hacen falta dos a la vez, se piden siempre en este orden: `abierta` y `base`. Así
/// dos hilos no pueden quedarse esperándose el uno al otro.
pub struct Estado {
    en_marcha: Mutex<Option<EnMarcha>>,
    abierta: Mutex<Option<Abierta>>,
    base: Mutex<Base>,
    proyecto: Mutex<Option<VistaProyecto>>,
    fallo_al_guardar: AtomicBool,
    fallo_de_copia: Mutex<Option<String>>,
    copias_por_defecto: PathBuf,
}

impl Estado {
    /// Abre los datos de `carpeta`, los pone al día y cierra la sesión que quedara a medias.
    pub fn abrir(carpeta: &Path) -> Result<Self, String> {
        let copias_por_defecto = carpeta.join("copias");
        let base = Base::abrir(&carpeta.join("datos.sqlite"), &copias_por_defecto)
            .map_err(|error| error.to_string())?;
        base.cerrar_sesiones_a_medias()
            .map_err(|error| error.to_string())?;

        let estado = Self {
            en_marcha: Mutex::new(None),
            abierta: Mutex::new(None),
            base: Mutex::new(base),
            proyecto: Mutex::new(None),
            fallo_al_guardar: AtomicBool::new(false),
            fallo_de_copia: Mutex::new(None),
            copias_por_defecto,
        };
        estado.releer_proyecto()?;
        Ok(estado)
    }

    /// Hace algo con la base de datos y convierte su error en texto para la interfaz.
    pub fn con_base<T>(
        &self,
        accion: impl FnOnce(&mut Base) -> datos::Resultado<T>,
    ) -> Result<T, String> {
        accion(&mut turno(&self.base)).map_err(|error| error.to_string())
    }

    /// Foto de cómo está la sesión ahora mismo.
    pub fn vista(&self) -> Vista {
        let abierta = turno(&self.abierta);
        let sesion = abierta.as_ref().map(|abierta| &abierta.sesion);
        let cifras = sesion.map_or(Cifras::default(), Sesion::cifras);
        Vista {
            activa: sesion.is_some_and(Sesion::activa),
            contando: sesion.is_some_and(Sesion::contando),
            escritas: cifras.escritas,
            borradas: cifras.borradas,
            avance: cifras.avance(),
            proyecto: turno(&self.proyecto).clone(),
            fallo_al_guardar: self.fallo_al_guardar.load(Ordering::Relaxed),
        }
    }

    // --- Sesión ---

    /// Inicia una sesión en el proyecto elegido y conecta la escucha.
    ///
    /// Devuelve `false` si no hay ningún proyecto elegido. Si ya hay una sesión, no hace
    /// nada.
    pub fn iniciar(&self, aplicacion: &AppHandle) -> Result<bool, String> {
        let mut en_marcha = turno(&self.en_marcha);
        if en_marcha.is_some() {
            return Ok(true);
        }
        // Si la anterior no se pudo guardar al terminar, se guarda antes de empezar otra.
        self.guardar()?;
        self.copia_diaria();

        let Some(proyecto) = self.con_base(|base| base.proyecto_actual())? else {
            return Ok(false);
        };
        let escritura: Vec<(i64, String)> = self
            .con_base(|base| base.aplicaciones())?
            .into_iter()
            .filter(|aplicacion| aplicacion.papel == Papel::Escritura)
            .map(|aplicacion| (aplicacion.id, aplicacion.ejecutable))
            .collect();
        let numeros: Vec<i64> = escritura.iter().map(|(numero, _)| *numero).collect();

        // La escucha arranca antes de apuntar la sesión: si falla, no queda nada escrito.
        // Sus avisos esperan en el canal hasta que empiece el recuento.
        let (envio, avisos) = channel();
        let escucha = Escucha::iniciar(Reglas::nuevas(escritura), envio)?;
        let numero = match self.con_base(|base| base.iniciar_sesion(proyecto, &numeros, ahora())) {
            Ok(numero) => numero,
            Err(error) => {
                let _ = escucha.detener();
                return Err(error);
            }
        };
        *turno(&self.abierta) = Some(Abierta {
            numero,
            sesion: Sesion::iniciar(),
            fin_por_guardar: None,
        });

        let copia = aplicacion.clone();
        let recuento = thread::spawn(move || recontar(&copia, avisos));
        *en_marcha = Some(EnMarcha { escucha, recuento });
        drop(en_marcha);

        publicar(aplicacion);
        Ok(true)
    }

    /// Desconecta la escucha, termina la sesión y la guarda. Si no hay, no hace nada.
    pub fn finalizar(&self, aplicacion: &AppHandle) -> Result<(), String> {
        // `take` saca lo que hubiera y deja el hueco vacío.
        let Some(hilos) = turno(&self.en_marcha).take() else {
            return Ok(());
        };

        // Al parar la escucha se cierra el canal, y con él acaba el hilo del recuento.
        // Se espera a los dos para no perder las últimas teclas.
        let detenida = hilos.escucha.detener();
        if detenida.is_ok() {
            let _ = hilos.recuento.join();
        }
        if let Some(abierta) = turno(&self.abierta).as_mut() {
            abierta.sesion.finalizar(minuto());
            abierta.fin_por_guardar = Some(ahora());
        }
        let guardada = self.guardar();
        self.copia_diaria();
        publicar(aplicacion);
        guardada.and(detenida)
    }

    /// Guarda las palabras pendientes, la señal de vida y, si ha terminado, el final.
    ///
    /// Si falla, lo pendiente sigue en memoria para el siguiente intento.
    fn guardar(&self) -> Result<(), String> {
        let mut abierta = turno(&self.abierta);
        let Some(abierta) = abierta.as_mut() else {
            return Ok(());
        };
        if !abierta.sesion.activa() && abierta.fin_por_guardar.is_none() {
            return Ok(());
        }

        let resultado = self.con_base(|base| {
            base.guardar_palabras(abierta.numero, abierta.sesion.pendientes(), ahora())?;
            abierta.sesion.dar_por_guardado();
            if let Some(fin) = abierta.fin_por_guardar {
                base.finalizar_sesion(abierta.numero, fin)?;
                abierta.fin_por_guardar = None;
            }
            Ok(())
        });
        self.fallo_al_guardar
            .store(resultado.is_err(), Ordering::Relaxed);
        resultado
    }

    /// Aplica a la sesión un aviso de la escucha.
    fn aplicar(&self, aviso: Aviso) {
        if let Some(abierta) = turno(&self.abierta).as_mut() {
            match aviso {
                Aviso::Foco(foco) => abierta.sesion.cambiar_foco(foco, minuto()),
                Aviso::Tecla(clase) => abierta.sesion.pulsar(clase, minuto()),
                Aviso::Pegado(texto) => abierta.sesion.pegar(texto, minuto()),
            }
        }
    }

    /// Falla si hay una sesión en marcha. Para los cambios que la dejarían a medias.
    pub fn exigir_sin_sesion(&self) -> Result<(), String> {
        if turno(&self.en_marcha).is_some() {
            return Err(textos::HAY_SESION.into());
        }
        Ok(())
    }

    // --- Proyecto elegido ---

    /// Vuelve a leer el proyecto elegido, porque puede haber cambiado.
    pub fn releer_proyecto(&self) -> Result<(), String> {
        let elegido = self.con_base(|base| {
            let actual = base.proyecto_actual()?;
            Ok(base
                .proyectos()?
                .into_iter()
                .find(|proyecto| Some(proyecto.id) == actual))
        })?;
        *turno(&self.proyecto) = elegido.map(|proyecto| VistaProyecto {
            id: proyecto.id,
            nombre: proyecto.nombre,
            color: proyecto.color,
        });
        Ok(())
    }

    // --- Copias ---

    /// La carpeta elegida o, si no hay ninguna, la que está junto a los datos.
    pub fn carpeta_copias(&self) -> Result<PathBuf, String> {
        let elegida = self.con_base(|base| base.ajuste(CARPETA_COPIAS))?;
        Ok(elegida.map_or_else(|| self.copias_por_defecto.clone(), PathBuf::from))
    }

    /// Cambia la carpeta de copias después de comprobar que se puede escribir en ella.
    pub fn cambiar_carpeta_copias(&self, carpeta: &Path) -> Result<(), String> {
        self.copiar_en(carpeta)?;
        self.con_base(|base| base.guardar_ajuste(CARPETA_COPIAS, &carpeta.to_string_lossy()))
    }

    /// Hace la copia de hoy, aunque ya exista.
    pub fn copiar_ahora(&self) -> Result<(), String> {
        self.copiar_en(&self.carpeta_copias()?)
    }

    fn copiar_en(&self, carpeta: &Path) -> Result<(), String> {
        self.con_base(|base| base.copiar_ahora(carpeta, ahora()))?;
        *turno(&self.fallo_de_copia) = None;
        Ok(())
    }

    /// Hace la copia de hoy si falta. Un fallo no impide escribir: se enseña en Copias.
    pub fn copia_diaria(&self) {
        let resultado = self
            .carpeta_copias()
            .and_then(|carpeta| self.con_base(|base| base.copia_diaria(&carpeta, ahora())));
        *turno(&self.fallo_de_copia) = resultado.err();
    }

    /// Por qué falló la última copia, si falló.
    pub fn fallo_de_copia(&self) -> Option<String> {
        turno(&self.fallo_de_copia).clone()
    }
}

/// Pide el turno de un `Mutex`. Si otro hilo falló con él, se sigue con lo que haya.
fn turno<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Segundos desde 1970.
pub fn ahora() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |tiempo| tiempo.as_secs() as i64)
}

/// Minutos desde 1970.
fn minuto() -> i64 {
    ahora() / 60
}

/// Recibe los avisos de la escucha, guarda cada diez segundos y mantiene la interfaz al
/// día, hasta que se cierra el canal. Entre una cosa y otra, duerme.
fn recontar(aplicacion: &AppHandle, avisos: Receiver<Aviso>) {
    let estado = aplicacion.state::<Estado>();
    let mut publicada = estado.vista();
    let mut ultimo_aviso = Instant::now();
    let mut ultimo_guardado = Instant::now();

    loop {
        // Duerme hasta el próximo guardado o, si hay cifras sin enseñar, hasta su turno.
        let mut espera = ENTRE_GUARDADOS.saturating_sub(ultimo_guardado.elapsed());
        if estado.vista() != publicada {
            espera = espera.min(ENTRE_AVISOS.saturating_sub(ultimo_aviso.elapsed()));
        }
        let cambia_el_foco = match avisos.recv_timeout(espera) {
            Ok(aviso) => {
                let es_foco = matches!(aviso, Aviso::Foco(_));
                estado.aplicar(aviso);
                es_foco
            }
            Err(RecvTimeoutError::Timeout) => false,
            Err(RecvTimeoutError::Disconnected) => break,
        };

        // Al cambiar de programa se guarda y se enseña al momento.
        if cambia_el_foco || ultimo_guardado.elapsed() >= ENTRE_GUARDADOS {
            if let Err(error) = estado.guardar() {
                eprintln!("no se pudo guardar la sesión: {error}");
            }
            ultimo_guardado = Instant::now();
        }
        let toca_avisar = cambia_el_foco || ultimo_aviso.elapsed() >= ENTRE_AVISOS;
        if toca_avisar && estado.vista() != publicada {
            publicada = publicar(aplicacion);
            ultimo_aviso = Instant::now();
        }
    }
}

/// Envía el estado a la interfaz y a la bandeja, y devuelve lo enviado.
pub fn publicar(aplicacion: &AppHandle) -> Vista {
    let vista = aplicacion.state::<Estado>().vista();
    // Falla si no hay ninguna ventana abierta, que no es un problema.
    let _ = aplicacion.emit(AVISO_SESION, &vista);
    bandeja::mostrar_si_cuenta(aplicacion, vista.contando);
    vista
}
