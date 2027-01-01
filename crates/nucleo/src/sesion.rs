//! La sesión: decide cuándo corre el tiempo, cuándo se cuenta y qué hay que guardar.

use std::collections::BTreeMap;

use crate::reparto::SUSPENSION;
use crate::{
    Cifras, ClaseTecla, Contador, Cronometro, Foco, Lugar, Meta, Metas, OrigenPausa, Pausa,
    TextoPegado,
};

/// Segundos sin noticias, con el tiempo corriendo, que indican una suspensión.
///
/// Con el tiempo corriendo la sesión se revisa cada 10 segundos como mucho. Si pasa
/// bastante más, el ordenador estaba dormido aunque no haya avisado.
const HUECO_DE_SUSPENSION: i64 = 30;

/// Qué se hace al pasar a un programa que no es de la sesión.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AlSalir {
    /// Parar el tiempo.
    Pausar,
    /// Anotar la salida y seguir.
    Registrar,
}

/// Lo que se decide al empezar una sesión y ya no cambia.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Condiciones {
    pub al_salir: AlSalir,
    /// Segundos fuera que se perdonan.
    pub margen: i64,
    /// Si vuelve a correr sola al regresar, o espera a un clic.
    pub reanudar_al_volver: bool,
}

/// Lo que se sabe de una sesión que quedó a medias.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Anterior {
    pub inicio: i64,
    /// Segundos de todas sus pausas, incluido el tiempo que ha estado cerrada.
    pub pausado: i64,
    pub cifras: Cifras,
}

/// Palabras seguidas en una aplicación, aún sin guardar.
///
/// Se empieza un lote nuevo cada minuto, al cambiar de estado y al alcanzar una meta. Su
/// `momento` es el de su primera palabra. Anotarlo al teclear, y no al guardar, hace que
/// lo escrito antes de medianoche quede siempre en su día.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Lote {
    pub momento: i64,
    pub aplicacion: Option<i64>,
    pub cifras: Cifras,
}

/// Algo que ha pasado y hay que guardar en cuanto ocurre.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Hecho {
    PausaEmpieza {
        origen: OrigenPausa,
        momento: i64,
    },
    PausaTermina {
        momento: i64,
    },
    /// Un rato seguido con el mismo programa delante.
    TramoEmpieza {
        lugar: Lugar,
        momento: i64,
    },
    TramoTermina {
        momento: i64,
    },
    MetaAlcanzada {
        meta: Meta,
        momento: i64,
    },
}

/// Una salida que aún está dentro del margen: puede quedar en nada.
#[derive(Debug, Clone)]
struct SalidaEnDuda {
    desde: i64,
    /// Los programas por los que se ha pasado y cuándo, en orden.
    lugares: Vec<(i64, Lugar)>,
}

/// Un rato trabajando sin pausas ni salidas.
#[derive(Debug, Clone, Copy)]
struct Seguido {
    desde: i64,
    /// Si en él se ha escrito algo. Tener el documento abierto no es concentrarse.
    escrito: bool,
}

/// Una sesión abierta. Nace corriendo.
#[derive(Debug)]
pub struct Sesion {
    condiciones: Condiciones,
    cronometro: Cronometro,
    metas: Metas,

    lugar: Lugar,
    salida: Option<SalidaEnDuda>,
    /// El rato que se lleva sin parar. Vacío en pausa o fuera.
    seguido: Option<Seguido>,
    /// Se ha pulsado «Iniciar» o «Reanudar» y aún no se ha entrado en una aplicación de la
    /// sesión. Al entrar arranca sola, aunque esté configurada para esperar a un clic: ese
    /// clic ya se ha dado.
    por_entrar: bool,
    /// Lo que hay anotado como programa delante.
    tramo: Option<Lugar>,

    /// Lo contado antes de un cierre inesperado.
    base: Cifras,
    /// Un contador por aplicación: cada una tiene su texto y su cursor.
    contadores: BTreeMap<Option<i64>, Contador>,
    /// Momento del lote que se está llenando en cada aplicación.
    lotes: BTreeMap<Option<i64>, i64>,
    /// Cuándo se alcanzó la última meta. Los lotes nuevos van después.
    ultimo_corte: Option<i64>,

    palabras_pendientes: Vec<Lote>,
    hechos_pendientes: Vec<Hecho>,
    alarmas: Vec<Meta>,
    /// Última vez que se ha revisado.
    visto: i64,
}

impl Sesion {
    /// Empieza una sesión. Hasta saber qué programa está delante, no cuenta palabras.
    pub fn iniciar(condiciones: Condiciones, metas: Metas, ahora: i64) -> Self {
        let anterior = Anterior {
            inicio: ahora,
            pausado: 0,
            cifras: Cifras::default(),
        };
        Self::continuar(condiciones, metas, anterior, ahora)
    }

    /// Continúa una sesión que se quedó a medias.
    pub fn continuar(
        condiciones: Condiciones,
        metas: Metas,
        anterior: Anterior,
        ahora: i64,
    ) -> Self {
        Self {
            condiciones,
            cronometro: Cronometro::nuevo(anterior.inicio, anterior.pausado),
            metas,
            lugar: Lugar {
                foco: Foco::Desconocido,
                programa: None,
                web: None,
            },
            salida: None,
            seguido: Some(Seguido {
                desde: ahora,
                escrito: false,
            }),
            por_entrar: true,
            tramo: None,
            base: anterior.cifras,
            contadores: BTreeMap::new(),
            lotes: BTreeMap::new(),
            ultimo_corte: None,
            palabras_pendientes: Vec::new(),
            hechos_pendientes: Vec::new(),
            alarmas: Vec::new(),
            visto: ahora,
        }
    }

    // --- Lo que ocurre ---

    /// Pone la sesión al día: fin del margen, suspensiones sin aviso y meta de tiempo.
    ///
    /// Hay que llamarla cuando diga `proximo_aviso`. Las demás funciones ya lo hacen.
    pub fn avanzar(&mut self, ahora: i64) {
        let ahora = ahora.max(self.visto);

        if let Some(salida) = &self.salida {
            if ahora >= salida.desde + self.condiciones.margen {
                self.confirmar_salida();
            }
        }
        if self.cronometro.corre() && ahora - self.visto > HUECO_DE_SUSPENSION {
            self.suspender_desde(self.visto);
            // Si sigue en su aplicación, no hay ningún cambio de programa que la reanude.
            self.reanudar_si_procede(ahora);
        }
        self.revisar_meta_de_tiempo(ahora);
        self.visto = ahora;
    }

    /// Anota qué programa está delante.
    pub fn cambiar_lugar(&mut self, lugar: Lugar, ahora: i64) {
        self.avanzar(ahora);
        let ahora = self.visto;
        self.dejar_texto(ahora);
        self.lugar = lugar.clone();
        match lugar.foco {
            Foco::Escritura(_) | Foco::Apoyo(_) => {
                self.salida = None;
                self.reanudar_si_procede(ahora);
                if self.corre() {
                    self.empezar_seguido(ahora);
                }
                self.por_entrar = false;
                self.poner_tramo(Some(lugar), ahora);
            }
            Foco::Desconocido => {
                self.salida = None;
                self.poner_tramo(None, ahora);
            }
            Foco::Propio | Foco::Fuera | Foco::Bloqueo if self.corre() => {
                self.salir(lugar, ahora);
            }
            // En pausa solo se apunta en qué se va el tiempo.
            Foco::Propio | Foco::Fuera | Foco::Bloqueo => self.apuntar_en_pausa(lugar, ahora),
        }
        self.avanzar(ahora);
    }

    /// Cuenta una tecla, solo si la sesión está contando.
    pub fn pulsar(&mut self, tecla: ClaseTecla, ahora: i64) {
        self.avanzar(ahora);
        self.contar(self.visto, |contador| contador.pulsar(tecla));
    }

    /// Cuenta un texto pegado, solo si la sesión está contando.
    pub fn pegar(&mut self, texto: TextoPegado, ahora: i64) {
        self.avanzar(ahora);
        self.contar(self.visto, |contador| contador.pegar(texto));
    }

    /// El ordenador se va a suspender.
    pub fn suspender(&mut self, ahora: i64) {
        self.avanzar(ahora);
        if self.salida.is_some() {
            self.confirmar_salida();
        }
        if self.corre() {
            self.suspender_desde(self.visto);
        } else {
            // Que el tiempo dormido no se le apunte al programa que estaba delante.
            let dormido = Lugar {
                foco: Foco::Bloqueo,
                programa: Some(SUSPENSION.into()),
                web: None,
            };
            self.poner_tramo(Some(dormido), self.visto);
        }
    }

    /// El usuario pulsa «Pausar». Una pausa automática pasa a ser manual y ya no se
    /// reanuda sola.
    pub fn pausar(&mut self, ahora: i64) {
        self.avanzar(ahora);
        let ahora = self.visto;
        if self.pausa_manual() {
            return;
        }
        self.quitar_pausa(ahora);
        self.poner_pausa(OrigenPausa::Manual, ahora);
        // Una salida a medias se queda sin confirmar: lo de fuera se apunta desde aquí.
        self.salida = None;
        if es_de_fuera(&self.lugar) {
            self.apuntar_en_pausa(self.lugar.clone(), ahora);
        }
    }

    /// El usuario pulsa «Reanudar».
    pub fn reanudar(&mut self, ahora: i64) {
        self.avanzar(ahora);
        let ahora = self.visto;
        if self.cronometro.corre() {
            return;
        }
        self.quitar_pausa(ahora);
        self.por_entrar = true;
        // Hasta el próximo aviso no se sabe qué hay delante.
        self.lugar.foco = Foco::Desconocido;
        self.poner_tramo(None, ahora);
    }

    /// Da por terminada la palabra a medias. Se usa antes de cerrar la aplicación.
    pub fn cerrar_palabra(&mut self, ahora: i64) {
        self.avanzar(ahora);
        self.contar(self.visto, Contador::cerrar_palabra);
    }

    // --- Cómo está ---

    /// Si el tiempo corre.
    pub fn corre(&self) -> bool {
        self.cronometro.corre()
    }

    /// Si lo que se escriba ahora mismo cuenta.
    pub fn contando(&self) -> bool {
        self.corre() && matches!(self.lugar.foco, Foco::Escritura(_))
    }

    pub fn pausa(&self) -> Option<Pausa> {
        self.cronometro.pausa()
    }

    /// Programa al que se ha salido, si se conoce.
    pub fn salido_a(&self) -> Option<&str> {
        match self.lugar.foco {
            Foco::Fuera => self.lugar.programa.as_deref(),
            _ => None,
        }
    }

    /// Si el teclado puede estar conectado: con el tiempo corriendo, o parado pero a punto
    /// de reanudarse solo. En las demás pausas solo se mira qué programa está delante.
    pub fn admite_teclado(&self) -> bool {
        let se_reanuda_sola = self.condiciones.reanudar_al_volver || self.por_entrar;
        self.corre() || (!self.pausa_manual() && se_reanuda_sola)
    }

    /// Segundos trabajados.
    pub fn trabajado(&self, ahora: i64) -> i64 {
        self.cronometro.trabajado(ahora.max(self.visto))
    }

    /// Los minutos que se llevan sin salir ni pausar, si en ellos se ha escrito algo. Dentro del
    /// margen de una salida no se sabe, porque puede acabar cortándolos.
    pub fn minutos_seguidos(&self, ahora: i64) -> Option<i64> {
        let seguido = self.seguido.filter(|seguido| seguido.escrito)?;
        let en_duda = self.salida.is_some();
        (!en_duda).then_some((ahora.max(self.visto) - seguido.desde) / 60)
    }

    /// La suma de todas las aplicaciones.
    pub fn cifras(&self) -> Cifras {
        let mut total = self.base;
        for contador in self.contadores.values() {
            total += contador.cifras();
        }
        total
    }

    pub fn metas(&self) -> &Metas {
        &self.metas
    }

    /// Segundos hasta lo próximo que hay que revisar. `None` si no hay nada previsto.
    pub fn proximo_aviso(&self, ahora: i64) -> Option<i64> {
        if !self.corre() {
            return None;
        }
        if let Some(salida) = &self.salida {
            return Some((salida.desde + self.condiciones.margen - ahora).max(0));
        }
        self.metas.falta(self.trabajado(ahora))
    }

    // --- Lo que hay que guardar ---

    /// Palabras que faltan por guardar.
    pub fn palabras_pendientes(&self) -> &[Lote] {
        &self.palabras_pendientes
    }

    /// Hechos que faltan por guardar, en el orden en que ocurrieron.
    pub fn hechos_pendientes(&self) -> &[Hecho] {
        &self.hechos_pendientes
    }

    /// Se llama cuando todo lo pendiente ya está guardado.
    pub fn dar_por_guardado(&mut self) {
        self.palabras_pendientes.clear();
        self.hechos_pendientes.clear();
    }

    /// Metas recién alcanzadas. Cada una se entrega una sola vez.
    pub fn tomar_alarmas(&mut self) -> Vec<Meta> {
        std::mem::take(&mut self.alarmas)
    }

    // --- Salidas y pausas ---

    /// Se ha pasado a un programa de fuera o se ha bloqueado el equipo.
    fn salir(&mut self, lugar: Lugar, ahora: i64) {
        // Otro programa de fuera dentro del margen: la salida empezó con el primero.
        let salida = self.salida.get_or_insert_with(|| SalidaEnDuda {
            desde: ahora,
            lugares: Vec::new(),
        });
        salida.lugares.push((ahora, lugar));
        let ya_fuera = self.tramo.as_ref().is_some_and(es_de_fuera);
        // Bloquear el equipo no es un despiste: no tiene margen.
        if ya_fuera || self.lugar.foco == Foco::Bloqueo {
            self.confirmar_salida();
        }
    }

    /// La salida va en serio: se anota desde que empezó y, si toca, se para el tiempo.
    fn confirmar_salida(&mut self) {
        let Some(salida) = self.salida.take() else {
            return;
        };
        self.seguido = None;
        for (momento, lugar) in salida.lugares {
            self.poner_tramo(Some(lugar), momento);
        }
        if self.condiciones.al_salir == AlSalir::Pausar {
            self.poner_pausa(OrigenPausa::Salida, salida.desde);
        }
    }

    /// Apunta un programa de fuera con el tiempo parado.
    ///
    /// En una pausa a mano, esta aplicación no se apunta: quien pausa desde el widget y se
    /// levanta lo deja delante, y ese rato es la pausa.
    fn apuntar_en_pausa(&mut self, lugar: Lugar, ahora: i64) {
        let es_la_pausa = lugar.foco == Foco::Propio && self.pausa_manual();
        self.poner_tramo((!es_la_pausa).then_some(lugar), ahora);
    }

    /// Para el tiempo por una suspensión.
    fn suspender_desde(&mut self, momento: i64) {
        if self.corre() {
            self.poner_pausa(OrigenPausa::Suspension, momento);
            self.poner_tramo(None, momento);
        }
    }

    /// Reanuda una pausa automática si se está en una aplicación de la sesión.
    fn reanudar_si_procede(&mut self, ahora: i64) {
        let dentro = matches!(self.lugar.foco, Foco::Escritura(_) | Foco::Apoyo(_));
        if dentro && !self.corre() && self.admite_teclado() {
            self.quitar_pausa(ahora);
            self.poner_tramo(Some(self.lugar.clone()), ahora);
        }
    }

    fn pausa_manual(&self) -> bool {
        self.pausa()
            .is_some_and(|pausa| pausa.origen == OrigenPausa::Manual)
    }

    fn poner_pausa(&mut self, origen: OrigenPausa, momento: i64) {
        if !self.corre() {
            return;
        }
        // Mientras está parada, el texto puede cambiar sin que se vea.
        self.contar(momento, Contador::perder_referencia);
        self.lotes.clear();
        self.seguido = None;
        self.cronometro.pausar(origen, momento);
        self.hechos_pendientes
            .push(Hecho::PausaEmpieza { origen, momento });
    }

    fn quitar_pausa(&mut self, momento: i64) {
        if !self.corre() {
            self.cronometro.reanudar(momento);
            self.empezar_seguido(momento);
            self.hechos_pendientes.push(Hecho::PausaTermina { momento });
        }
    }

    /// Empieza a medir un rato sin parar, si no había ya uno.
    fn empezar_seguido(&mut self, momento: i64) {
        self.seguido.get_or_insert(Seguido {
            desde: momento,
            escrito: false,
        });
    }

    /// Anota el programa que está delante, si es distinto del que había.
    fn poner_tramo(&mut self, lugar: Option<Lugar>, momento: i64) {
        if self.tramo == lugar {
            return;
        }
        if self.tramo.is_some() {
            self.hechos_pendientes.push(Hecho::TramoTermina { momento });
        }
        if let Some(lugar) = &lugar {
            self.hechos_pendientes.push(Hecho::TramoEmpieza {
                lugar: lugar.clone(),
                momento,
            });
        }
        self.tramo = lugar;
    }

    // --- Metas y palabras ---

    fn revisar_meta_de_tiempo(&mut self, ahora: i64) {
        // Dentro del margen aún no se sabe si ese tiempo contará.
        if !self.corre() || self.salida.is_some() {
            return;
        }
        let trabajado = self.cronometro.trabajado(ahora);
        if let Some(momento) = self.metas.revisar_tiempo(trabajado, ahora) {
            self.anotar_meta(Meta::Tiempo, momento);
        }
    }

    fn anotar_meta(&mut self, meta: Meta, momento: i64) {
        self.hechos_pendientes
            .push(Hecho::MetaAlcanzada { meta, momento });
        self.alarmas.push(meta);
        // Las palabras de antes y de después de la meta van en filas distintas.
        self.lotes.clear();
        self.ultimo_corte = Some(momento);
    }

    /// Se deja el programa actual: su palabra a medias se da por terminada.
    fn dejar_texto(&mut self, ahora: i64) {
        self.contar(ahora, Contador::cerrar_palabra);
        // Si cuentan todos los programas, el contador es común y el texto, otro.
        if self.lugar.foco == Foco::Escritura(None) {
            self.contar(ahora, Contador::perder_referencia);
        }
    }

    /// Hace algo con el contador de la aplicación actual y apunta lo que ha cambiado.
    fn contar(&mut self, momento: i64, accion: impl FnOnce(&mut Contador)) {
        let Foco::Escritura(aplicacion) = self.lugar.foco else {
            return;
        };
        if !self.corre() {
            return;
        }

        let contador = self.contadores.entry(aplicacion).or_default();
        let antes = contador.cifras();
        accion(contador);
        let cifras = contador.cifras().desde(&antes);
        if cifras.vacias() {
            return;
        }
        self.apuntar(aplicacion, cifras, momento);
        if let Some(seguido) = &mut self.seguido {
            seguido.escrito |= cifras.escritas > 0;
        }

        let avance = self.cifras().avance();
        if let Some(momento) = self.metas.revisar_palabras(avance, momento) {
            self.anotar_meta(Meta::Palabras, momento);
        }
    }

    /// Suma unas cifras al lote abierto de su aplicación, o empieza otro.
    fn apuntar(&mut self, aplicacion: Option<i64>, cifras: Cifras, ahora: i64) {
        let abierto = self.lotes.get(&aplicacion).copied();
        let momento = match abierto {
            Some(momento) if momento.div_euclid(60) == ahora.div_euclid(60) => momento,
            _ => self
                .ultimo_corte
                .map_or(ahora, |corte| ahora.max(corte + 1)),
        };
        self.lotes.insert(aplicacion, momento);

        let mismo = self
            .palabras_pendientes
            .iter_mut()
            .find(|lote| lote.momento == momento && lote.aplicacion == aplicacion);
        match mismo {
            Some(lote) => lote.cifras += cifras,
            None => self.palabras_pendientes.push(Lote {
                momento,
                aplicacion,
                cifras,
            }),
        }
    }
}

/// Si un programa no es de la sesión.
fn es_de_fuera(lugar: &Lugar) -> bool {
    matches!(lugar.foco, Foco::Propio | Foco::Fuera | Foco::Bloqueo)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const OBSIDIAN: Foco = Foco::Escritura(Some(1));
    const WORD: Foco = Foco::Escritura(Some(2));
    const DICCIONARIO: Foco = Foco::Apoyo(3);

    const PAUSAR: Condiciones = Condiciones {
        al_salir: AlSalir::Pausar,
        margen: 5,
        reanudar_al_volver: true,
    };

    fn sin_metas() -> Sesion {
        Sesion::iniciar(PAUSAR, Metas::default(), 0)
    }

    fn lugar(foco: Foco) -> Lugar {
        Lugar {
            foco,
            programa: None,
            web: None,
        }
    }

    fn fuera(programa: &str) -> Lugar {
        Lugar {
            foco: Foco::Fuera,
            programa: Some(programa.into()),
            web: None,
        }
    }

    /// Una sesión que ya está en Obsidian desde el segundo 0.
    fn en_obsidian() -> Sesion {
        let mut sesion = sin_metas();
        sesion.cambiar_lugar(lugar(OBSIDIAN), 0);
        sesion.dar_por_guardado();
        sesion
    }

    /// Deja pasar el tiempo como en la aplicación: con una revisión cada 10 segundos.
    fn pasar(sesion: &mut Sesion, desde: i64, hasta: i64) {
        for momento in (desde..hasta).step_by(10) {
            sesion.avanzar(momento);
        }
        sesion.avanzar(hasta);
    }

    fn escribir_palabra(sesion: &mut Sesion, ahora: i64) {
        sesion.pulsar(ClaseTecla::Letra, ahora);
        sesion.pulsar(ClaseTecla::Separador, ahora);
    }

    fn lote(momento: i64, aplicacion: Option<i64>, escritas: u32) -> Lote {
        Lote {
            momento,
            aplicacion,
            cifras: Cifras {
                escritas,
                ..Cifras::default()
            },
        }
    }

    // --- Salidas ---

    #[test]
    fn una_salida_mas_corta_que_el_margen_no_consta() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(fuera("Chrome"), 10);
        assert_eq!(sesion.proximo_aviso(10), Some(5));
        assert!(!sesion.contando());
        sesion.avanzar(14);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 14);
        assert!(sesion.contando());
        assert_eq!(sesion.trabajado(20), 20);
        assert!(sesion.hechos_pendientes().is_empty());
    }

    #[test]
    fn una_salida_larga_pausa_desde_que_empezo_y_volver_reanuda() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(fuera("Chrome"), 10);
        sesion.avanzar(15);
        assert_eq!(
            sesion.trabajado(15),
            10,
            "retrocede hasta el momento de salir"
        );
        assert_eq!(sesion.salido_a(), Some("Chrome"));
        assert_eq!(
            sesion.proximo_aviso(15),
            None,
            "en pausa no hay que despertarse"
        );
        sesion.cambiar_lugar(lugar(OBSIDIAN), 100);
        assert!(sesion.contando());
        assert_eq!(sesion.trabajado(110), 20);
        assert_eq!(
            sesion.hechos_pendientes(),
            [
                Hecho::TramoTermina { momento: 10 },
                Hecho::TramoEmpieza {
                    lugar: fuera("Chrome"),
                    momento: 10
                },
                Hecho::PausaEmpieza {
                    origen: OrigenPausa::Salida,
                    momento: 10
                },
                Hecho::PausaTermina { momento: 100 },
                Hecho::TramoTermina { momento: 100 },
                Hecho::TramoEmpieza {
                    lugar: lugar(OBSIDIAN),
                    momento: 100
                },
            ]
        );
    }

    #[test]
    fn el_margen_cuenta_desde_el_primer_programa_de_fuera() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(fuera("Explorador"), 10);
        sesion.cambiar_lugar(fuera("Chrome"), 13);
        assert_eq!(sesion.proximo_aviso(13), Some(2));
        sesion.avanzar(15);
        assert_eq!(sesion.trabajado(15), 10);
        // Cada programa se queda con su rato
        for (programa, momento) in [("Explorador", 10), ("Chrome", 13)] {
            assert!(sesion.hechos_pendientes().contains(&Hecho::TramoEmpieza {
                lugar: fuera(programa),
                momento
            }));
        }
    }

    #[test]
    fn pasar_de_un_programa_de_fuera_a_otro_es_otro_tramo_y_la_misma_pausa() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(fuera("Chrome"), 10);
        sesion.avanzar(15);
        sesion.cambiar_lugar(fuera("WhatsApp"), 40);
        let hechos = sesion.hechos_pendientes();
        let pausas = hechos
            .iter()
            .filter(|hecho| matches!(hecho, Hecho::PausaEmpieza { .. }))
            .count();
        assert_eq!(pausas, 1);
        assert_eq!(
            hechos.last(),
            Some(&Hecho::TramoEmpieza {
                lugar: fuera("WhatsApp"),
                momento: 40
            })
        );
    }

    #[test]
    fn solo_registrar_anota_la_salida_y_el_tiempo_sigue() {
        let registrar = Condiciones {
            al_salir: AlSalir::Registrar,
            ..PAUSAR
        };
        let mut sesion = Sesion::iniciar(registrar, Metas::default(), 0);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 0);
        sesion.cambiar_lugar(fuera("Chrome"), 10);
        pasar(&mut sesion, 10, 60);
        assert!(sesion.corre());
        assert!(!sesion.contando(), "fuera no se cuentan palabras");
        assert_eq!(sesion.trabajado(60), 60);
        assert!(sesion.hechos_pendientes().contains(&Hecho::TramoEmpieza {
            lugar: fuera("Chrome"),
            momento: 10
        }));
    }

    #[test]
    fn cambiar_entre_aplicaciones_de_la_sesion_no_es_salir() {
        let mut sesion = en_obsidian();
        for (foco, momento) in [(WORD, 10), (DICCIONARIO, 20), (OBSIDIAN, 30)] {
            sesion.cambiar_lugar(lugar(foco), momento);
            assert!(sesion.corre());
        }
        assert_eq!(sesion.trabajado(40), 40);
    }

    #[test]
    fn en_una_aplicacion_de_apoyo_corre_el_tiempo_pero_no_se_cuenta() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(lugar(DICCIONARIO), 10);
        escribir_palabra(&mut sesion, 11);
        assert!(sesion.corre() && !sesion.contando());
        assert_eq!(sesion.cifras().escritas, 0);
    }

    #[test]
    fn usar_esta_aplicacion_pausa_tras_el_margen_y_volver_reanuda() {
        let mut sesion = en_obsidian();
        // Un clic rápido en el widget no pausa.
        sesion.cambiar_lugar(lugar(Foco::Propio), 10);
        sesion.avanzar(14);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 14);
        assert!(sesion.corre());
        assert_eq!(sesion.trabajado(14), 14);

        // Dejarla delante, sí. La pausa cuenta desde que se entró en ella.
        pasar(&mut sesion, 14, 60);
        sesion.cambiar_lugar(lugar(Foco::Propio), 60);
        sesion.avanzar(65);
        assert_eq!(sesion.pausa().unwrap().origen, OrigenPausa::Salida);
        assert_eq!(sesion.trabajado(100), 60);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 100);
        assert!(sesion.corre());
    }

    #[test]
    fn tras_iniciar_o_reanudar_arranca_al_entrar_aunque_espere_a_un_clic() {
        let condiciones = Condiciones {
            margen: 0,
            reanudar_al_volver: false,
            ..PAUSAR
        };
        let mut sesion = Sesion::iniciar(condiciones, Metas::default(), 0);
        // Se ha pulsado «Iniciar» en el widget, que sigue delante.
        sesion.cambiar_lugar(lugar(Foco::Propio), 0);
        assert!(!sesion.corre());
        assert!(sesion.admite_teclado());
        sesion.cambiar_lugar(lugar(OBSIDIAN), 10);
        assert!(sesion.corre());

        // Después, al salir y volver, espera al clic.
        sesion.cambiar_lugar(lugar(Foco::Propio), 20);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 30);
        assert!(!sesion.corre());
        sesion.reanudar(40);
        sesion.cambiar_lugar(lugar(Foco::Propio), 40);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 50);
        assert!(sesion.corre());
    }

    #[test]
    fn pausar_desde_el_widget_es_una_pausa_a_mano_y_no_un_programa() {
        let mut sesion = en_obsidian();
        sesion.dar_por_guardado();
        sesion.cambiar_lugar(lugar(Foco::Propio), 10);
        sesion.pausar(12);
        sesion.avanzar(100);
        assert_eq!(sesion.trabajado(100), 12);
        let tramos = sesion
            .hechos_pendientes()
            .iter()
            .filter(|hecho| matches!(hecho, Hecho::TramoEmpieza { .. }));
        assert_eq!(tramos.count(), 0);
    }

    #[test]
    fn sin_saber_que_hay_delante_el_tiempo_sigue() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(lugar(Foco::Desconocido), 10);
        pasar(&mut sesion, 10, 60);
        assert!(sesion.corre());
        assert!(!sesion.contando());
    }

    #[test]
    fn empezar_fuera_espera_en_pausa_y_apunta_el_programa() {
        let mut sesion = sin_metas();
        sesion.cambiar_lugar(fuera("Chrome"), 0);
        sesion.avanzar(5);
        assert_eq!(sesion.trabajado(5), 0);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 60);
        assert_eq!(sesion.trabajado(70), 10);
        assert!(sesion.hechos_pendientes().contains(&Hecho::TramoEmpieza {
            lugar: fuera("Chrome"),
            momento: 0
        }));
    }

    #[test]
    fn bloquear_el_equipo_pausa_al_momento() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(lugar(Foco::Bloqueo), 10);
        assert!(!sesion.corre());
        sesion.cambiar_lugar(lugar(OBSIDIAN), 50);
        assert_eq!(sesion.trabajado(50), 10);
    }

    #[test]
    fn si_no_se_reanuda_sola_espera_a_un_clic() {
        let esperar = Condiciones {
            reanudar_al_volver: false,
            ..PAUSAR
        };
        let mut sesion = Sesion::iniciar(esperar, Metas::default(), 0);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 0);
        sesion.cambiar_lugar(fuera("Chrome"), 10);
        sesion.avanzar(15);
        assert!(!sesion.admite_teclado());
        sesion.cambiar_lugar(lugar(OBSIDIAN), 30);
        assert!(!sesion.corre());
        sesion.reanudar(40);
        assert_eq!(sesion.trabajado(50), 20);
    }

    // --- Pausas a mano ---

    #[test]
    fn una_pausa_a_mano_no_se_reanuda_sola_ni_cuenta_palabras() {
        let mut sesion = en_obsidian();
        sesion.pausar(10);
        assert!(!sesion.admite_teclado());
        sesion.cambiar_lugar(fuera("Chrome"), 20);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 30);
        escribir_palabra(&mut sesion, 31);
        assert!(!sesion.corre());
        assert_eq!(sesion.cifras().escritas, 0);

        sesion.reanudar(100);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 100);
        escribir_palabra(&mut sesion, 105);
        assert_eq!(sesion.trabajado(110), 20);
        assert_eq!(sesion.cifras().escritas, 1);
    }

    #[test]
    fn en_una_pausa_a_mano_se_apunta_cada_programa() {
        let mut sesion = en_obsidian();
        sesion.pausar(10);
        sesion.cambiar_lugar(fuera("Chrome"), 20);
        sesion.suspender(50);
        sesion.cambiar_lugar(fuera("Chrome"), 900);
        let tramos: Vec<(Option<&str>, i64)> = sesion
            .hechos_pendientes()
            .iter()
            .filter_map(|hecho| match hecho {
                Hecho::TramoEmpieza { lugar, momento } => {
                    Some((lugar.programa.as_deref(), *momento))
                }
                _ => None,
            })
            .collect();
        assert_eq!(
            tramos,
            [
                (Some("Chrome"), 20),
                (Some(SUSPENSION), 50),
                (Some("Chrome"), 900)
            ]
        );
        assert_eq!(sesion.trabajado(900), 10);
    }

    #[test]
    fn pausar_dentro_del_margen_apunta_lo_de_fuera_desde_la_pausa() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(fuera("Chrome"), 10);
        sesion.pausar(12);
        assert_eq!(sesion.trabajado(60), 12);
        assert_eq!(
            sesion.hechos_pendientes().last(),
            Some(&Hecho::TramoEmpieza {
                lugar: fuera("Chrome"),
                momento: 12
            })
        );
    }

    #[test]
    fn pausar_durante_una_salida_la_convierte_en_manual() {
        let mut sesion = en_obsidian();
        sesion.cambiar_lugar(fuera("Chrome"), 10);
        sesion.avanzar(15);
        sesion.pausar(20);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 30);
        assert!(!sesion.corre());
        assert_eq!(sesion.trabajado(30), 10);
    }

    #[test]
    fn pausar_cuenta_la_palabra_a_medias() {
        let mut sesion = en_obsidian();
        sesion.pulsar(ClaseTecla::Letra, 5);
        sesion.pausar(6);
        assert_eq!(sesion.palabras_pendientes(), [lote(6, Some(1), 1)]);
    }

    // --- Suspensión ---

    #[test]
    fn el_tiempo_suspendido_no_cuenta_y_se_reanuda_al_volver() {
        let mut sesion = en_obsidian();
        sesion.suspender(10);
        assert_eq!(
            sesion.pausa().map(|pausa| pausa.origen),
            Some(OrigenPausa::Suspension)
        );
        sesion.cambiar_lugar(lugar(OBSIDIAN), 5_000);
        assert_eq!(sesion.trabajado(5_010), 20);
    }

    #[test]
    fn una_suspension_sin_aviso_se_descubre_por_el_hueco() {
        let mut sesion = en_obsidian();
        pasar(&mut sesion, 0, 20);
        escribir_palabra(&mut sesion, 5_000);
        assert_eq!(sesion.trabajado(5_010), 30);
        assert_eq!(sesion.cifras().escritas, 1);
        assert!(sesion.hechos_pendientes().contains(&Hecho::PausaEmpieza {
            origen: OrigenPausa::Suspension,
            momento: 20
        }));
    }

    #[test]
    fn suspender_en_pausa_a_mano_no_cambia_nada() {
        let mut sesion = en_obsidian();
        sesion.pausar(10);
        sesion.suspender(20);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 500);
        assert!(!sesion.corre());
    }

    // --- Concentración ---

    #[test]
    fn la_concentracion_cuenta_desde_que_se_entra_y_pide_haber_escrito() {
        let mut sesion = en_obsidian();
        pasar(&mut sesion, 0, 1_500);
        assert_eq!(sesion.minutos_seguidos(1_500), None);
        escribir_palabra(&mut sesion, 1_500);
        assert_eq!(sesion.minutos_seguidos(1_500), Some(25));
    }

    #[test]
    fn una_salida_corta_no_corta_la_concentracion_y_una_larga_si() {
        let mut sesion = en_obsidian();
        escribir_palabra(&mut sesion, 10);
        pasar(&mut sesion, 10, 60);
        sesion.cambiar_lugar(fuera("Chrome"), 60);
        assert_eq!(sesion.minutos_seguidos(62), None, "aún no se sabe");
        sesion.cambiar_lugar(lugar(OBSIDIAN), 63);
        pasar(&mut sesion, 63, 120);
        assert_eq!(sesion.minutos_seguidos(120), Some(2));

        sesion.cambiar_lugar(fuera("Chrome"), 120);
        sesion.avanzar(130);
        assert_eq!(sesion.minutos_seguidos(130), None);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 180);
        escribir_palabra(&mut sesion, 181);
        assert_eq!(sesion.minutos_seguidos(240), Some(1));
    }

    #[test]
    fn pausar_corta_la_concentracion_y_consultar_una_de_apoyo_no() {
        let mut sesion = en_obsidian();
        escribir_palabra(&mut sesion, 1);
        sesion.cambiar_lugar(lugar(DICCIONARIO), 30);
        sesion.cambiar_lugar(lugar(WORD), 60);
        assert_eq!(sesion.minutos_seguidos(60), Some(1));
        sesion.pausar(60);
        assert_eq!(sesion.minutos_seguidos(70), None);
        sesion.reanudar(80);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 80);
        escribir_palabra(&mut sesion, 81);
        assert_eq!(sesion.minutos_seguidos(140), Some(1));
    }

    #[test]
    fn sin_pausar_al_salir_la_salida_tambien_corta_la_concentracion() {
        let registrar = Condiciones {
            al_salir: AlSalir::Registrar,
            ..PAUSAR
        };
        let mut sesion = Sesion::iniciar(registrar, Metas::default(), 0);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 0);
        escribir_palabra(&mut sesion, 1);
        sesion.cambiar_lugar(fuera("Chrome"), 60);
        sesion.avanzar(70);
        assert!(sesion.corre());
        assert_eq!(sesion.minutos_seguidos(70), None);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 120);
        escribir_palabra(&mut sesion, 121);
        assert_eq!(sesion.minutos_seguidos(180), Some(1));
    }

    // --- Metas ---

    fn con_metas(segundos: i64, palabras: i64) -> Sesion {
        let metas = Metas {
            segundos: Some(segundos),
            palabras: Some(palabras),
            ..Metas::default()
        };
        let mut sesion = Sesion::iniciar(PAUSAR, metas, 0);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 0);
        sesion
    }

    #[test]
    fn cada_meta_avisa_una_vez_y_el_tiempo_sigue() {
        let mut sesion = con_metas(60, 2);
        assert_eq!(sesion.proximo_aviso(0), Some(60));
        escribir_palabra(&mut sesion, 10);
        escribir_palabra(&mut sesion, 20);
        assert_eq!(sesion.tomar_alarmas(), [Meta::Palabras]);
        pasar(&mut sesion, 20, 62);
        assert_eq!(sesion.tomar_alarmas(), [Meta::Tiempo]);
        assert_eq!(sesion.metas().tiempo_en, Some(60));
        pasar(&mut sesion, 62, 100);
        assert!(sesion.tomar_alarmas().is_empty());
        assert_eq!(sesion.trabajado(100), 100);
    }

    #[test]
    fn la_meta_de_tiempo_no_se_alcanza_en_una_salida_que_acaba_en_pausa() {
        let mut sesion = con_metas(12, 99);
        sesion.cambiar_lugar(fuera("Chrome"), 10);
        sesion.avanzar(13);
        sesion.avanzar(15);
        assert!(sesion.tomar_alarmas().is_empty());
        sesion.cambiar_lugar(lugar(OBSIDIAN), 100);
        sesion.avanzar(102);
        assert_eq!(sesion.tomar_alarmas(), [Meta::Tiempo]);
        assert_eq!(sesion.metas().tiempo_en, Some(102));
    }

    #[test]
    fn la_meta_separa_las_palabras_de_antes_y_de_despues() {
        let mut sesion = con_metas(30, 99);
        escribir_palabra(&mut sesion, 5);
        escribir_palabra(&mut sesion, 29);
        escribir_palabra(&mut sesion, 30);
        escribir_palabra(&mut sesion, 45);
        assert_eq!(
            sesion.palabras_pendientes(),
            [lote(5, Some(1), 2), lote(31, Some(1), 2)]
        );
    }

    #[test]
    fn al_continuar_no_repite_las_metas_ya_alcanzadas() {
        let metas = Metas {
            segundos: Some(60),
            palabras: Some(3),
            tiempo_en: Some(60),
            palabras_en: None,
            ..Metas::default()
        };
        let anterior = Anterior {
            inicio: 0,
            pausado: 900,
            cifras: Cifras {
                escritas: 2,
                ..Cifras::default()
            },
        };
        let mut sesion = Sesion::continuar(PAUSAR, metas, anterior, 1_000);
        assert_eq!(sesion.trabajado(1_000), 100);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 1_000);
        escribir_palabra(&mut sesion, 1_001);
        assert_eq!(sesion.tomar_alarmas(), [Meta::Palabras]);
        assert_eq!(sesion.cifras().escritas, 3);
    }

    // --- Palabras ---

    #[test]
    fn solo_cuenta_con_una_aplicacion_de_escritura_delante() {
        let mut sesion = sin_metas();
        escribir_palabra(&mut sesion, 0);
        assert!(!sesion.contando());
        sesion.cambiar_lugar(lugar(OBSIDIAN), 1);
        escribir_palabra(&mut sesion, 1);
        sesion.cambiar_lugar(fuera("Chrome"), 2);
        escribir_palabra(&mut sesion, 2);
        assert_eq!(sesion.cifras().escritas, 1);
    }

    #[test]
    fn cada_aplicacion_recuerda_su_propio_texto() {
        let mut sesion = en_obsidian();
        escribir_palabra(&mut sesion, 1);
        sesion.cambiar_lugar(lugar(WORD), 2);
        // En Word no hay nada conocido: esto no borra la palabra de Obsidian
        sesion.pulsar(ClaseTecla::Retroceso, 2);
        sesion.pulsar(ClaseTecla::Retroceso, 2);
        assert_eq!(sesion.cifras().borradas, 0);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 3);
        sesion.pulsar(ClaseTecla::Retroceso, 3);
        sesion.pulsar(ClaseTecla::Retroceso, 3);
        assert_eq!(sesion.cifras().borradas, 1);
    }

    #[test]
    fn lo_pendiente_se_agrupa_por_minuto_y_aplicacion() {
        let mut sesion = sin_metas();
        sesion.cambiar_lugar(lugar(OBSIDIAN), 0);
        for momento in [40, 50, 61] {
            escribir_palabra(&mut sesion, momento);
        }
        sesion.cambiar_lugar(lugar(WORD), 65);
        escribir_palabra(&mut sesion, 66);
        sesion.cambiar_lugar(lugar(OBSIDIAN), 70);
        escribir_palabra(&mut sesion, 71);
        assert_eq!(
            sesion.palabras_pendientes(),
            [
                lote(40, Some(1), 2),
                lote(61, Some(1), 2),
                lote(66, Some(2), 1)
            ]
        );
        sesion.dar_por_guardado();
        assert!(sesion.palabras_pendientes().is_empty());
        assert_eq!(sesion.cifras().escritas, 5, "guardar no borra la cuenta");
        // Lo siguiente de ese minuto va a la misma fila, aunque ya se haya guardado
        escribir_palabra(&mut sesion, 80);
        assert_eq!(sesion.palabras_pendientes(), [lote(61, Some(1), 1)]);
    }

    #[test]
    fn salir_apunta_la_palabra_a_medias_en_la_aplicacion_que_se_deja() {
        let mut sesion = en_obsidian();
        sesion.pulsar(ClaseTecla::Letra, 5);
        sesion.cambiar_lugar(lugar(WORD), 5);
        assert_eq!(sesion.palabras_pendientes(), [lote(5, Some(1), 1)]);
    }
}
