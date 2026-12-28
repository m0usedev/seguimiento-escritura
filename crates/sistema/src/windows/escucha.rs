//! El hilo que escucha el foco, el teclado y el estado del equipo.
//!
//! Solo existe mientras hay una sesión abierta. En una pausa a mano se queda con el foco,
//! para saber en qué se va el tiempo, pero sin el teclado.
//!
//! Un hilo es una parte del programa que corre a la vez que el resto. Este pasa casi
//! todo el tiempo dormido: `GetMessageW` lo despierta cuando Windows tiene un aviso.

use std::env;
use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;
use std::thread::{self, JoinHandle};

use nucleo::{Foco, Lugar, Reglas, BLOQUEO, ESTA_APLICACION};
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Accessibility::HWINEVENTHOOK;
use windows::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, GetMessageW, PostThreadMessageW, MSG, WM_APP, WM_INPUT, WM_QUIT, WM_TIMER,
};

use super::equipo::{self, Equipo};
use super::foco::Delante;
use super::teclado::Pulsacion;
use super::web::{self, Webs};
use super::{foco, portapapeles, programas, teclado};
use crate::Aviso;

/// Mensaje propio: «suelta el teclado y no lo vuelvas a conectar».
const MENSAJE_SIN_TECLADO: u32 = WM_APP + 20;

/// Mensaje propio: «empieza a mirar las webs del navegador», o deja de hacerlo si lleva un 0.
const MENSAJE_WEBS: u32 = WM_APP + 22;

/// Una escucha en marcha. Para terminarla hay que llamar a `detener`.
#[derive(Debug)]
pub struct Escucha {
    hilo: JoinHandle<()>,
    /// Número que Windows da al hilo; hace falta para enviarle mensajes.
    numero_hilo: u32,
}

impl Escucha {
    /// Arranca el hilo y espera a que esté escuchando.
    ///
    /// `reglas` dice qué es cada programa. Con `con_webs`, de los navegadores se avisa también
    /// en qué web están. `avisar` recibe lo que ocurre; se ejecuta en este hilo, así que no
    /// debe entretenerse.
    pub fn iniciar(
        reglas: Reglas,
        con_webs: bool,
        avisar: impl Fn(Aviso) + Send + 'static,
    ) -> Result<Self, String> {
        // Por este segundo canal el hilo dice si ha podido arrancar.
        let (arranque, espera) = channel();

        let hilo = thread::spawn(move || {
            let conexion = match Conexion::abrir() {
                Ok(conexion) => conexion,
                Err(error) => {
                    let _ = arranque.send(Err(error));
                    return;
                }
            };
            // SAFETY: consulta sin punteros.
            let _ = arranque.send(Ok(unsafe { GetCurrentThreadId() }));
            conexion.atender(Vigilancia {
                reglas,
                avisar: Box::new(avisar),
                propio: env::current_exe().ok(),
                bloqueado: false,
                con_teclado: true,
                ventana: 0,
                lugar: None,
                webs: con_webs.then(Webs::conectar),
            });
        });

        let numero_hilo = espera
            .recv()
            .map_err(|_| "la escucha se ha cerrado al arrancar".to_string())??;
        Ok(Self { hilo, numero_hilo })
    }

    /// Desconecta el teclado y sigue avisando solo de qué programa está delante.
    ///
    /// No tiene vuelta atrás: para volver a contar se inicia otra escucha.
    pub fn soltar_teclado(&self) -> Result<(), String> {
        // SAFETY: solo se envía un mensaje sin datos.
        unsafe { PostThreadMessageW(self.numero_hilo, MENSAJE_SIN_TECLADO, WPARAM(0), LPARAM(0)) }
            .map_err(|error| format!("no se pudo desconectar el teclado: {error}"))
    }

    /// Pide que se mire otra vez qué programa está delante.
    ///
    /// Hace falta con el widget: está pegado al escritorio y, la primera vez que se pulsa,
    /// Windows no envía el aviso.
    pub fn revisar_foco(&self) -> Result<(), String> {
        // SAFETY: solo se envía un mensaje sin datos.
        unsafe { PostThreadMessageW(self.numero_hilo, foco::MENSAJE_FOCO, WPARAM(0), LPARAM(0)) }
            .map_err(|error| format!("no se pudo mirar qué hay delante: {error}"))
    }

    /// Empieza o deja de mirar en qué web están los navegadores.
    pub fn mirar_webs(&self, mirar: bool) -> Result<(), String> {
        let mirar = WPARAM(usize::from(mirar));
        // SAFETY: solo se envía un mensaje con un número.
        unsafe { PostThreadMessageW(self.numero_hilo, MENSAJE_WEBS, mirar, LPARAM(0)) }
            .map_err(|error| format!("no se pudo cambiar si se miran las webs: {error}"))
    }

    /// Desconecta el foco y el teclado, y espera a que el hilo termine.
    pub fn detener(self) -> Result<(), String> {
        // SAFETY: solo se envía un mensaje sin datos. WM_QUIT acaba el bucle del hilo.
        unsafe { PostThreadMessageW(self.numero_hilo, WM_QUIT, WPARAM(0), LPARAM(0)) }
            .map_err(|error| format!("no se pudo detener la escucha: {error}"))?;
        self.hilo
            .join()
            .map_err(|_| "la escucha ha terminado con un error".to_string())
    }
}

/// Lo que el hilo recuerda mientras escucha.
struct Vigilancia {
    reglas: Reglas,
    /// `Box<dyn Fn>` guarda una función cualquiera, sin saber de antemano cuál.
    avisar: Box<dyn Fn(Aviso) + Send>,
    /// Ruta de esta aplicación: lo que se escribe en ella no cuenta nunca.
    propio: Option<PathBuf>,
    /// Si está la pantalla de bloqueo. Entonces no importa qué programa haya delante.
    bloqueado: bool,
    /// Si se puede conectar el teclado. En una pausa a mano, no.
    con_teclado: bool,
    /// La última ventana que se ha mirado, como número.
    ventana: isize,
    /// Lo último que se ha avisado.
    lugar: Option<Lugar>,
    /// Vacío si no se ha activado en los ajustes: entonces no se mira ningún navegador.
    webs: Option<Webs>,
}

impl Vigilancia {
    /// Decide qué es un programa para la sesión.
    fn lugar_de(&self, ruta: Option<&Path>) -> Lugar {
        if ruta.is_some() && ruta == self.propio.as_deref() {
            return Lugar {
                foco: Foco::Propio,
                programa: Some(ESTA_APLICACION.into()),
                web: None,
            };
        }
        let ejecutable = ruta
            .and_then(Path::file_name)
            .map(|nombre| nombre.to_string_lossy());
        Lugar {
            // De un programa desconocido solo se sabe que no está en la lista.
            foco: self.reglas.foco(ejecutable.as_deref().unwrap_or_default()),
            programa: ruta.and_then(programas::nombre_legible),
            web: None,
        }
    }

    /// Si una tecla que llega ahora se debe contar.
    ///
    /// Se comprueba también que siga delante la misma ventana. Si un programa colgado
    /// pasa delante, Windows puede no avisar, y contaríamos lo que se teclea en él.
    fn cuenta(&self) -> bool {
        let en_escritura = self
            .lugar
            .as_ref()
            .is_some_and(|lugar| matches!(lugar.foco, Foco::Escritura(_)));
        self.con_teclado && en_escritura && foco::ventana_delante().0 as isize == self.ventana
    }
}

/// Lo que el hilo tiene abierto en Windows.
struct Conexion {
    /// Ventana invisible que recibe las teclas y los avisos de bloqueo y suspensión.
    equipo: Equipo,
    aviso_foco: HWINEVENTHOOK,
}

impl Conexion {
    /// Crea la ventana invisible y conecta los avisos. El teclado aún no.
    fn abrir() -> Result<Self, String> {
        let equipo = Equipo::conectar()?;
        let aviso_foco = foco::conectar()?;
        Ok(Self { equipo, aviso_foco })
    }

    fn ventana(&self) -> HWND {
        self.equipo.ventana()
    }

    /// Atiende los avisos hasta que llega WM_QUIT y después lo desconecta todo.
    fn atender(self, mut vigilancia: Vigilancia) {
        // El programa que ya estaba delante no genera aviso: se mira una vez al empezar.
        self.revisar_foco(&mut vigilancia);

        let mut mensaje = MSG::default();
        // SAFETY: `mensaje` es nuestro. GetMessageW duerme el hilo hasta que hay algo;
        // devuelve 0 con WM_QUIT y -1 si falla.
        while unsafe { GetMessageW(&mut mensaje, None, 0, 0) }.0 > 0 {
            match mensaje.message {
                foco::MENSAJE_FOCO => self.revisar_foco(&mut vigilancia),
                equipo::MENSAJE_BLOQUEO => {
                    vigilancia.bloqueado = true;
                    self.pasar_a(
                        &mut vigilancia,
                        Lugar {
                            foco: Foco::Bloqueo,
                            programa: Some(BLOQUEO.into()),
                            web: None,
                        },
                    );
                }
                equipo::MENSAJE_DESBLOQUEO => {
                    vigilancia.bloqueado = false;
                    // Que se mire todo de nuevo, también la web.
                    vigilancia.ventana = 0;
                    self.revisar_foco(&mut vigilancia);
                }
                equipo::MENSAJE_SUSPENSION => (vigilancia.avisar)(Aviso::Suspension),
                equipo::MENSAJE_DESPERTAR => {
                    // Se avisa otra vez aunque no haya cambiado, para que se reanude.
                    vigilancia.lugar = None;
                    vigilancia.ventana = 0;
                    self.revisar_foco(&mut vigilancia);
                }
                web::MENSAJE_TITULO => {
                    if let Some(webs) = &mut vigilancia.webs {
                        webs.titulo_cambiado(mensaje.wParam.0);
                    }
                }
                WM_TIMER => self.revisar_web(&mut vigilancia, mensaje.wParam.0),
                MENSAJE_WEBS => {
                    cambiar_webs(&mut vigilancia, mensaje.wParam.0 != 0);
                    // Que se vuelva a mirar aunque siga delante la misma ventana.
                    vigilancia.ventana = 0;
                    self.revisar_foco(&mut vigilancia);
                }
                MENSAJE_SIN_TECLADO => {
                    vigilancia.con_teclado = false;
                    // Falla si ya estaba desconectado, que es justo lo que se busca.
                    let _ = teclado::desconectar();
                }
                WM_INPUT if vigilancia.cuenta() => {
                    self.avisar_tecla(&vigilancia, mensaje.lParam);
                }
                // Tecla de otra ventana: se descarta sin leerla y se mira qué hay delante.
                WM_INPUT => self.revisar_foco(&mut vigilancia),
                _ => {}
            }
            // SAFETY: devuelve el mensaje a Windows para que libere sus datos.
            unsafe {
                DispatchMessageW(&mensaje);
            }
        }

        cambiar_webs(&mut vigilancia, false);
        self.cerrar();
    }

    /// Envía la clase de una tecla o, si se ha pegado algo, la forma de sus palabras.
    fn avisar_tecla(&self, vigilancia: &Vigilancia, datos: LPARAM) {
        let aviso = match teclado::leer_tecla(datos) {
            Some(Pulsacion::Tecla(clase)) => Aviso::Tecla(clase),
            Some(Pulsacion::Pegar) => match portapapeles::medir(self.ventana()) {
                Some(texto) => Aviso::Pegado(texto),
                None => return,
            },
            None => return,
        };
        (vigilancia.avisar)(aviso);
    }

    /// Mira qué programa está delante y, si ha cambiado, avisa.
    fn revisar_foco(&self, vigilancia: &mut Vigilancia) {
        if vigilancia.bloqueado {
            return;
        }
        let ventana = foco::ventana_delante();
        if let Delante::Programa(ruta) = foco::mirar(ventana) {
            let mut lugar = vigilancia.lugar_de(ruta.as_deref());
            let anterior = vigilancia.ventana;
            vigilancia.ventana = ventana.0 as isize;
            lugar.web = if anterior == vigilancia.ventana {
                // Sigue delante la misma: si cambia de web, avisará su título.
                vigilancia
                    .lugar
                    .as_ref()
                    .and_then(|lugar| lugar.web.clone())
            } else {
                vigilancia
                    .webs
                    .as_mut()
                    .and_then(|webs| webs.entrar(ventana, ruta.as_deref()))
            };
            self.pasar_a(vigilancia, lugar);
        }
    }

    /// Vuelve a leer la web cuando el título del navegador lleva un momento sin cambiar.
    fn revisar_web(&self, vigilancia: &mut Vigilancia, temporizador: usize) {
        let Some(webs) = &mut vigilancia.webs else {
            return;
        };
        if !webs.es_mi_espera(temporizador) || vigilancia.bloqueado {
            return;
        }
        let web = webs.leer();
        // Mientras se esperaba se ha podido ir a otra ventana, y ya se avisará de ella.
        if foco::ventana_delante().0 as isize != vigilancia.ventana {
            return;
        }
        if let Some(lugar) = vigilancia.lugar.clone() {
            self.pasar_a(vigilancia, Lugar { web, ..lugar });
        }
    }

    /// Conecta el teclado al entrar en un programa donde se cuenta y lo quita al salir.
    fn pasar_a(&self, vigilancia: &mut Vigilancia, mut lugar: Lugar) {
        if vigilancia.lugar.as_ref() == Some(&lugar) {
            return;
        }
        if !vigilancia.con_teclado || !matches!(lugar.foco, Foco::Escritura(_)) {
            // Falla si ya estaba desconectado, que es justo lo que se busca.
            let _ = teclado::desconectar();
        } else if !teclado_conectado_en(self.ventana()) {
            // Sin teclado no se puede contar: mejor que se vea «No contando».
            lugar.foco = Foco::Desconocido;
        }
        (vigilancia.avisar)(Aviso::Lugar(lugar.clone()));
        vigilancia.lugar = Some(lugar);
    }

    /// Desconecta el teclado, el foco y los avisos del equipo.
    fn cerrar(self) {
        let _ = teclado::desconectar();
        foco::desconectar(self.aviso_foco);
        self.equipo.desconectar();
    }
}

/// Prepara lo necesario para mirar las webs, o lo suelta.
fn cambiar_webs(vigilancia: &mut Vigilancia, mirar: bool) {
    match (vigilancia.webs.take(), mirar) {
        (None, true) => vigilancia.webs = Some(Webs::conectar()),
        (Some(webs), true) => vigilancia.webs = Some(webs),
        (Some(webs), false) => webs.desconectar(),
        (None, false) => {}
    }
}

/// Conecta el teclado si hace falta y dice si ha quedado conectado.
fn teclado_conectado_en(ventana: HWND) -> bool {
    teclado::teclado_conectado() || teclado::conectar(ventana).is_ok()
}
