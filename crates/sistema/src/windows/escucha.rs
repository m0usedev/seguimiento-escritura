//! El hilo que escucha el foco y el teclado. Solo existe mientras hay una sesión.
//!
//! Un hilo es una parte del programa que corre a la vez que el resto. Este pasa casi
//! todo el tiempo dormido: `GetMessageW` lo despierta cuando Windows tiene un aviso.

use std::env;
use std::sync::mpsc::{channel, Sender};
use std::thread::{self, JoinHandle};

use nucleo::{Foco, Reglas};
use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, DispatchMessageW, GetMessageW, PostThreadMessageW,
    HWND_MESSAGE, MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WM_INPUT, WM_QUIT,
};

use super::teclado::Pulsacion;
use super::{foco, portapapeles, teclado};
use crate::Aviso;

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
    /// `reglas` dice en qué programas se cuenta. `avisos` es el canal por el que se envía
    /// lo que ocurre.
    pub fn iniciar(reglas: Reglas, avisos: Sender<Aviso>) -> Result<Self, String> {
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
                avisos,
                propio: programa_propio(),
                programa: None,
                foco: Foco::Fuera,
            });
        });

        let numero_hilo = espera
            .recv()
            .map_err(|_| "la escucha se ha cerrado al arrancar".to_string())??;
        Ok(Self { hilo, numero_hilo })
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
    avisos: Sender<Aviso>,
    /// Ejecutable de esta aplicación: lo que se escribe en ella no cuenta nunca.
    propio: Option<String>,
    /// Último programa visto delante.
    programa: Option<String>,
    foco: Foco,
}

impl Vigilancia {
    /// Decide si se cuenta en un programa.
    fn foco_en(&self, programa: Option<&str>) -> Foco {
        match programa {
            Some(nombre) if self.propio.as_deref() != Some(nombre) => self.reglas.foco(nombre),
            _ => Foco::Fuera,
        }
    }
}

/// Nombre del ejecutable de esta aplicación.
fn programa_propio() -> Option<String> {
    let ruta = env::current_exe().ok()?;
    Some(ruta.file_name()?.to_string_lossy().into_owned())
}

/// Lo que el hilo tiene abierto en Windows.
struct Conexion {
    /// Ventana invisible: Raw Input necesita una a la que enviar las teclas.
    ventana: HWND,
    aviso_foco: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
}

impl Conexion {
    /// Crea la ventana invisible y conecta el aviso de foco. El teclado aún no.
    fn abrir() -> Result<Self, String> {
        // SAFETY: «STATIC» es un tipo de ventana que trae Windows y HWND_MESSAGE la hace
        // invisible: solo sirve para recibir mensajes.
        let ventana = unsafe {
            CreateWindowExW(
                WINDOW_EX_STYLE(0),
                w!("STATIC"),
                None,
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                Some(HWND_MESSAGE),
                None,
                None,
                None,
            )
        }
        .map_err(|error| format!("no se pudo preparar la escucha: {error}"))?;

        match foco::conectar() {
            Ok(aviso_foco) => Ok(Self {
                ventana,
                aviso_foco,
            }),
            Err(error) => {
                cerrar_ventana(ventana);
                Err(error)
            }
        }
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
                // Puede quedar alguna tecla en la cola justo después de salir.
                WM_INPUT if vigilancia.foco != Foco::Fuera => {
                    self.avisar_tecla(&vigilancia, mensaje.lParam);
                }
                _ => {}
            }
            // SAFETY: devuelve el mensaje a Windows para que libere sus datos.
            unsafe {
                DispatchMessageW(&mensaje);
            }
        }

        self.cerrar();
    }

    /// Envía la clase de una tecla o, si se ha pegado algo, la forma de sus palabras.
    fn avisar_tecla(&self, vigilancia: &Vigilancia, datos: LPARAM) {
        let aviso = match teclado::leer_tecla(datos) {
            Some(Pulsacion::Tecla(clase)) => Aviso::Tecla(clase),
            Some(Pulsacion::Pegar) => match portapapeles::medir(self.ventana) {
                Some(texto) => Aviso::Pegado(texto),
                None => return,
            },
            None => return,
        };
        let _ = vigilancia.avisos.send(aviso);
    }

    /// Conecta el teclado al entrar en un programa donde se cuenta y lo quita al salir.
    fn revisar_foco(&self, vigilancia: &mut Vigilancia) {
        let programa = foco::programa_delante();
        if programa == vigilancia.programa {
            return;
        }
        let mut nuevo = vigilancia.foco_en(programa.as_deref());

        let contaba = vigilancia.foco != Foco::Fuera;
        let cuenta = nuevo != Foco::Fuera;
        if cuenta && !contaba && teclado::conectar(self.ventana).is_err() {
            // Si Windows no deja conectar el teclado, no se está contando y así se avisa.
            nuevo = Foco::Fuera;
        } else if contaba && !cuenta {
            let _ = teclado::desconectar();
        }

        vigilancia.programa = programa;
        if contaba || nuevo != Foco::Fuera {
            let _ = vigilancia.avisos.send(Aviso::Foco(nuevo));
        }
        vigilancia.foco = nuevo;
    }

    /// Desconecta el teclado y el foco, y cierra la ventana invisible.
    fn cerrar(self) {
        // Falla si ya estaba desconectado, que es justo lo que se busca.
        let _ = teclado::desconectar();
        foco::desconectar(self.aviso_foco);
        cerrar_ventana(self.ventana);
    }
}

/// Cierra la ventana invisible.
fn cerrar_ventana(ventana: HWND) {
    // SAFETY: la ventana es de este mismo hilo.
    unsafe {
        let _ = DestroyWindow(ventana);
    }
}
