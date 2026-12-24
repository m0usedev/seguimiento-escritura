//! Comprueba con Windows que el teclado solo está conectado cuando toca.
//!
//! No lee ni simula ninguna tecla. Está todo en una prueba porque la conexión del
//! teclado es única en cada programa y las pruebas se ejecutan a la vez.
#![cfg(windows)]

use std::sync::mpsc::channel;
use std::time::Duration;

use nucleo::{Foco, Reglas};
use sistema::{teclado_conectado, Aviso, Escucha};

#[test]
#[ignore = "necesita un escritorio con alguna ventana delante"]
fn el_teclado_solo_se_conecta_en_un_programa_elegido() {
    assert!(!teclado_conectado(), "sin sesión debe estar desconectado");

    // Con un programa que no está en la lista
    let (avisos, _recibidos) = channel();
    let escucha = Escucha::iniciar(Reglas::nuevas([(1, "no-existe.exe".into())]), avisos).unwrap();
    std::thread::sleep(Duration::from_millis(300));
    assert!(!teclado_conectado(), "fuera de la lista no se escucha");
    escucha.detener().unwrap();

    // Sin ninguno elegido cuentan todos
    let (avisos, recibidos) = channel();
    let escucha = Escucha::iniciar(Reglas::default(), avisos).unwrap();
    let primero = recibidos.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(matches!(primero, Aviso::Foco(Foco::Dentro(None))));
    assert!(teclado_conectado(), "en un programa elegido se escucha");
    escucha.detener().unwrap();
    assert!(!teclado_conectado(), "al finalizar se desconecta");
}
