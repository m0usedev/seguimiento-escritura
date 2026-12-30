//! Cambiar de día lo que hay en un objetivo: lo que toca y lo que ya se ha hecho.
//!
//! Las sesiones no se tocan nunca. Lo que se guarda es a qué día se apunta cada una en ese
//! objetivo, y `leer_historia` lo tiene en cuenta al leerlas. Todo lo que cambia algo devuelve
//! una `Vuelta`, con lo que había antes, para poder deshacerlo.

use std::collections::BTreeSet;

use nucleo::{intercambiar, juntar, Aporte, Dia, DiaMarcado, Marca, Periodo};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::objetivos::{
    leer_aportes, leer_dia, leer_libres, leer_marca, leer_marcadas, leer_uno, poner_marca,
    FichaObjetivo,
};
use crate::{Base, ErrorDatos, Resultado};

/// Lo hecho en una sesión un día, que es lo que se puede cambiar de sitio. Sin sesión, son las
/// palabras añadidas a mano ese día.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub struct Trozo {
    pub sesion: Option<i64>,
    /// Su día de verdad.
    pub dia: Dia,
}

/// Dónde se apunta un trozo en un objetivo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sitio {
    pub dia: Dia,
    /// Se ha quitado de ese día, así que no cuenta.
    pub quitado: bool,
}

/// Lo que había antes de un cambio, para deshacerlo. Vacía si no ha cambiado nada.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Vuelta {
    /// Un día libre de todos que se ha movido: dónde estaba y dónde está.
    pub libre_de_todos: Option<(Dia, Dia)>,
    pub objetivos: Vec<DeAntes>,
}

/// Lo que había antes en un objetivo. Solo está lo que ha cambiado.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DeAntes {
    pub objetivo: i64,
    pub marcas: Vec<(Dia, Option<Marca>)>,
    /// Sin sitio, el trozo estaba en su día.
    pub trozos: Vec<(Trozo, Option<Sitio>)>,
}

const LIBRE_DE_TODOS: &str =
    "Ese día es libre en todos los objetivos. Elige «Todos los objetivos» para moverlo.";
const ANTES_DE_EMPEZAR: &str = "Ese día es anterior al inicio del objetivo.";
const SIN_FINALIZAR: &str = "En ese día hay una sesión sin finalizar. Finalízala para cambiarlo.";
const DE_DOS_DIAS: &str =
    "Una sesión de esos días cuenta en dos a la vez. Desmárcala en «Sesiones entre dos días» para cambiarlos.";
const AUN_NO_HA_LLEGADO: &str =
    "Lo que ya has escrito no puede pasar a un día que aún no ha llegado.";
const NADA_QUE_MOVER: &str = "Ese objetivo no tiene nada ese día.";
const YA_ESTA_AHI: &str = "Ese objetivo ya está en ese día.";

impl Base {
    /// Cambia un día por otro: lo que toca y, si los dos han llegado ya, también lo hecho.
    ///
    /// Entre uno pasado y uno que no ha llegado solo se mueve lo que toca, y se suma a lo que
    /// hubiera en el otro: lo ya escrito no puede estar en el futuro.
    ///
    /// `objetivo` es en cuál; vacío, en todos los que están en marcha y habían empezado.
    pub fn mover_dia(
        &mut self,
        objetivo: Option<i64>,
        uno: Dia,
        otro: Dia,
        ahora: i64,
    ) -> Resultado<Vuelta> {
        let hoy = self.hoy(ahora)?;
        let de_todos = leer_libres(&self.conexion, None)?;
        let cambia_de_todos = de_todos.contains(&uno) != de_todos.contains(&otro);
        let cuales = match objetivo {
            Some(_) if de_todos.contains(&uno) || de_todos.contains(&otro) => {
                return Err(ErrorDatos::NoValido(LIBRE_DE_TODOS))
            }
            Some(id) => vec![(id, leer_uno(&self.conexion, id)?)],
            None => self.en_marcha()?,
        };
        let ha_empezado = |ficha: &FichaObjetivo| uno.min(otro) >= ficha.desde;
        if objetivo.is_some() && !cuales.iter().all(|(_, ficha)| ha_empezado(ficha)) {
            return Err(ErrorDatos::NoValido(ANTES_DE_EMPEZAR));
        }

        let transaccion = self.conexion.transaction()?;
        let mut vuelta = Vuelta::default();
        if objetivo.is_none() && cambia_de_todos {
            let (antes, ahora) = if de_todos.contains(&uno) {
                (uno, otro)
            } else {
                (otro, uno)
            };
            mover_libre_de_todos(&transaccion, antes, ahora)?;
            vuelta.libre_de_todos = Some((antes, ahora));
        }
        for (id, ficha) in &cuales {
            if !ha_empezado(ficha) {
                continue;
            }
            let mut dias = Dias::leer(&transaccion, *id, ficha)?;
            if uno.max(otro) <= hoy {
                dias.intercambiar_lo_hecho(uno, otro)?;
            }
            // Si lo que se mueve es el día libre de todos, basta con esa marca.
            if !cambia_de_todos {
                let marcas = (dias.marca(uno)?, dias.marca(otro)?);
                let (de_uno, de_otro) = if uno.min(otro) < hoy && uno.max(otro) > hoy {
                    juntar_en_el_que_se_suelta(marcas)
                } else {
                    intercambiar(marcas.0, marcas.1)
                };
                dias.marcar(uno, de_uno)?;
                dias.marcar(otro, de_otro)?;
            }
            dias.apuntar_en(&mut vuelta);
        }
        transaccion.commit()?;
        Ok(vuelta)
    }

    /// Lleva un objetivo de un día a otro. Si ya estaba allí, se suman lo que toca y lo hecho.
    pub fn mover_objetivo(
        &mut self,
        objetivo: i64,
        uno: Dia,
        otro: Dia,
        ahora: i64,
    ) -> Resultado<Vuelta> {
        if uno == otro {
            return Err(ErrorDatos::NoValido(YA_ESTA_AHI));
        }
        let hoy = self.hoy(ahora)?;
        let ficha = leer_uno(&self.conexion, objetivo)?;
        if uno.min(otro) < ficha.desde {
            return Err(ErrorDatos::NoValido(ANTES_DE_EMPEZAR));
        }
        let de_todos = leer_libres(&self.conexion, None)?;
        if de_todos.contains(&uno) || de_todos.contains(&otro) {
            return Err(ErrorDatos::NoValido(
                "Uno de esos días es libre en todos los objetivos. Quítale el día libre para moverlo.",
            ));
        }

        let transaccion = self.conexion.transaction()?;
        let mut dias = Dias::leer(&transaccion, objetivo, &ficha)?;
        let marcas = (dias.marca(uno)?, dias.marca(otro)?);
        let hay_trabajo = marcas.0.jornadas() > 0;
        let hay_hecho = !dias.hecho_en(uno).is_empty();
        if !hay_trabajo && !hay_hecho {
            return Err(ErrorDatos::NoValido(NADA_QUE_MOVER));
        }
        if !hay_trabajo && otro > hoy {
            return Err(ErrorDatos::NoValido(AUN_NO_HA_LLEGADO));
        }
        if otro <= hoy {
            dias.llevar_lo_hecho(uno, otro)?;
        }
        if hay_trabajo {
            let (de_uno, de_otro) = juntar(marcas.0, marcas.1);
            dias.marcar(uno, de_uno)?;
            dias.marcar(otro, de_otro)?;
        }
        let mut vuelta = Vuelta::default();
        dias.apuntar_en(&mut vuelta);
        transaccion.commit()?;
        Ok(vuelta)
    }

    /// Quita un objetivo de un día: ni toca nada ni cuenta lo que se haya hecho. Se devuelve
    /// quitándole el día libre.
    pub fn quitar_del_dia(&mut self, objetivo: i64, dia: Dia) -> Resultado<Vuelta> {
        let ficha = leer_uno(&self.conexion, objetivo)?;
        if dia < ficha.desde {
            return Err(ErrorDatos::NoValido(ANTES_DE_EMPEZAR));
        }
        let transaccion = self.conexion.transaction()?;
        let mut dias = Dias::leer(&transaccion, objetivo, &ficha)?;
        dias.quitar_lo_hecho(dia)?;
        dias.marcar(dia, Some(Marca::Libre))?;
        let mut vuelta = Vuelta::default();
        dias.apuntar_en(&mut vuelta);
        transaccion.commit()?;
        Ok(vuelta)
    }

    /// Lo deja todo como estaba antes de un cambio.
    pub fn deshacer_dias(&mut self, vuelta: &Vuelta) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        if let Some((antes, ahora)) = vuelta.libre_de_todos {
            mover_libre_de_todos(&transaccion, ahora, antes)?;
        }
        for uno in &vuelta.objetivos {
            for (dia, marca) in &uno.marcas {
                poner_marca(&transaccion, uno.objetivo, *dia, *marca)?;
            }
            for (trozo, sitio) in &uno.trozos {
                poner_sitio(&transaccion, uno.objetivo, *trozo, *sitio)?;
            }
        }
        transaccion.commit()?;
        Ok(())
    }
}

/// Entre un día pasado y uno que no ha llegado: el trabajo del primero se suma al segundo. Si
/// el primero no tiene, es que se quería traer el del segundo.
fn juntar_en_el_que_se_suelta(
    (uno, otro): (DiaMarcado, DiaMarcado),
) -> (Option<Marca>, Option<Marca>) {
    if uno.jornadas() > 0 {
        juntar(uno, otro)
    } else if otro.jornadas() > 0 {
        let (de_otro, de_uno) = juntar(otro, uno);
        (de_uno, de_otro)
    } else {
        (uno.marca, otro.marca)
    }
}

// --- Los días de un objetivo mientras se cambian ---

/// Lo que hay en los días de un objetivo, con la cuenta de lo que se va cambiando.
struct Dias<'a> {
    conexion: &'a Connection,
    id: i64,
    ficha: &'a FichaObjetivo,
    hecho: Vec<Hecho>,
    /// Las sesiones de dos días que cuentan también en el segundo, y cuál es.
    marcadas: Vec<(i64, Dia)>,
    antes: DeAntes,
}

/// Un trozo y dónde está apuntado.
#[derive(Clone, Copy)]
struct Hecho {
    trozo: Trozo,
    /// Vacío si está en su día.
    sitio: Option<Sitio>,
    finalizada: bool,
}

impl Hecho {
    fn esta_en(&self, dia: Dia) -> bool {
        match self.sitio {
            Some(sitio) => sitio.dia == dia && !sitio.quitado,
            None => self.trozo.dia == dia,
        }
    }
}

impl<'a> Dias<'a> {
    fn leer(conexion: &'a Connection, id: i64, ficha: &'a FichaObjetivo) -> Resultado<Self> {
        let sitios = leer_sitios(conexion, Some(id))?;
        let mut vistos = BTreeSet::new();
        let mut hecho = Vec::new();
        for aporte in leer_aportes(conexion, ficha)? {
            let trozo = trozo_de(&aporte, ficha.periodo);
            // Las palabras y el tiempo de una sesión vienen por separado.
            if vistos.insert(trozo) {
                hecho.push(Hecho {
                    trozo,
                    sitio: sitio_de(&sitios, trozo),
                    finalizada: aporte.finalizada,
                });
            }
        }
        Ok(Self {
            conexion,
            id,
            ficha,
            hecho,
            marcadas: leer_marcadas(conexion, Some(id))?,
            antes: DeAntes {
                objetivo: id,
                marcas: vec![],
                trozos: vec![],
            },
        })
    }

    fn marca(&self, dia: Dia) -> Resultado<DiaMarcado> {
        Ok(DiaMarcado {
            de_la_semana: self.ficha.semana[dia.de_la_semana()],
            marca: leer_marca(self.conexion, self.id, dia)?,
        })
    }

    /// Cambia la marca de un día y apunta la que tenía.
    fn marcar(&mut self, dia: Dia, marca: Option<Marca>) -> Resultado<()> {
        let antes = self.marca(dia)?.marca;
        if antes != marca {
            self.antes.marcas.push((dia, antes));
            poner_marca(self.conexion, self.id, dia, marca)?;
        }
        Ok(())
    }

    fn hecho_en(&self, dia: Dia) -> Vec<Hecho> {
        let suyos = self.hecho.iter().filter(|hecho| hecho.esta_en(dia));
        suyos.copied().collect()
    }

    fn intercambiar_lo_hecho(&mut self, uno: Dia, otro: Dia) -> Resultado<()> {
        // Primero se mira lo que hay en los dos: si no, lo recién llegado volvería a irse.
        let (de_uno, de_otro) = (self.hecho_en(uno), self.hecho_en(otro));
        self.comprobar(uno, &de_uno)?;
        self.comprobar(otro, &de_otro)?;
        self.apuntar(&de_uno, otro, false)?;
        self.apuntar(&de_otro, uno, false)
    }

    fn llevar_lo_hecho(&mut self, uno: Dia, otro: Dia) -> Resultado<()> {
        let suyos = self.hecho_en(uno);
        self.comprobar(uno, &suyos)?;
        self.apuntar(&suyos, otro, false)
    }

    fn quitar_lo_hecho(&mut self, dia: Dia) -> Resultado<()> {
        let suyos = self.hecho_en(dia);
        self.comprobar(dia, &suyos)?;
        self.apuntar(&suyos, dia, true)
    }

    /// Falla si lo hecho ese día no se puede cambiar de sitio: porque la sesión sigue abierta,
    /// y seguiría sumando, o porque cuenta en dos días a la vez.
    fn comprobar(&self, dia: Dia, suyos: &[Hecho]) -> Resultado<()> {
        if suyos.iter().any(|hecho| !hecho.finalizada) {
            return Err(ErrorDatos::NoValido(SIN_FINALIZAR));
        }
        let en_dos_dias = self.marcadas.iter().any(|(sesion, segundo)| {
            *segundo == dia || suyos.iter().any(|uno| uno.trozo.sesion == Some(*sesion))
        });
        if self.ficha.periodo == Periodo::Diario && en_dos_dias {
            return Err(ErrorDatos::NoValido(DE_DOS_DIAS));
        }
        Ok(())
    }

    /// Apunta unos trozos a un día, o los quita de él, y guarda dónde estaban.
    fn apuntar(&mut self, trozos: &[Hecho], dia: Dia, quitado: bool) -> Resultado<()> {
        for Hecho { trozo, sitio, .. } in trozos {
            // El que vuelve a su día no necesita que se guarde nada.
            let nuevo = (quitado || trozo.dia != dia).then_some(Sitio { dia, quitado });
            self.antes.trozos.push((*trozo, *sitio));
            poner_sitio(self.conexion, self.id, *trozo, nuevo)?;
        }
        Ok(())
    }

    /// Añade a la vuelta lo que ha cambiado en este objetivo, si ha cambiado algo.
    fn apuntar_en(self, vuelta: &mut Vuelta) {
        if !self.antes.marcas.is_empty() || !self.antes.trozos.is_empty() {
            vuelta.objetivos.push(self.antes);
        }
    }
}

// --- Dónde está apuntado cada trozo ---

/// En los diarios, una sesión es entera del día en que empezó. En los demás, cada día lo suyo.
fn trozo_de(aporte: &Aporte, periodo: Periodo) -> Trozo {
    Trozo {
        sesion: aporte.sesion,
        dia: match periodo {
            Periodo::Diario => aporte.empezo,
            _ => aporte.dia,
        },
    }
}

fn sitio_de(sitios: &[(Trozo, Sitio)], trozo: Trozo) -> Option<Sitio> {
    let suyo = sitios.iter().find(|(otro, _)| *otro == trozo);
    suyo.map(|(_, sitio)| *sitio)
}

/// Pone cada aporte en el día en el que se ha apuntado, y deja fuera los quitados.
pub(crate) fn recolocar(
    aportes: Vec<Aporte>,
    sitios: &[(Trozo, Sitio)],
    periodo: Periodo,
) -> Vec<Aporte> {
    let recolocar_uno = |aporte: Aporte| match sitio_de(sitios, trozo_de(&aporte, periodo)) {
        None => Some(aporte),
        Some(sitio) if sitio.quitado => None,
        Some(sitio) => {
            // Si era la segunda parte de una sesión y no sale de su semana o de su mes, sigue
            // siendo de la misma sesión. Si no, es como si hubiera empezado ese día.
            let sigue = periodo != Periodo::Diario
                && aporte.empezo < aporte.dia
                && periodo.alrededor_de(aporte.dia) == periodo.alrededor_de(sitio.dia);
            Some(Aporte {
                empezo: if sigue { aporte.empezo } else { sitio.dia },
                dia: sitio.dia,
                ..aporte
            })
        }
    };
    aportes.into_iter().filter_map(recolocar_uno).collect()
}

/// Todo lo que está apuntado a otro día, o quitado, en un objetivo.
pub(crate) fn leer_sitios(
    conexion: &Connection,
    objetivo: Option<i64>,
) -> Resultado<Vec<(Trozo, Sitio)>> {
    let mut consulta = conexion.prepare(
        "SELECT sesion_id, dia, a, quitado FROM objetivo_traslado WHERE objetivo_id = ?1",
    )?;
    let filas = consulta.query_map([objetivo], |fila| {
        Ok((
            fila.get(0)?,
            fila.get::<_, String>(1)?,
            fila.get::<_, String>(2)?,
            fila.get(3)?,
        ))
    })?;
    filas
        .map(|fila| {
            let (sesion, dia, a, quitado) = fila?;
            let trozo = Trozo {
                sesion,
                dia: leer_dia(&dia)?,
            };
            let dia = leer_dia(&a)?;
            Ok((trozo, Sitio { dia, quitado }))
        })
        .collect()
}

/// Guarda dónde se apunta un trozo. Sin sitio, vuelve a su día.
fn poner_sitio(
    conexion: &Connection,
    objetivo: i64,
    trozo: Trozo,
    sitio: Option<Sitio>,
) -> Resultado<()> {
    let dia = trozo.dia.to_string();
    conexion.execute(
        "DELETE FROM objetivo_traslado WHERE objetivo_id = ?1 AND sesion_id IS ?2 AND dia = ?3",
        params![objetivo, trozo.sesion, dia],
    )?;
    if let Some(sitio) = sitio {
        conexion.execute(
            "INSERT INTO objetivo_traslado (objetivo_id, sesion_id, dia, a, quitado)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                objetivo,
                trozo.sesion,
                dia,
                sitio.dia.to_string(),
                sitio.quitado
            ],
        )?;
    }
    Ok(())
}

/// Devuelve a un día lo que se había quitado de él.
pub(crate) fn devolver_lo_quitado(conexion: &Connection, objetivo: i64, dia: Dia) -> Resultado<()> {
    let suyos: Vec<_> = leer_sitios(conexion, Some(objetivo))?
        .into_iter()
        .filter(|(_, sitio)| sitio.quitado && sitio.dia == dia)
        .collect();
    for (trozo, sitio) in suyos {
        let quitado = false;
        let nuevo = (trozo.dia != dia).then_some(Sitio { quitado, ..sitio });
        poner_sitio(conexion, objetivo, trozo, nuevo)?;
    }
    Ok(())
}

fn mover_libre_de_todos(conexion: &Connection, antes: Dia, ahora: Dia) -> Resultado<()> {
    conexion.execute(
        "UPDATE dia_libre SET dia = ?2 WHERE objetivo_id IS NULL AND dia = ?1",
        params![antes.to_string(), ahora.to_string()],
    )?;
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::objetivos::pruebas::{dia, ficha, manana, momento, sesion};
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;
    use nucleo::{Medida, Plazo};

    /// Hoy es jueves 24. Con una sesión el martes, de 600 palabras, y otra el miércoles, de 200.
    fn con_dos_sesiones() -> (Base, i64, i64) {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        manana(&mut base, novela, "2026-12-22", 600);
        manana(&mut base, novela, "2026-12-23", 200);
        let ahora = momento(&base, "2026-12-24 09:00:00");
        (base, novela, ahora)
    }

    const MARTES: &str = "2026-12-22";
    const MIERCOLES: &str = "2026-12-23";
    const VIERNES: &str = "2026-12-25";

    /// Del martes 22 al viernes 25: lo hecho y el trabajo de cuántos días hay en cada uno.
    fn semana(base: &Base, id: i64, ahora: i64) -> Vec<(f64, i64)> {
        let mes = base
            .calendario_de_objetivo(id, dia("2026-12-01"), ahora)
            .unwrap();
        mes[21..25]
            .iter()
            .map(|uno| (uno.hecho, uno.jornadas))
            .collect()
    }

    #[test]
    fn dos_dias_pasados_se_cambian_con_lo_hecho_y_vuelven() {
        for periodo in [Periodo::Unico, Periodo::Diario, Periodo::Semanal] {
            let (mut base, _, ahora) = con_dos_sesiones();
            let una = ficha(periodo, 500.0);
            let id = base.guardar_objetivo(None, &una, ahora).unwrap();
            let otro = base.guardar_objetivo(None, &una, ahora).unwrap();
            let antes = [(600.0, 1), (200.0, 1), (0.0, 1), (0.0, 1)];
            let historial = base.historial(10).unwrap();
            assert_eq!(semana(&base, id, ahora), antes);

            let vuelta = base
                .mover_dia(Some(id), dia(MARTES), dia(MIERCOLES), ahora)
                .unwrap();
            let cambiados = [(200.0, 1), (600.0, 1), (0.0, 1), (0.0, 1)];
            assert_eq!(semana(&base, id, ahora), cambiados);
            // Ni las sesiones ni los demás objetivos se enteran.
            assert_eq!(semana(&base, otro, ahora), antes);
            assert_eq!(base.historial(10).unwrap(), historial);

            base.deshacer_dias(&vuelta).unwrap();
            assert_eq!(semana(&base, id, ahora), antes);
            // Cambiarlos dos veces tampoco deja nada apuntado.
            for _ in 0..2 {
                base.mover_dia(None, dia(MIERCOLES), dia(MARTES), ahora)
                    .unwrap();
            }
            assert_eq!(semana(&base, id, ahora), antes);
            assert!(leer_sitios(&base.conexion, Some(id)).unwrap().is_empty());
        }
    }

    #[test]
    fn lo_que_era_de_manana_queda_registrado_ayer() {
        let (mut base, _, ahora) = con_dos_sesiones();
        let mut una = ficha(Periodo::Unico, 1_600.0);
        una.plazos = vec![Plazo::Fecha(dia("2026-12-27"))];
        let id = base.guardar_objetivo(None, &una, ahora).unwrap();
        let vuelta = base
            .mover_dia(Some(id), dia(VIERNES), dia(MIERCOLES), ahora)
            .unwrap();
        assert_eq!(
            semana(&base, id, ahora),
            [(600.0, 1), (200.0, 2), (0.0, 1), (0.0, 0)]
        );
        // Quedan tres días para 800 palabras: hoy, el sábado y el domingo.
        let mes = base.calendario_de_objetivo(id, dia(MARTES), ahora).unwrap();
        let tocan: Vec<_> = mes.iter().filter_map(|uno| uno.previsto).collect();
        assert_eq!(tocan.len(), 3);

        base.deshacer_dias(&vuelta).unwrap();
        assert_eq!(
            semana(&base, id, ahora)[1..],
            [(200.0, 1), (0.0, 1), (0.0, 1)]
        );
        // Desde un día libre, lo que se quiere es traer el trabajo del otro.
        base.marcar_libres(Some(id), dia(MIERCOLES), dia(MIERCOLES), true)
            .unwrap();
        base.mover_dia(Some(id), dia(MIERCOLES), dia(VIERNES), ahora)
            .unwrap();
        assert_eq!(
            semana(&base, id, ahora)[1..],
            [(200.0, 1), (0.0, 1), (0.0, 0)]
        );
    }

    #[test]
    fn un_objetivo_llevado_a_otro_dia_se_suma() {
        let (mut base, _, ahora) = con_dos_sesiones();
        let diario = FichaObjetivo {
            medida: Medida::Tiempo,
            ..ficha(Periodo::Diario, 60.0)
        };
        let id = base.guardar_objetivo(None, &diario, ahora).unwrap();
        // Lo que toca: una hora hoy y otra mañana son dos mañana.
        base.mover_objetivo(id, dia("2026-12-24"), dia(VIERNES), ahora)
            .unwrap();
        let mes = base.calendario_de_objetivo(id, dia(MARTES), ahora).unwrap();
        assert_eq!((mes[23].previsto, mes[24].previsto), (None, Some(120.0)));
        // Lo hecho: media hora y media hora son una, de las dos que tocaban.
        let vuelta = base
            .mover_objetivo(id, dia(MARTES), dia(MIERCOLES), ahora)
            .unwrap();
        let mes = base.calendario_de_objetivo(id, dia(MARTES), ahora).unwrap();
        assert_eq!((mes[21].hecho, mes[21].jornadas), (0.0, 0));
        assert_eq!((mes[22].hecho, mes[22].jornadas), (60.0, 2));
        assert_eq!(mes[22].cumplido, Some(false));
        base.deshacer_dias(&vuelta).unwrap();
        assert_eq!(semana(&base, id, ahora)[..2], [(30.0, 1), (30.0, 1)]);
    }

    #[test]
    fn lo_escrito_no_pasa_a_un_dia_que_no_ha_llegado() {
        let (mut base, _, ahora) = con_dos_sesiones();
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Unico, 1_000.0), ahora)
            .unwrap();
        // Va lo que tocaba, y lo hecho se queda.
        base.mover_objetivo(id, dia(MARTES), dia(VIERNES), ahora)
            .unwrap();
        assert_eq!(semana(&base, id, ahora)[0], (600.0, 0));
        assert_eq!(semana(&base, id, ahora)[3], (0.0, 2));
        // Ya no queda nada que llevar allí.
        let otra_vez = base.mover_objetivo(id, dia(MARTES), dia(VIERNES), ahora);
        assert_eq!(otra_vez.unwrap_err().to_string(), AUN_NO_HA_LLEGADO);
        // Pero a otro día pasado sí.
        base.mover_objetivo(id, dia(MARTES), dia(MIERCOLES), ahora)
            .unwrap();
        assert_eq!(semana(&base, id, ahora)[..2], [(0.0, 0), (800.0, 1)]);
        let vacio = base.mover_objetivo(id, dia(MARTES), dia(MIERCOLES), ahora);
        assert_eq!(vacio.unwrap_err().to_string(), NADA_QUE_MOVER);
    }

    #[test]
    fn quitar_un_objetivo_de_un_dia_y_devolverlo() {
        for periodo in [Periodo::Unico, Periodo::Diario] {
            let (mut base, _, ahora) = con_dos_sesiones();
            let una = ficha(periodo, 1_000.0);
            let id = base.guardar_objetivo(None, &una, ahora).unwrap();
            let otro = base.guardar_objetivo(None, &una, ahora).unwrap();
            let antes = semana(&base, id, ahora);
            // Primero se lleva a otro día: al devolverlo tiene que volver ahí, no al suyo.
            base.mover_objetivo(id, dia(MARTES), dia(MIERCOLES), ahora)
                .unwrap();
            base.quitar_del_dia(id, dia(MIERCOLES)).unwrap();
            assert_eq!(semana(&base, id, ahora)[..2], [(0.0, 0), (0.0, 0)]);
            assert_eq!(semana(&base, otro, ahora), antes);

            base.marcar_libres(Some(id), dia(MIERCOLES), dia(MIERCOLES), false)
                .unwrap();
            assert_eq!(semana(&base, id, ahora)[..2], [(0.0, 0), (800.0, 1)]);

            let vuelta = base.quitar_del_dia(otro, dia(MARTES)).unwrap();
            assert_eq!(semana(&base, otro, ahora)[0], (0.0, 0));
            base.deshacer_dias(&vuelta).unwrap();
            assert_eq!(semana(&base, otro, ahora), antes);
        }
    }

    #[test]
    fn el_libre_de_todos_se_mueve_y_vuelve() {
        let (mut base, _, ahora) = con_dos_sesiones();
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Unico, 1_000.0), ahora)
            .unwrap();
        base.marcar_libres(None, dia(MARTES), dia(MARTES), true)
            .unwrap();
        let antes = semana(&base, id, ahora);
        let vuelta = base
            .mover_dia(None, dia(MARTES), dia(MIERCOLES), ahora)
            .unwrap();
        assert_eq!(semana(&base, id, ahora)[..2], [(200.0, 1), (600.0, 0)]);
        base.deshacer_dias(&vuelta).unwrap();
        assert_eq!(semana(&base, id, ahora), antes);
        let movido = base.mover_objetivo(id, dia(MIERCOLES), dia(MARTES), ahora);
        assert!(movido.is_err());
    }

    #[test]
    fn lo_que_no_se_puede_mover_no_cambia_nada() {
        let (mut base, novela, ahora) = con_dos_sesiones();
        let reciente = FichaObjetivo {
            desde: dia(MIERCOLES),
            ..ficha(Periodo::Diario, 500.0)
        };
        let id = base.guardar_objetivo(None, &reciente, ahora).unwrap();
        let motivo = |resultado: Resultado<Vuelta>| resultado.unwrap_err().to_string();
        let (martes, miercoles, hoy) = (dia(MARTES), dia(MIERCOLES), dia("2026-12-24"));
        assert_eq!(
            motivo(base.mover_dia(Some(id), martes, miercoles, ahora)),
            ANTES_DE_EMPEZAR
        );
        assert_eq!(motivo(base.quitar_del_dia(id, martes)), ANTES_DE_EMPEZAR);
        // En todos, se salta el que no había empezado.
        let vuelta = base.mover_dia(None, martes, miercoles, ahora).unwrap();
        assert_eq!(vuelta, Vuelta::default());

        // Una sesión de dos días que cuenta en los dos.
        let larga = sesion(
            &mut base,
            novela,
            None,
            ("2026-12-23 23:30:00", "2026-12-24 00:30:00"),
            &[
                ("2026-12-23 23:45:00", None, 100),
                ("2026-12-24 00:10:00", None, 50),
            ],
            &Cierre::default(),
        );
        base.marcar_compartida(id, larga, hoy, true).unwrap();
        let antes = semana(&base, id, ahora);
        assert_eq!(motivo(base.quitar_del_dia(id, miercoles)), DE_DOS_DIAS);
        assert_eq!(motivo(base.quitar_del_dia(id, hoy)), DE_DOS_DIAS);
        assert_eq!(semana(&base, id, ahora), antes);
        base.marcar_compartida(id, larga, hoy, false).unwrap();

        let opciones = Opciones::por_defecto(vec![]);
        base.iniciar_sesion(novela, None, &opciones, ahora).unwrap();
        // Sin nada escrito, la sesión todavía no cuenta en ningún día.
        let lote = nucleo::Lote {
            momento: ahora + 60,
            aplicacion: None,
            cifras: nucleo::Cifras {
                escritas: 10,
                ..nucleo::Cifras::default()
            },
        };
        let abierta = base.historial(1).unwrap()[0].id;
        base.guardar_avance(abierta, &[lote], &[], ahora + 60)
            .unwrap();
        assert_eq!(
            motivo(base.mover_dia(Some(id), hoy, miercoles, ahora)),
            SIN_FINALIZAR
        );
    }

    /// Una sesión de domingo a lunes, en un objetivo semanal: es entera de la primera semana.
    #[test]
    fn la_segunda_parte_de_una_sesion_no_cambia_de_semana_si_no_sale_de_ella() {
        let trozo = |empezo: &str, en: &str| Aporte {
            sesion: Some(1),
            empezo: dia(empezo),
            dia: dia(en),
            cantidad: 200.0,
            segundos: 0,
            escrito: true,
            finalizada: true,
        };
        let segunda = trozo("2026-12-20", "2026-12-21");
        let a = |donde: &str| {
            let suyo = trozo_de(&segunda, Periodo::Semanal);
            let sitio = Sitio {
                dia: dia(donde),
                quitado: false,
            };
            recolocar(vec![segunda], &[(suyo, sitio)], Periodo::Semanal).remove(0)
        };
        assert_eq!(a(MARTES), trozo("2026-12-20", MARTES));
        assert_eq!(a("2026-12-18"), trozo("2026-12-18", "2026-12-18"));
    }
}
