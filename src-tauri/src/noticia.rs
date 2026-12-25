//! La noticia de que se ha cumplido la meta de una sesión que se interrumpe. La da el widget
//! o, si está quitado y así se ha elegido en los ajustes, la ventana principal.

use std::thread;

use datos::ajustes::Ventana;
use tauri::{AppHandle, Manager};

use crate::estado::Estado;
use crate::{principal, widget};

/// Qué ventana la da. Hay que preguntarlo antes de `dar`, que puede abrir el widget.
pub fn ventana(aplicacion: &AppHandle) -> Ventana {
    if esta_abierta(aplicacion, Ventana::Widget) {
        return Ventana::Widget;
    }
    aplicacion
        .state::<Estado>()
        .preferencias()
        .noticia_sin_widget
}

pub fn esta_abierta(aplicacion: &AppHandle, ventana: Ventana) -> bool {
    match ventana {
        Ventana::Widget => widget::abierto(aplicacion),
        Ventana::Principal => aplicacion.get_webview_window(ventana.texto()).is_some(),
    }
}

/// Trae delante la ventana que da la noticia. Si está cerrada, la abre.
pub fn dar(aplicacion: &AppHandle) {
    match ventana(aplicacion) {
        Ventana::Widget => widget::llamar(aplicacion),
        Ventana::Principal => {
            // En otro hilo, porque lo pide el de la sesión y no debe esperar a las ventanas.
            let aplicacion = aplicacion.clone();
            thread::spawn(move || principal::abrir(&aplicacion));
        }
    }
}

/// Ya se ha decidido si seguir o finalizar: no queda nada que celebrar ni que enseñar.
pub fn retirar(aplicacion: &AppHandle) {
    aplicacion.state::<Estado>().olvidar_recompensa();
    widget::terminar_noticia(aplicacion);
}
