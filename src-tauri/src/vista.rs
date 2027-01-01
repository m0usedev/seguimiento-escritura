//! Lo que la interfaz necesita para pintar la sesión.

use datos::ajustes::Ventana;
use datos::plantillas::MetaPrincipal;
use serde::Serialize;

/// En qué punto está la sesión.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Situacion {
    #[default]
    Ninguna,
    Activa,
    EnPausa,
    /// Se está enseñando el resumen. La sesión ya está guardada, salvo que se interrumpiera
    /// y falte elegir a qué hora terminó.
    Resumen,
    /// La aplicación se cerró con ella abierta.
    Interrumpida,
}

/// Un proyecto, como se enseña en el widget.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VistaProyecto {
    pub id: i64,
    pub nombre: String,
    pub color: String,
}

/// La plantilla con la que empezaría la próxima sesión.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VistaPlantilla {
    pub id: i64,
    pub nombre: String,
}

/// Todo lo que se ve de la sesión. Se envía solo cuando algo cambia.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Vista {
    pub situacion: Situacion,
    pub numero: Option<i64>,
    pub contando: bool,

    /// Con el tiempo corriendo: la hora desde la que hay que contar. La interfaz resta y
    /// avanza sola, sin recibir un aviso por segundo.
    pub corre_desde: Option<i64>,
    /// Con el tiempo parado: los segundos trabajados.
    pub trabajado_s: i64,

    pub escritas: u32,
    pub borradas: u32,
    pub avance: i64,
    pub meta_minutos: Option<i64>,
    pub meta_palabras: Option<i64>,
    /// La de la barra. Si está sin rellenar, manda la otra.
    pub meta_principal: MetaPrincipal,
    /// Se ha parado sola al cumplir la meta y espera a que se decida si seguir.
    pub cumplida: bool,
    /// El tiempo y las palabras se enseñan desenfocados, en las dos ventanas.
    pub ofuscada: bool,
    /// Si en esta sesión se enseñan los logros.
    pub logros: bool,

    /// Por qué está en pausa: «manual», «salida» o «suspension».
    pub pausa: Option<&'static str>,
    /// Programa al que se ha salido.
    pub salido_a: Option<String>,
    /// Hora a la que ha terminado, o a la que terminaría si se interrumpió.
    pub fin: Option<i64>,
    /// Si esa hora se puede corregir, porque la sesión se interrumpió.
    pub fin_editable: bool,

    /// El proyecto de la sesión o, si no hay ninguna, el de la próxima.
    pub proyecto: Option<VistaProyecto>,
    pub plantilla: Option<VistaPlantilla>,
    /// Los que se pueden elegir. Solo sin sesión, que es cuando hace falta.
    pub proyectos: Vec<VistaProyecto>,
    /// Las que se pueden elegir. También solo sin sesión.
    pub plantillas: Vec<VistaPlantilla>,
    pub fallo_al_guardar: bool,
}

/// Un hito o una meta que hay que celebrar.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct VistaRecompensa {
    /// «hito» o «meta».
    tipo: &'static str,
    /// Qué hito es: 1, 2, 3... En una meta vale 0.
    hito: i64,
    /// Si ya ha sonado una alarma. Entonces la recompensa no hace ruido.
    en_silencio: bool,
    /// La que la celebra. La otra no hace nada.
    pub ventana: Ventana,
}

impl VistaRecompensa {
    /// La de un hito, con su número, o la de la meta principal si no se dice ninguno.
    pub fn nueva(hito: Option<i64>, ha_sonado: bool, ventana: Ventana) -> Self {
        Self {
            tipo: if hito.is_some() { "hito" } else { "meta" },
            hito: hito.unwrap_or(0),
            en_silencio: ha_sonado,
            ventana,
        }
    }
}
