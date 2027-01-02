//! Las reglas de la aplicación: qué es una palabra, cuándo se cuenta y cuándo corre el
//! tiempo.
//!
//! Aquí no hay nada de Tauri ni de Windows, así que todo se puede probar sin abrir
//! ninguna ventana. Las horas llegan siempre desde fuera, en segundos desde 1970: así las
//! pruebas pueden simular una sesión de una hora en un instante.

mod cifras;
mod colocar;
mod conteo;
mod cronometro;
mod fecha;
mod intensidad;
mod logros;
mod lugar;
mod marca;
mod metas;
mod objetivo;
mod plan;
mod rachas;
mod recompensas;
mod reparto;
mod sesion;
mod superarse;
mod tecla;
mod texto;
mod web;

pub use cifras::Cifras;
pub use colocar::{Lado, Rectangulo};
pub use conteo::Contador;
pub use cronometro::{Cronometro, OrigenPausa, Pausa};
pub use fecha::Dia;
pub use intensidad::{combinar, nivel, Combinacion, Umbrales};
pub use logros::{completados, nuevos, Completado, Parcial};
pub use lugar::{Foco, Lugar, Papel, Reglas};
pub use marca::{intercambiar, juntar, DiaMarcado, Marca};
pub use metas::{Meta, Metas};
pub use objetivo::{Aporte, Historia, Medida, Objetivo, Pasado, Periodo, Plazo};
pub use plan::{
    agenda, lo_que_tocaba, situacion, Cuota, EstadoObjetivo, EstadoPlazo, Habitual, Reparto,
    Situacion,
};
pub use rachas::{
    dia_de_escritura, dia_de_objetivos, es_escalon, juntar_pedidos, pedido, pedido_en,
    queda_esta_semana, racha, semanas_redondas, DiaDeRacha, Pedido, Racha,
};
pub use recompensas::Recompensas;
pub use reparto::{
    bloques, partes, Bloque, Parte, PausaPasada, Tramo, BLOQUEO, ESTA_APLICACION, SUSPENSION,
};
pub use sesion::{AlSalir, Anterior, Condiciones, Hecho, Lote, Sesion};
pub use superarse::{cifra_redonda, concentracion, de_vuelta, Jornada, Llevado, Marcas, Superada};
pub use tecla::ClaseTecla;
pub use texto::TextoPegado;
pub use web::{dominio, es_ventana_normal};
