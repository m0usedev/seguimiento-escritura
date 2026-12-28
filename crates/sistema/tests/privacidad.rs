//! Comprueba con Windows que el teclado solo está conectado cuando toca.
//!
//! No lee ni simula ninguna tecla. Está todo en una prueba porque la conexión del
//! teclado es única en cada programa y las pruebas se ejecutan a la vez.
#![cfg(windows)]

use std::sync::mpsc::{channel, Receiver};
use std::thread;
use std::time::Duration;

use nucleo::{Foco, Lugar, Reglas};
use sistema::{teclado_conectado, Aviso, Escucha};

/// Arranca una escucha y devuelve lo primero que ve delante.
fn escuchar(reglas: Reglas) -> (Escucha, Lugar) {
    let (envio, avisos) = channel();
    let escucha = Escucha::iniciar(reglas, false, move |aviso| {
        let _ = envio.send(aviso);
    })
    .unwrap();
    (escucha, primer_lugar(&avisos))
}

fn primer_lugar(avisos: &Receiver<Aviso>) -> Lugar {
    match avisos.recv_timeout(Duration::from_secs(2)).unwrap() {
        Aviso::Lugar(lugar) => lugar,
        otro => panic!("no se esperaba {otro:?}"),
    }
}

/// Espera un momento a que el hilo de la escucha suelte el teclado.
fn esperar_sin_teclado() {
    for _ in 0..100 {
        if !teclado_conectado() {
            return;
        }
        thread::sleep(Duration::from_millis(10));
    }
    panic!("en una pausa a mano el teclado debe estar desconectado");
}

#[test]
#[ignore = "necesita un escritorio con alguna ventana delante"]
fn el_teclado_solo_se_conecta_en_un_programa_de_escritura() {
    assert!(!teclado_conectado(), "sin sesión debe estar desconectado");

    // Con un programa que no está en la lista
    let inexistente = Reglas::nuevas(vec![(1, "no-existe.exe".into())], vec![]);
    let (escucha, lugar) = escuchar(inexistente);
    assert_eq!(lugar.foco, Foco::Fuera);
    assert!(!teclado_conectado(), "fuera de la lista no se escucha");
    escucha.detener().unwrap();

    // Sin ninguno elegido cuentan todos
    let (escucha, lugar) = escuchar(Reglas::default());
    assert_eq!(lugar.foco, Foco::Escritura(None));
    assert!(teclado_conectado(), "en uno de escritura se escucha");

    // En una pausa a mano se suelta el teclado y se sigue mirando qué hay delante
    escucha.soltar_teclado().unwrap();
    esperar_sin_teclado();

    escucha.detener().unwrap();
    assert!(!teclado_conectado(), "al detenerla se desconecta");
}
