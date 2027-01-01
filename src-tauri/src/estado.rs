//! Lo que comparten todas las partes de la aplicación: la base de datos, las copias y
//! cómo está la sesión.
//!
//! La sesión en sí no está aquí, sino en el hilo de `sesion_en_marcha.rs`. Quien quiera
//! cambiarla le hace un encargo.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use datos::ajustes::Preferencias;
use datos::Base;
use nucleo::Dia;
use serde::{Deserialize, Serialize};

use crate::sesion_en_marcha::{Encargo, Mensaje, Respuesta};
use crate::textos;
use crate::vista::{Situacion, Vista, VistaRecompensa};

/// Ajuste con la carpeta de copias elegida por el usuario.
const CARPETA_COPIAS: &str = "carpeta_copias";

/// Ajuste que dice si se guarda a qué programa se sale. Vale «0» si se ha desactivado.
const GUARDAR_PROGRAMAS: &str = "guardar_programas";

/// Ajuste que dice si de los navegadores se guarda en qué web se está. Solo si vale «1».
const GUARDAR_WEBS: &str = "guardar_webs";

/// Algo que se ha pedido editar, con su número. A la interfaz le llega como
/// `{ tipo: 'proyecto', id: 3 }`. Un día no tiene número, así que su `id` es la fecha.
#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(tag = "tipo", content = "id", rename_all = "snake_case")]
pub enum Edicion {
    Plantilla(i64),
    Proyecto(i64),
    /// Para verlo: se abre en su tarjeta.
    Objetivo(i64),
    /// Para elegir qué datos suyos enseña el widget: se abre ese panel en su tarjeta.
    ObjetivoEnWidget(i64),
    /// Para verlo: se abre en el calendario de los objetivos.
    Dia(Dia),
}

/// Estado común de la aplicación. Tauri guarda uno solo y lo presta a quien lo pide.
///
/// Un `Mutex` es un turno: solo un hilo puede usar lo que hay dentro en cada momento.
/// Ninguna función pide un turno mientras tiene otro, así que dos hilos no pueden
/// quedarse esperándose el uno al otro.
pub struct Estado {
    base: Mutex<Base>,
    /// Lo último que se ha enseñado de la sesión.
    vista: Mutex<Vista>,
    /// Por aquí se habla con el hilo de la sesión.
    mensajes: Sender<Mensaje>,
    guardar_programas: AtomicBool,
    guardar_webs: AtomicBool,
    /// En memoria, porque el hilo de la sesión las mira con cada tecla.
    preferencias: Mutex<Preferencias>,
    fallo_de_copia: Mutex<Option<String>>,
    /// La plantilla que se ha pedido editar desde el widget, hasta que la ventana la recoge.
    por_editar: Mutex<Option<Edicion>>,
    /// La recompensa de una ventana que aún se está abriendo, hasta que la recoge.
    por_celebrar: Mutex<Option<VistaRecompensa>>,
    copias_por_defecto: PathBuf,
}

impl Estado {
    /// Abre los datos de `carpeta` y los pone al día.
    ///
    /// Devuelve también el otro extremo del canal, para el hilo de la sesión.
    pub fn abrir(carpeta: &Path) -> Result<(Self, Receiver<Mensaje>), String> {
        let copias_por_defecto = carpeta.join("copias");
        let base = Base::abrir(&carpeta.join("datos.sqlite"), &copias_por_defecto)
            .map_err(|error| error.to_string())?;
        base.marcar_interrumpida()
            .map_err(|error| error.to_string())?;
        let guardar_programas = base
            .ajuste(GUARDAR_PROGRAMAS)
            .map_err(|error| error.to_string())?;
        let guardar_webs = base
            .ajuste(GUARDAR_WEBS)
            .map_err(|error| error.to_string())?;
        let preferencias = base.preferencias().map_err(|error| error.to_string())?;

        let (mensajes, recibidos) = channel();
        let estado = Self {
            base: Mutex::new(base),
            vista: Mutex::new(Vista::default()),
            mensajes,
            guardar_programas: AtomicBool::new(guardar_programas.as_deref() != Some("0")),
            guardar_webs: AtomicBool::new(guardar_webs.as_deref() == Some("1")),
            preferencias: Mutex::new(preferencias),
            fallo_de_copia: Mutex::new(None),
            por_editar: Mutex::new(None),
            por_celebrar: Mutex::new(None),
            copias_por_defecto,
        };
        Ok((estado, recibidos))
    }

    /// Hace algo con la base de datos y convierte su error en texto para la interfaz.
    pub fn con_base<T>(
        &self,
        accion: impl FnOnce(&mut Base) -> datos::Resultado<T>,
    ) -> Result<T, String> {
        accion(&mut turno(&self.base)).map_err(|error| error.to_string())
    }

    // --- Lo que se quiere editar ---

    /// La deja apuntada: la ventana principal puede tardar en abrirse.
    pub fn pedir_edicion(&self, edicion: Edicion) {
        *turno(&self.por_editar) = Some(edicion);
    }

    /// La recoge, si hay alguna. Solo se puede recoger una vez.
    pub fn recoger_edicion(&self) -> Option<Edicion> {
        turno(&self.por_editar).take()
    }

    // --- Recompensa que espera a su ventana ---

    pub fn dejar_recompensa(&self, recompensa: VistaRecompensa) {
        *turno(&self.por_celebrar) = Some(recompensa);
    }

    /// La recoge la ventana que se llama así, si es la suya. Solo se puede recoger una vez.
    pub fn recoger_recompensa(&self, ventana: &str) -> Option<VistaRecompensa> {
        turno(&self.por_celebrar).take_if(|recompensa| recompensa.ventana.texto() == ventana)
    }

    pub fn olvidar_recompensa(&self) {
        *turno(&self.por_celebrar) = None;
    }

    // --- Sesión ---

    /// Pide algo al hilo de la sesión y espera a que lo haga.
    pub fn encargar(&self, encargo: Encargo) -> Result<Respuesta, String> {
        let (respuesta, espera) = channel();
        self.mensajes
            .send(Mensaje::Encargo(Box::new(encargo), respuesta))
            .map_err(|_| textos::SESION_PARADA.to_string())?;
        espera
            .recv()
            .map_err(|_| textos::SESION_PARADA.to_string())?
    }

    /// Una copia del canal, para que la escucha envíe por él sus avisos.
    pub fn canal(&self) -> Sender<Mensaje> {
        self.mensajes.clone()
    }

    /// Dice a la sesión que el widget puede haber pasado delante. No espera.
    ///
    /// El widget cuelga del escritorio, y por eso la primera vez que se pulsa Windows cree
    /// que ya estaba activo y no avisa a nadie: ni a la escucha ni a la ventana.
    pub fn widget_delante(&self) {
        // Falla solo si la sesión ya se ha cerrado, y entonces no hay nada que mirar.
        let _ = self.mensajes.send(Mensaje::WidgetDelante);
    }

    /// Lo último que se ha enseñado de la sesión.
    pub fn vista(&self) -> Vista {
        turno(&self.vista).clone()
    }

    pub fn guardar_vista(&self, vista: Vista) {
        *turno(&self.vista) = vista;
    }

    /// Falla si hay una sesión sin finalizar. Para los cambios que la dejarían a medias.
    pub fn exigir_sin_sesion(&self) -> Result<(), String> {
        if turno(&self.vista).situacion != Situacion::Ninguna {
            return Err(textos::HAY_SESION.into());
        }
        Ok(())
    }

    // --- Nombres de los programas y webs ---

    /// Si se guarda a qué programa se sale.
    pub fn guarda_programas(&self) -> bool {
        self.guardar_programas.load(Ordering::Relaxed)
    }

    pub fn cambiar_guardar_programas(&self, guardar: bool) -> Result<(), String> {
        let valor = if guardar { "1" } else { "0" };
        self.con_base(|base| base.guardar_ajuste(GUARDAR_PROGRAMAS, valor))?;
        self.guardar_programas.store(guardar, Ordering::Relaxed);
        self.avisar_de_las_webs();
        Ok(())
    }

    /// Si de los navegadores se guarda la web. Sin el nombre del programa, tampoco.
    pub fn guarda_webs(&self) -> bool {
        self.guarda_programas() && self.guardar_webs.load(Ordering::Relaxed)
    }

    pub fn cambiar_guardar_webs(&self, guardar: bool) -> Result<(), String> {
        let valor = if guardar { "1" } else { "0" };
        self.con_base(|base| base.guardar_ajuste(GUARDAR_WEBS, valor))?;
        self.guardar_webs.store(guardar, Ordering::Relaxed);
        self.avisar_de_las_webs();
        Ok(())
    }

    /// Si hay una sesión abierta, que empiece o deje de mirarlas en este momento.
    fn avisar_de_las_webs(&self) {
        // Falla solo si la sesión ya se ha cerrado, y entonces no hay nada que mirar.
        let _ = self.mensajes.send(Mensaje::WebsCambiadas);
    }

    // --- Preferencias ---

    pub fn preferencias(&self) -> Preferencias {
        turno(&self.preferencias).clone()
    }

    pub fn cambiar_preferencias(&self, nuevas: Preferencias) -> Result<(), String> {
        self.con_base(|base| base.guardar_preferencias(&nuevas))?;
        *turno(&self.preferencias) = nuevas;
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
    fn copia_diaria(&self) {
        let resultado = self
            .carpeta_copias()
            .and_then(|carpeta| self.con_base(|base| base.copia_diaria(&carpeta, ahora())));
        *turno(&self.fallo_de_copia) = resultado.err();
    }

    /// Lo que toca hacer de vez en cuando: la copia de hoy y vaciar lo caducado de la
    /// papelera. En ese orden, para que la copia aún lo tenga.
    pub fn mantenimiento(&self) {
        self.copia_diaria();
        let dias = self.preferencias().dias_papelera;
        if let Err(error) = self.con_base(|base| base.eliminar_caducados(dias, ahora())) {
            eprintln!("no se pudo vaciar lo caducado de la papelera: {error}");
        }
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
