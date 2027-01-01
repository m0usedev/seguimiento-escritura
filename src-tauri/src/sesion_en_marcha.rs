//! El hilo de la sesión. Es su único dueño: nadie más la toca.
//!
//! Recibe por un canal los avisos de la escucha (teclas, cambios de programa...) y los
//! encargos de la interfaz (iniciar, pausar...), y los atiende de uno en uno, en orden.
//! Entre medias duerme hasta el próximo mensaje o hasta lo próximo que toque hacer.

use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::thread;
use std::time::{Duration, Instant};

use datos::ajustes::Ventana;
use datos::aplicaciones::Papel;
use datos::logros::{Hito, Logro, TipoLogro};
use datos::plantillas::Opciones;
use datos::proyectos::Proyecto;
use datos::sesiones::Cierre;
use nucleo::{concentracion, Foco, Lugar, Meta, OrigenPausa, Recompensas, Reglas, Sesion};
use sistema::{Aviso, Escucha};
use tauri::{AppHandle, Emitter, Manager};

use crate::estado::{ahora, Estado};
use crate::vista::{Situacion, Vista, VistaPlantilla, VistaProyecto, VistaRecompensa};
use crate::{bandeja, noticia, textos, ventana_logros};

/// Nombre del aviso que recibe la interfaz cuando algo cambia.
const AVISO_SESION: &str = "sesion";

/// Nombre del aviso de que se ha cumplido la meta principal.
const AVISO_RECOMPENSA: &str = "recompensa";

/// Nombre del aviso de que se ha guardado lo escrito: los objetivos pueden haber avanzado.
const AVISO_GUARDADO: &str = "guardado";

/// Las cifras se envían a la interfaz una vez por segundo como mucho.
const ENTRE_AVISOS: Duration = Duration::from_secs(1);

/// Cada cuánto se guardan las palabras y la señal de que la sesión sigue viva.
const ENTRE_GUARDADOS: Duration = Duration::from_secs(10);

/// Lo que llega al hilo.
pub enum Mensaje {
    /// Algo que ha visto la escucha.
    Aviso(Aviso),
    /// Algo que pide la interfaz. La respuesta se envía por el canal que lo acompaña.
    /// `Box` lo guarda aparte, para que los avisos de cada tecla ocupen poco.
    Encargo(Box<Encargo>, Sender<Result<Respuesta, String>>),
    /// El widget puede haber pasado delante sin que Windows haya avisado.
    WidgetDelante,
    /// Se ha activado o desactivado guardar las webs del navegador.
    WebsCambiadas,
}

/// Lo que se le puede pedir a la sesión.
pub enum Encargo {
    /// Empezar con la plantilla y el proyecto elegidos.
    Iniciar,
    /// Empezar con lo que se ha rellenado a mano.
    IniciarAMano {
        proyecto: i64,
        opciones: Opciones,
    },
    /// Empezar con lo que queda hoy de un objetivo.
    IniciarObjetivo(i64),
    Pausar,
    /// Reanudar una pausa, continuar una interrumpida o reabrir la recién finalizada.
    Seguir,
    /// Finalizar y enseñar el resumen. De una interrumpida se pregunta antes la hora.
    AbrirResumen,
    /// Finalizar una interrumpida a la hora elegida.
    ConfirmarFin(i64),
    /// Cerrar el resumen, con lo que se ha rellenado en él si se quiere guardar.
    CerrarResumen(Option<Cierre>),
    /// Desenfocar los datos de la sesión abierta, o volver a enseñarlos.
    Ofuscar(bool),
    /// Enseñar o no los logros de la sesión abierta. Se guardan igual.
    MostrarLogros(bool),
    /// Volver a leer el proyecto y la plantilla, porque pueden haber cambiado.
    Refrescar,
    /// Guardarlo todo porque la aplicación se cierra.
    Cerrar,
}

/// Cómo ha ido un encargo.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Respuesta {
    Hecho,
    /// No se ha iniciado porque no hay ningún proyecto elegido.
    FaltaProyecto,
}

/// Una sesión en marcha o en pausa.
struct Abierta {
    numero: i64,
    sesion: Sesion,
    opciones: Opciones,
    reglas: Reglas,
    /// Vacía si se ha dejado de escuchar, por ejemplo al cerrar la aplicación.
    escucha: Option<Escucha>,
    recompensas: Recompensas,
    /// Los hitos a los que se ha llegado y aún no están guardados.
    hitos: Vec<Hito>,
    /// El último rato seguido que se ha celebrado, en minutos. Evita volver a apuntarlo.
    concentrado: i64,
    /// Se ha parado sola al cumplir la meta y espera a que se decida si seguir.
    cumplida: bool,
    /// Los datos se ven desenfocados. Se acaba al cumplir la meta principal o al finalizar.
    ofuscada: bool,
}

/// Lo que hay entre manos.
enum Fase {
    Ninguna,
    Abierta(Box<Abierta>),
    /// Quedó a medias al cerrarse la aplicación.
    Interrumpida {
        numero: i64,
        /// Si se está preguntando a qué hora terminó.
        resumen: bool,
    },
    /// Ya está finalizada en la base de datos y se está enseñando su resumen.
    Guardada {
        numero: i64,
    },
}

/// Lo que recuerda el hilo.
struct Hilo {
    aplicacion: AppHandle,
    fase: Fase,
    /// El proyecto y la plantilla de la sesión, o de la próxima si no hay.
    proyecto: Option<VistaProyecto>,
    plantilla: Option<VistaPlantilla>,
    /// Los que se pueden elegir.
    proyectos: Vec<VistaProyecto>,
    plantillas: Vec<VistaPlantilla>,

    /// Lo que se acaba de lograr y aún no se ha enseñado.
    logrados: Vec<Logro>,
    fallo_al_guardar: bool,
    ultimo_guardado: Instant,
    ultima_publicacion: Instant,
}

/// Arranca el hilo. Vive mientras la aplicación está abierta, casi siempre dormido.
pub fn arrancar(aplicacion: &AppHandle, mensajes: Receiver<Mensaje>) -> Result<(), String> {
    let mut hilo = Hilo {
        aplicacion: aplicacion.clone(),
        fase: Fase::Ninguna,
        proyecto: None,
        plantilla: None,
        proyectos: Vec::new(),
        plantillas: Vec::new(),
        logrados: Vec::new(),
        fallo_al_guardar: false,
        ultimo_guardado: Instant::now(),
        ultima_publicacion: Instant::now(),
    };
    if let Some(abierta) = hilo.estado().con_base(|base| base.sesion_abierta())? {
        hilo.fase = Fase::Interrumpida {
            numero: abierta.numero,
            resumen: false,
        };
    }
    hilo.releer()?;
    hilo.publicar();
    thread::spawn(move || hilo.atender(&mensajes));
    Ok(())
}

impl Hilo {
    fn estado(&self) -> tauri::State<'_, Estado> {
        self.aplicacion.state::<Estado>()
    }

    /// Atiende los mensajes hasta que se cierra la aplicación.
    fn atender(mut self, mensajes: &Receiver<Mensaje>) {
        loop {
            let mensaje = match self.espera() {
                Some(tiempo) => mensajes.recv_timeout(tiempo),
                None => mensajes.recv().map_err(|_| RecvTimeoutError::Disconnected),
            };
            match mensaje {
                Ok(Mensaje::Aviso(aviso)) => self.aplicar(aviso),
                Ok(Mensaje::Encargo(encargo, respuesta)) => {
                    let resultado = self.cumplir(*encargo);
                    let suena_algo = self.poner_al_dia();
                    self.publicar();
                    self.ensenar_logros(suena_algo);
                    // Falla si quien lo pidió ya no espera, que no es un problema.
                    let _ = respuesta.send(resultado);
                    continue;
                }
                Ok(Mensaje::WidgetDelante) => self.revisar_foco(),
                Ok(Mensaje::WebsCambiadas) => self.cambiar_webs(),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
            let suena_algo = self.poner_al_dia();
            self.publicar_si_toca();
            self.ensenar_logros(suena_algo);
        }
    }

    /// Cuánto se puede dormir. `None` si no hay nada previsto.
    fn espera(&self) -> Option<Duration> {
        let Fase::Abierta(abierta) = &self.fase else {
            return None;
        };
        let sesion = &abierta.sesion;
        let guardado = (sesion.corre() || hay_pendientes(abierta))
            .then(|| ENTRE_GUARDADOS.saturating_sub(self.ultimo_guardado.elapsed()));
        let revision = sesion
            .proximo_aviso(ahora())
            .map(|segundos| Duration::from_secs(segundos as u64));
        let publicacion = (self.vista() != self.estado().vista())
            .then(|| ENTRE_AVISOS.saturating_sub(self.ultima_publicacion.elapsed()));
        // `flatten` se salta los que no hay y `min` se queda con el más cercano.
        [guardado, revision, publicacion]
            .into_iter()
            .flatten()
            .min()
    }

    // --- Avisos de la escucha ---

    fn aplicar(&mut self, aviso: Aviso) {
        let guarda_programas = self.estado().guarda_programas();
        let guarda_webs = self.estado().guarda_webs();
        let Fase::Abierta(abierta) = &mut self.fase else {
            return;
        };
        // Al dejar de escuchar puede quedar algún aviso en la cola. Ya no vale: podría
        // reanudar una sesión que se acaba de pausar.
        if abierta.escucha.is_none() {
            return;
        }
        let sesion = &mut abierta.sesion;
        match aviso {
            Aviso::Lugar(lugar) => {
                let mut lugar = sin_nombre_si_toca(lugar, guarda_programas);
                // Puede llegar un aviso de justo antes de desactivarlo.
                lugar.web = lugar.web.filter(|_| guarda_webs);
                sesion.cambiar_lugar(lugar, ahora());
            }
            Aviso::Suspension => sesion.suspender(ahora()),
            Aviso::Tecla(clase) => sesion.pulsar(clase, ahora()),
            Aviso::Pegado(texto) => sesion.pegar(texto, ahora()),
        }
    }

    /// Pide a la escucha, si la hay, que mire qué está delante. Contestará con un aviso.
    fn revisar_foco(&self) {
        let Fase::Abierta(abierta) = &self.fase else {
            return;
        };
        if let Some(Err(error)) = abierta.escucha.as_ref().map(Escucha::revisar_foco) {
            eprintln!("{error}");
        }
    }

    /// Dice a la escucha, si la hay, que empiece o deje de mirar las webs.
    fn cambiar_webs(&self) {
        let Fase::Abierta(abierta) = &self.fase else {
            return;
        };
        let mirar = self.estado().guarda_webs();
        if let Some(Err(error)) = abierta
            .escucha
            .as_ref()
            .map(|escucha| escucha.mirar_webs(mirar))
        {
            eprintln!("{error}");
        }
    }

    /// Revisa el tiempo, hace sonar las alarmas, celebra, guarda y ajusta la escucha. Dice si
    /// ya suena algo por la meta principal o por una alarma.
    fn poner_al_dia(&mut self) -> bool {
        let preferencias = self.estado().preferencias();
        let Fase::Abierta(abierta) = &mut self.fase else {
            return false;
        };
        abierta.sesion.avanzar(ahora());
        let mut alarmas = abierta.sesion.tomar_alarmas();
        // Solo la meta que manda da la sesión por cumplida. La otra, como mucho, suena.
        let principal = abierta.sesion.metas().principal();
        let cumplida = principal.is_some_and(|meta| alarmas.contains(&meta));
        let interrumpe = cumplida && abierta.opciones.interrumpir;
        if cumplida {
            // Ya no hay nada que distraiga: se ve lo conseguido.
            abierta.ofuscada = false;
        }
        if interrumpe {
            abierta.sesion.pausar(ahora());
            abierta.cumplida = true;
            // Al pausar se cuenta la palabra a medias, que puede cumplir la otra meta.
            alarmas.extend(abierta.sesion.tomar_alarmas());
        }
        let ha_sonado = !preferencias.silencio && tocar_alarmas(&abierta.opciones, &alarmas);
        let avance = abierta.sesion.cifras().avance();
        let cada = abierta
            .opciones
            .palabras_por_hito
            .unwrap_or(preferencias.palabras_por_hito);
        let hito = abierta.recompensas.revisar(avance, cada);
        let hito = hito.map(|numero| Hito {
            palabras: numero * cada,
            momento: ahora(),
        });
        abierta.hitos.extend(hito);
        let proyecto = self.proyecto.as_ref().map_or("", |uno| &uno.nombre);
        let otras = alarmas
            .iter()
            .filter(|meta| Some(**meta) != principal)
            .filter_map(|meta| valor_de_meta(&abierta.opciones, *meta));
        let suyos = hito
            .map(|hito| (TipoLogro::Hito, hito.palabras))
            .into_iter()
            .chain(otras)
            .map(|(tipo, valor)| Logro {
                tipo,
                valor: valor as f64,
                momento: ahora(),
                sesion: abierta.numero,
                proyecto: proyecto.to_string(),
                objetivo: None,
            });
        self.logrados.extend(suyos);
        if !abierta.sesion.admite_teclado() {
            soltar_teclado(abierta);
        }

        // Lo que ocurre se guarda al momento. Si ha fallado, se espera al siguiente turno.
        let hechos = !abierta.sesion.hechos_pendientes().is_empty() || !abierta.hitos.is_empty();
        let turno = self.ultimo_guardado.elapsed() >= ENTRE_GUARDADOS
            && (abierta.sesion.corre() || hay_pendientes(abierta));
        if (hechos && !self.fallo_al_guardar) || turno {
            if let Err(error) = self.guardar() {
                eprintln!("no se pudo guardar la sesión: {error}");
            }
        }

        if cumplida {
            let ventana = if interrumpe {
                noticia::ventana(&self.aplicacion)
            } else {
                Ventana::Widget
            };
            let aviso = VistaRecompensa {
                en_silencio: ha_sonado,
                ventana,
            };
            // Una ventana que todavía hay que abrir no oiría el aviso: lo recoge al cargar.
            let por_abrir = interrumpe && !noticia::esta_abierta(&self.aplicacion, ventana);
            if por_abrir {
                self.estado().dejar_recompensa(aviso);
            }
            // Primero la cifra nueva: lo que se celebra ya tiene que estar a la vista.
            self.publicar();
            if !por_abrir {
                let _ = self.aplicacion.emit(AVISO_RECOMPENSA, aviso);
            }
        }
        ha_sonado || cumplida
    }

    /// Enseña lo que se acaba de lograr, si los ajustes y la sesión lo permiten. Varios a la vez
    /// suenan una sola vez, y ninguna si ya suena algo.
    fn ensenar_logros(&mut self, suena_algo: bool) {
        // `take` se los lleva y deja la lista vacía: se enseñen o no, no se vuelve a mirar.
        let mut logros = std::mem::take(&mut self.logrados);
        if logros.is_empty() {
            return;
        }
        let preferencias = self.estado().preferencias();
        logros.retain(|logro| preferencias.ensena(logro.tipo));
        let Some(primero) = logros.first() else {
            return;
        };
        let (salen, suenan) = match self
            .estado()
            .con_base(|base| base.avisos_de_logros(primero.sesion))
        {
            Ok(avisos) => avisos,
            Err(error) => {
                eprintln!("no se pudieron enseñar los logros: {error}");
                return;
            }
        };
        if salen {
            let sin_cifras = matches!(&self.fase, Fase::Abierta(abierta) if abierta.ofuscada);
            ventana_logros::ensenar(&self.aplicacion, logros, suenan && !suena_algo, sin_cifras);
        }
    }

    /// Guarda lo pendiente, la señal de vida y los logros. Si falla, sigue en memoria.
    fn guardar(&mut self) -> Result<(), String> {
        self.ultimo_guardado = Instant::now();
        let estado = self.aplicacion.state::<Estado>();
        let Fase::Abierta(abierta) = &mut self.fase else {
            return Ok(());
        };
        let (numero, sesion, hitos) = (abierta.numero, &mut abierta.sesion, &mut abierta.hitos);
        let palabras = sesion.palabras_pendientes();
        // Un logro es de cuando se escribió, no de cuando se guarda.
        let momento = palabras.last().map_or_else(ahora, |lote| lote.momento);
        let resultado = estado.con_base(|base| {
            base.con_logros(numero, momento, |base| {
                // Primero los hitos: si lo demás falla, repetirlos no los duplica.
                base.apuntar_hitos(numero, hitos)?;
                base.guardar_avance(numero, palabras, sesion.hechos_pendientes(), ahora())
            })
        });
        if let Ok(logrados) = &resultado {
            sesion.dar_por_guardado();
            hitos.clear();
            self.logrados.extend_from_slice(logrados);
            let _ = self.aplicacion.emit(AVISO_GUARDADO, ());

            // Cuánto se lleva sin salir ni pausar. Se mira al guardar, para no necesitar un reloj.
            let minutos = sesion.minutos_seguidos(ahora()).unwrap_or(0);
            let celebra = concentracion(minutos).filter(|meta| *meta > abierta.concentrado);
            if let Some(meta) = celebra {
                match estado.con_base(|base| base.apuntar_concentracion(numero, meta, ahora())) {
                    Ok(logro) => {
                        abierta.concentrado = meta;
                        self.logrados.extend(logro);
                    }
                    // Se volverá a intentar en el siguiente guardado.
                    Err(error) => eprintln!("no se pudo apuntar la concentración: {error}"),
                }
            }
        }
        self.fallo_al_guardar = resultado.is_err();
        resultado.map(|_| ())
    }

    // --- Encargos de la interfaz ---

    fn cumplir(&mut self, encargo: Encargo) -> Result<Respuesta, String> {
        match encargo {
            Encargo::Iniciar => return self.iniciar_con_plantilla(),
            Encargo::IniciarAMano { proyecto, opciones } => {
                self.iniciar(proyecto, None, opciones)?;
            }
            Encargo::IniciarObjetivo(id) => return self.iniciar_con_objetivo(id),
            Encargo::Pausar => {
                if let Fase::Abierta(abierta) = &mut self.fase {
                    abierta.sesion.pausar(ahora());
                }
            }
            Encargo::Seguir => self.seguir()?,
            Encargo::AbrirResumen => self.abrir_resumen()?,
            Encargo::ConfirmarFin(fin) => {
                if let Fase::Interrumpida { numero, .. } = self.fase {
                    self.finalizar(numero, fin)?;
                }
            }
            Encargo::CerrarResumen(cierre) => self.cerrar_resumen(cierre)?,
            Encargo::Ofuscar(ofuscar) => {
                if let Fase::Abierta(abierta) = &mut self.fase {
                    abierta.ofuscada = ofuscar;
                }
            }
            Encargo::MostrarLogros(mostrar) => self.mostrar_logros(mostrar)?,
            Encargo::Refrescar => self.releer()?,
            Encargo::Cerrar => self.cerrar()?,
        }
        Ok(Respuesta::Hecho)
    }

    /// Empieza con la última plantilla usada o, si no hay, con las opciones normales.
    fn iniciar_con_plantilla(&mut self) -> Result<Respuesta, String> {
        let (proyecto, plantilla, opciones) = self.estado().con_base(|base| {
            let actual = base.plantilla_actual()?;
            let plantilla = base
                .plantillas()?
                .into_iter()
                .find(|plantilla| Some(plantilla.id) == actual);
            let proyecto = base.proyecto_actual()?;
            let opciones = match plantilla {
                Some(plantilla) => plantilla.ficha.opciones,
                None => {
                    let todas = base.aplicaciones()?;
                    Opciones::por_defecto(todas.iter().map(|aplicacion| aplicacion.id).collect())
                }
            };
            Ok((proyecto, actual, opciones))
        })?;
        let Some(proyecto) = proyecto else {
            return Ok(Respuesta::FaltaProyecto);
        };
        self.iniciar(proyecto, plantilla, opciones)?;
        Ok(Respuesta::Hecho)
    }

    /// Empieza con lo que queda hoy de un objetivo.
    fn iniciar_con_objetivo(&mut self, id: i64) -> Result<Respuesta, String> {
        let inicio = self
            .estado()
            .con_base(|base| base.inicio_de_objetivo(id, ahora()))?;
        let Some(inicio) = inicio else {
            return Ok(Respuesta::FaltaProyecto);
        };
        let plantilla = inicio.plantilla;
        self.iniciar(inicio.proyecto, plantilla, inicio.opciones)?;
        // El proyecto ya queda elegido al iniciar. Su plantilla, también para la siguiente.
        self.estado()
            .con_base(|base| base.recordar_plantilla_usada(plantilla))?;
        self.releer()?;
        Ok(Respuesta::Hecho)
    }

    /// Empieza una sesión. Si ya hay una, no hace nada. Un resumen abierto se cierra: su
    /// sesión ya está guardada.
    fn iniciar(
        &mut self,
        proyecto: i64,
        plantilla: Option<i64>,
        opciones: Opciones,
    ) -> Result<(), String> {
        if !matches!(self.fase, Fase::Ninguna | Fase::Guardada { .. }) {
            return Ok(());
        }
        self.estado().mantenimiento();
        let reglas = self.preparar_reglas(&opciones)?;

        // La escucha arranca antes de apuntar la sesión: si falla, no queda nada escrito.
        // Sus avisos esperan en el canal hasta que termine este encargo.
        let escucha = self.escuchar(&reglas)?;
        let momento = ahora();
        let guardada = self.estado().con_base(|base| {
            let numero = base.iniciar_sesion(proyecto, plantilla, &opciones, momento)?;
            // Si se ha empezado a mano con otro proyecto, vale ese también para la siguiente.
            base.elegir_proyecto(proyecto)?;
            Ok(numero)
        });
        let numero = match guardada {
            Ok(numero) => numero,
            Err(error) => {
                let _ = escucha.detener();
                return Err(error);
            }
        };
        self.fase = Fase::Abierta(Box::new(Abierta {
            numero,
            ofuscada: opciones.ofuscar,
            sesion: Sesion::iniciar(opciones.condiciones(), opciones.metas(), momento),
            opciones,
            reglas,
            escucha: Some(escucha),
            recompensas: Recompensas::desde(0),
            hitos: Vec::new(),
            concentrado: 0,
            cumplida: false,
        }));
        self.ultimo_guardado = Instant::now();
        self.releer()
    }

    /// Reanuda una pausa, continúa una interrumpida o reabre la recién finalizada.
    fn seguir(&mut self) -> Result<(), String> {
        let abierta = match &mut self.fase {
            Fase::Ninguna => return Ok(()),
            Fase::Interrumpida { numero, .. } => {
                let numero = *numero;
                return self.continuar(numero, OrigenPausa::Cierre);
            }
            Fase::Guardada { numero } => {
                let numero = *numero;
                self.estado().con_base(|base| base.reabrir_sesion(numero))?;
                // Ya no está finalizada. Si lo que sigue falla, se podrá volver a intentar.
                self.fase = Fase::Interrumpida {
                    numero,
                    resumen: false,
                };
                return self.continuar(numero, OrigenPausa::Manual);
            }
            Fase::Abierta(abierta) => abierta,
        };
        if abierta.sesion.corre() {
            return Ok(());
        }
        // Se escucha de nuevo desde cero, para saber qué hay delante en este momento.
        dejar_de_escuchar(abierta);
        let reglas = abierta.reglas.clone();
        let escucha = self.escuchar(&reglas)?;
        if let Fase::Abierta(abierta) = &mut self.fase {
            abierta.escucha = Some(escucha);
            abierta.cumplida = false;
            abierta.sesion.reanudar(ahora());
        }
        Ok(())
    }

    /// Continúa una sesión que quedó a medias, con el tiempo y las palabras que tenía.
    /// `origen` dice por qué ha estado parada desde su última señal.
    fn continuar(&mut self, numero: i64, origen: OrigenPausa) -> Result<(), String> {
        let momento = ahora();
        let Some(guardada) = self.estado().con_base(|base| base.sesion_abierta())? else {
            self.fase = Fase::Ninguna;
            return self.releer();
        };
        let reglas = self.preparar_reglas(&guardada.opciones)?;
        let escucha = self.escuchar(&reglas)?;

        // Al continuarla, el tiempo que ha estado cerrada se suma a sus pausas.
        let continuada = self.estado().con_base(|base| {
            base.continuar_sesion(numero, origen, momento)?;
            base.sesion_abierta()
        });
        let continuada = match continuada {
            Ok(Some(continuada)) => continuada,
            otro => {
                let _ = escucha.detener();
                return Err(otro.err().unwrap_or_else(|| textos::SESION_PARADA.into()));
            }
        };
        let opciones = continuada.opciones;
        self.fase = Fase::Abierta(Box::new(Abierta {
            numero,
            // Lo que ya llevaba no se celebra otra vez.
            recompensas: Recompensas::desde(continuada.anterior.cifras.avance()),
            hitos: Vec::new(),
            concentrado: 0,
            cumplida: false,
            ofuscada: opciones.ofuscar && !continuada.metas.cumplida(),
            sesion: Sesion::continuar(
                opciones.condiciones(),
                continuada.metas,
                continuada.anterior,
                momento,
            ),
            opciones,
            reglas,
            escucha: Some(escucha),
        }));
        self.ultimo_guardado = Instant::now();
        self.releer()
    }

    /// Enseña o no los logros de la sesión abierta. Se guarda en ella, para que siga igual si
    /// se cierra la aplicación y se continúa después.
    fn mostrar_logros(&mut self, mostrar: bool) -> Result<(), String> {
        let estado = self.aplicacion.state::<Estado>();
        let Fase::Abierta(abierta) = &mut self.fase else {
            return Ok(());
        };
        estado.con_base(|base| base.mostrar_logros(abierta.numero, mostrar))?;
        abierta.opciones.logros = mostrar;
        Ok(())
    }

    /// Para el tiempo y finaliza la sesión en el acto, para enseñar después el resumen.
    ///
    /// De una interrumpida no se sabe cuándo terminó: solo se pasa a preguntarlo.
    fn abrir_resumen(&mut self) -> Result<(), String> {
        let fin = ahora();
        let numero = match &mut self.fase {
            Fase::Ninguna | Fase::Guardada { .. } => return Ok(()),
            Fase::Interrumpida { resumen, .. } => {
                *resumen = true;
                return Ok(());
            }
            Fase::Abierta(abierta) => {
                abierta.sesion.pausar(fin);
                dejar_de_escuchar(abierta);
                abierta.numero
            }
        };
        self.guardar()?;
        self.finalizar(numero, fin)
    }

    /// Finaliza la sesión. Lo que ya se hubiera rellenado en ella se conserva.
    fn finalizar(&mut self, numero: i64, fin: i64) -> Result<(), String> {
        let logrados = self.estado().con_base(|base| {
            let ficha = base.ficha_sesion(numero)?;
            let cierre = Cierre {
                nota: ficha.nota.unwrap_or_default(),
                etiquetas: ficha.etiquetas,
                campos: ficha.campos,
                total: None,
            };
            // Aquí se completan los objetivos que cuentan sesiones.
            base.con_logros(numero, fin, |base| {
                base.finalizar_sesion(numero, fin, &cierre, ahora())
            })
        })?;
        self.logrados.extend(logrados);
        // La sesión ya está finalizada: un fallo aquí no puede impedir que se vea su resumen.
        match self
            .estado()
            .con_base(|base| base.rematar_logros(numero, fin))
        {
            Ok(ritmo) => self.logrados.extend(ritmo),
            Err(error) => eprintln!("no se pudo mirar el ritmo de la sesión: {error}"),
        }
        self.fase = Fase::Guardada { numero };
        self.estado().mantenimiento();
        Ok(())
    }

    /// Cierra el resumen. Si trae algo relleno, antes lo añade a la sesión.
    fn cerrar_resumen(&mut self, cierre: Option<Cierre>) -> Result<(), String> {
        match &mut self.fase {
            // No se ha elegido la hora: sigue interrumpida.
            Fase::Interrumpida { resumen, .. } => {
                *resumen = false;
                Ok(())
            }
            Fase::Guardada { numero } => {
                let numero = *numero;
                if let Some(cierre) = cierre {
                    let logrados = self.estado().con_base(|base| {
                        let ficha = base.ficha_sesion(numero)?;
                        // Y aquí, los de un campo propio, que se rellena en el resumen.
                        base.con_logros(numero, ficha.fin, |base| {
                            base.editar_sesion(numero, ficha.proyecto_id, &cierre)
                        })
                    })?;
                    self.logrados.extend(logrados);
                }
                self.fase = Fase::Ninguna;
                self.releer()
            }
            Fase::Ninguna | Fase::Abierta(_) => Ok(()),
        }
    }

    /// Lo deja todo guardado antes de cerrar la aplicación.
    ///
    /// La sesión no se finaliza: al volver a abrir aparece como interrumpida.
    fn cerrar(&mut self) -> Result<(), String> {
        if let Fase::Abierta(abierta) = &mut self.fase {
            dejar_de_escuchar(abierta);
            abierta.sesion.cerrar_palabra(ahora());
        }
        let resultado = self.guardar();
        // Quedan guardados, pero ya no es momento de abrir otra ventana.
        self.logrados.clear();
        resultado
    }

    // --- Ayudas ---

    /// Empieza a escuchar y manda los avisos a este mismo hilo.
    fn escuchar(&self, reglas: &Reglas) -> Result<Escucha, String> {
        let canal = self.estado().canal();
        let con_webs = self.estado().guarda_webs();
        Escucha::iniciar(reglas.clone(), con_webs, move |aviso| {
            let _ = canal.send(Mensaje::Aviso(aviso));
        })
    }

    /// Las aplicaciones de la sesión, separadas por papel.
    fn preparar_reglas(&self, opciones: &Opciones) -> Result<Reglas, String> {
        let (escritura, apoyo): (Vec<_>, Vec<_>) = self
            .estado()
            .con_base(|base| base.aplicaciones())?
            .into_iter()
            .filter(|aplicacion| opciones.aplicaciones.contains(&aplicacion.id))
            .partition(|aplicacion| aplicacion.papel == Papel::Escritura);
        let parejas = |lista: Vec<datos::aplicaciones::Aplicacion>| {
            lista
                .into_iter()
                .map(|aplicacion| (aplicacion.id, aplicacion.ejecutable))
                .collect()
        };
        Ok(Reglas::nuevas(parejas(escritura), parejas(apoyo)))
    }

    /// Vuelve a leer el proyecto y la plantilla que se enseñan.
    fn releer(&mut self) -> Result<(), String> {
        let en_resumen = match self.fase {
            Fase::Guardada { numero } => Some(numero),
            _ => None,
        };
        let (proyecto, proyectos, actual, plantillas) = self.estado().con_base(|base| {
            let actual = base.plantilla_actual()?;
            let plantillas = base.plantillas()?;
            // Con una sesión abierta o en el resumen manda su proyecto, no el elegido.
            let de_sesion = match en_resumen {
                Some(numero) => Some(base.ficha_sesion(numero)?.proyecto_id),
                None => base.sesion_abierta()?.map(|sesion| sesion.proyecto),
            };
            let proyecto = match de_sesion {
                Some(proyecto) => Some(proyecto),
                None => base.proyecto_actual()?,
            };
            Ok((proyecto, base.proyectos()?, actual, plantillas))
        })?;
        // El de la sesión puede estar archivado, así que se busca entre todos.
        self.proyecto = proyectos
            .iter()
            .find(|candidato| Some(candidato.id) == proyecto)
            .map(vista_proyecto);
        self.proyectos = proyectos
            .iter()
            .filter(|candidato| !candidato.archivado)
            .map(vista_proyecto)
            .collect();
        self.plantillas = plantillas
            .into_iter()
            // Las que se pueden usar ahora: ni las generales ni las de otros proyectos.
            .filter(|una| una.ficha.proyecto_id.is_some() && una.ficha.proyecto_id == proyecto)
            .map(|plantilla| VistaPlantilla {
                id: plantilla.id,
                nombre: plantilla.ficha.nombre,
            })
            .collect();
        self.plantilla = self
            .plantillas
            .iter()
            .find(|plantilla| Some(plantilla.id) == actual)
            .cloned();
        Ok(())
    }

    // --- Lo que se ve ---

    fn vista(&self) -> Vista {
        let comun = Vista {
            proyecto: self.proyecto.clone(),
            plantilla: self.plantilla.clone(),
            fallo_al_guardar: self.fallo_al_guardar,
            ..Vista::default()
        };
        match &self.fase {
            Fase::Ninguna => Vista {
                proyectos: self.proyectos.clone(),
                plantillas: self.plantillas.clone(),
                ..comun
            },
            Fase::Interrumpida { numero, resumen } => Vista {
                situacion: if *resumen {
                    Situacion::Resumen
                } else {
                    Situacion::Interrumpida
                },
                ..self.vista_guardada(*numero, true, comun)
            },
            Fase::Guardada { numero } => Vista {
                situacion: Situacion::Resumen,
                ..self.vista_guardada(*numero, false, comun)
            },
            Fase::Abierta(abierta) => vista_abierta(abierta, comun),
        }
    }

    /// Una sesión que solo está en la base de datos, interrumpida o en el resumen. No
    /// cambia, así que se lee una vez y después se repite lo que ya se enseñó.
    fn vista_guardada(&self, numero: i64, fin_editable: bool, comun: Vista) -> Vista {
        let anterior = self.estado().vista();
        let ya_leida = anterior.numero == Some(numero)
            && anterior.fin.is_some()
            && anterior.fin_editable == fin_editable;
        if ya_leida {
            return Vista {
                proyecto: comun.proyecto,
                plantilla: comun.plantilla,
                ..anterior
            };
        }
        // Con la ficha se lee si salían sus logros: si no, el resumen los enseña a la vista.
        let leida = self.estado().con_base(|base| {
            let (salen, _) = base.avisos_de_logros(numero)?;
            Ok((base.ficha_sesion(numero)?, salen))
        });
        match leida {
            Ok((ficha, logros)) => Vista {
                numero: Some(numero),
                trabajado_s: ficha.trabajado_s,
                escritas: ficha.escritas as u32,
                borradas: ficha.borradas as u32,
                avance: ficha.avance,
                meta_minutos: ficha.meta_minutos,
                meta_palabras: ficha.meta_palabras,
                meta_principal: ficha.meta_principal,
                fin: Some(ficha.fin),
                fin_editable,
                logros,
                ..comun
            },
            Err(error) => {
                eprintln!("no se pudo leer la sesión: {error}");
                Vista {
                    numero: Some(numero),
                    ..comun
                }
            }
        }
    }

    /// Publica si algo ha cambiado: las cifras esperan su turno; lo demás, al momento.
    fn publicar_si_toca(&mut self) {
        let vista = self.vista();
        let publicada = self.estado().vista();
        if vista == publicada {
            return;
        }
        let solo_cifras = Vista {
            escritas: publicada.escritas,
            borradas: publicada.borradas,
            avance: publicada.avance,
            ..vista
        } == publicada;
        if !solo_cifras || self.ultima_publicacion.elapsed() >= ENTRE_AVISOS {
            self.publicar();
        }
    }

    /// Envía el estado a la interfaz y a la bandeja.
    fn publicar(&mut self) {
        let vista = self.vista();
        let llamaba = self.estado().vista().cumplida;
        self.ultima_publicacion = Instant::now();
        self.estado().guardar_vista(vista.clone());
        // Falla si no hay ninguna ventana abierta, que no es un problema.
        let _ = self.aplicacion.emit(AVISO_SESION, &vista);
        if vista.cumplida && !llamaba {
            noticia::dar(&self.aplicacion);
        } else if llamaba && !vista.cumplida {
            noticia::retirar(&self.aplicacion);
        }
        bandeja::mostrar_si_cuenta(&self.aplicacion, vista.contando);
    }
}

fn vista_abierta(abierta: &Abierta, comun: Vista) -> Vista {
    let sesion = &abierta.sesion;
    let momento = ahora();
    let cifras = sesion.cifras();
    let trabajado = sesion.trabajado(momento);
    let situacion = if sesion.corre() {
        Situacion::Activa
    } else {
        Situacion::EnPausa
    };
    Vista {
        situacion,
        numero: Some(abierta.numero),
        contando: sesion.contando(),
        corre_desde: sesion.corre().then(|| momento - trabajado),
        trabajado_s: if sesion.corre() { 0 } else { trabajado },
        escritas: cifras.escritas,
        borradas: cifras.borradas,
        avance: cifras.avance(),
        meta_minutos: abierta.opciones.meta_minutos,
        meta_palabras: abierta.opciones.meta_palabras,
        meta_principal: abierta.opciones.meta_principal,
        cumplida: abierta.cumplida,
        ofuscada: abierta.ofuscada,
        logros: abierta.opciones.logros,
        pausa: sesion.pausa().map(|pausa| match pausa.origen {
            OrigenPausa::Manual | OrigenPausa::Cierre => "manual",
            OrigenPausa::Salida => "salida",
            OrigenPausa::Suspension => "suspension",
        }),
        salido_a: sesion
            .pausa()
            .and_then(|_| sesion.salido_a().map(str::to_string)),
        ..comun
    }
}

fn hay_pendientes(abierta: &Abierta) -> bool {
    let sesion = &abierta.sesion;
    !sesion.palabras_pendientes().is_empty()
        || !sesion.hechos_pendientes().is_empty()
        || !abierta.hitos.is_empty()
}

/// Quita el nombre de los programas de fuera si el usuario no quiere guardarlo.
fn sin_nombre_si_toca(mut lugar: Lugar, guardar: bool) -> Lugar {
    // El bloqueo del equipo y esta aplicación no dicen nada del usuario.
    let inocente = matches!(lugar.foco, Foco::Bloqueo | Foco::Propio);
    if !guardar && !inocente && lugar.foco.aplicacion().is_none() {
        lugar.programa = None;
    }
    lugar
}

/// La meta que se ha puesto en la sesión, como un logro: qué es y cuánto.
fn valor_de_meta(opciones: &Opciones, meta: Meta) -> Option<(TipoLogro, i64)> {
    match meta {
        Meta::Tiempo => Some((TipoLogro::MetaTiempo, opciones.meta_minutos?)),
        Meta::Palabras => Some((TipoLogro::MetaPalabras, opciones.meta_palabras?)),
    }
}

/// Hace sonar la alarma de cada meta alcanzada que la tenga activada, y dice si ha sonado
/// alguna.
fn tocar_alarmas(opciones: &Opciones, metas: &[Meta]) -> bool {
    let mut ha_sonado = false;
    for meta in metas {
        let (suena, sonido) = match meta {
            Meta::Tiempo => (opciones.alarma_tiempo, &opciones.sonido),
            Meta::Palabras => (opciones.alarma_palabras, &opciones.sonido_palabras),
        };
        if suena {
            sistema::tocar(sonido.as_deref(), opciones.volumen as u8);
            ha_sonado = true;
        }
    }
    ha_sonado
}

/// Desconecta el teclado, pero sigue mirando qué programa está delante.
fn soltar_teclado(abierta: &Abierta) {
    if let Some(escucha) = &abierta.escucha {
        if let Err(error) = escucha.soltar_teclado() {
            eprintln!("{error}");
        }
    }
}

/// Desconecta el teclado y el foco, si estaban conectados.
fn dejar_de_escuchar(abierta: &mut Abierta) {
    if let Some(escucha) = abierta.escucha.take() {
        if let Err(error) = escucha.detener() {
            eprintln!("{error}");
        }
    }
}

/// Un proyecto, con lo que se enseña de él en el widget.
fn vista_proyecto(proyecto: &Proyecto) -> VistaProyecto {
    VistaProyecto {
        id: proyecto.id,
        nombre: proyecto.nombre.clone(),
        color: proyecto.color.clone(),
    }
}
