//! Los logros: los hitos de una sesión, los objetivos que se completan en ella y sus metas.
//!
//! Solo nacen de una sesión. Las palabras añadidas a mano y las correcciones no los crean ni
//! los quitan, porque se guardan sin pasar por `con_logros`.

use nucleo::{
    cifra_redonda, completados, concentracion, de_vuelta, es_escalon, juntar_pedidos, nuevos,
    pedido, queda_esta_semana, racha, semanas_redondas, Completado, Dia, EstadoObjetivo, Llevado,
    Medida, Parcial, Pedido, Periodo, Situacion, Superada,
};
use rusqlite::{params, Row, ToSql};
use serde::{Deserialize, Serialize};

use crate::objetivos::una_medida;
use crate::{Base, Resultado};

/// Qué se ha conseguido.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum TipoLogro {
    Hito,
    MetaTiempo,
    MetaPalabras,
    /// Lo que tocaba en el día.
    ObjetivoHoy,
    /// La meta de un objetivo, entera o la de su periodo.
    ObjetivoMeta,
    // Los de serie, que no hay que configurar.
    /// Días seguidos con todo hecho.
    RachaObjetivos,
    /// Días seguidos escribiendo.
    RachaEscritura,
    /// Una semana con todo hecho. El valor es cuántas van seguidas.
    SemanaRedonda,
    /// Minutos sin salir ni pausar.
    Concentracion,
    /// En palabras por hora.
    BuenRitmo,
    RecordDia,
    RecordSesion,
    /// En minutos.
    RecordDuracion,
    DiaGrande,
    SemanaEnAlza,
    /// El total de un proyecto.
    CifraRedonda,
    /// Los días que se ha estado sin escribir.
    DeVuelta,
    /// Un objetivo con retraso que vuelve a estar al día.
    Remontada,
}

/// Cada tipo, con el nombre con el que se guarda.
const TIPOS: [(TipoLogro, &str); 18] = [
    (TipoLogro::Hito, "hito"),
    (TipoLogro::MetaTiempo, "meta_tiempo"),
    (TipoLogro::MetaPalabras, "meta_palabras"),
    (TipoLogro::ObjetivoHoy, "objetivo_hoy"),
    (TipoLogro::ObjetivoMeta, "objetivo_meta"),
    (TipoLogro::RachaObjetivos, "racha_objetivos"),
    (TipoLogro::RachaEscritura, "racha_escritura"),
    (TipoLogro::SemanaRedonda, "semana_redonda"),
    (TipoLogro::Concentracion, "concentracion"),
    (TipoLogro::BuenRitmo, "buen_ritmo"),
    (TipoLogro::RecordDia, "record_dia"),
    (TipoLogro::RecordSesion, "record_sesion"),
    (TipoLogro::RecordDuracion, "record_duracion"),
    (TipoLogro::DiaGrande, "dia_grande"),
    (TipoLogro::SemanaEnAlza, "semana_en_alza"),
    (TipoLogro::CifraRedonda, "cifra_redonda"),
    (TipoLogro::DeVuelta, "de_vuelta"),
    (TipoLogro::Remontada, "remontada"),
];

/// Los grupos de logros de serie. Cada uno se puede apagar en los ajustes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Grupo {
    Rachas,
    Concentracion,
    Superarse,
    Progreso,
}

impl TipoLogro {
    /// El nombre con el que se guarda.
    fn texto(self) -> &'static str {
        TIPOS
            .iter()
            .find(|(tipo, _)| *tipo == self)
            .map_or("hito", |(_, texto)| texto)
    }

    /// Su grupo, si es de serie.
    pub fn grupo(self) -> Option<Grupo> {
        match self {
            Self::Hito
            | Self::MetaTiempo
            | Self::MetaPalabras
            | Self::ObjetivoHoy
            | Self::ObjetivoMeta => None,
            Self::RachaObjetivos | Self::RachaEscritura | Self::SemanaRedonda => {
                Some(Grupo::Rachas)
            }
            Self::Concentracion | Self::BuenRitmo => Some(Grupo::Concentracion),
            Self::RecordDia
            | Self::RecordSesion
            | Self::RecordDuracion
            | Self::DiaGrande
            | Self::SemanaEnAlza => Some(Grupo::Superarse),
            Self::CifraRedonda | Self::DeVuelta | Self::Remontada => Some(Grupo::Progreso),
        }
    }
}

/// Cómo estaba todo en un momento. Comparando dos sale lo que se ha logrado entre medias.
struct Foto {
    dia: Dia,
    situaciones: Vec<(i64, Periodo, Situacion)>,
    llevado: Llevado,
}

impl Foto {
    fn completados(&self) -> Vec<Completado> {
        self.situaciones
            .iter()
            .flat_map(|(id, periodo, situacion)| completados(*id, *periodo, situacion, self.dia))
            .collect()
    }

    /// Si está hecho todo lo que tocaba en el día.
    fn dia_hecho(&self) -> bool {
        let pedidos = self
            .situaciones
            .iter()
            .map(|(_, periodo, situacion)| pedido(*periodo, situacion));
        juntar_pedidos(pedidos) == Pedido::Hecho
    }

    fn estado_de(&self, objetivo: i64) -> Option<EstadoObjetivo> {
        self.situaciones
            .iter()
            .find(|(id, ..)| *id == objetivo)
            .map(|(_, _, situacion)| situacion.estado)
    }
}

/// Un logro que se va a guardar.
struct Nuevo {
    tipo: TipoLogro,
    objetivo: Option<i64>,
    valor: f64,
    /// El día, o el primero del periodo.
    periodo: Option<Dia>,
}

/// El objetivo de un logro, con lo que hace falta para decir su cantidad.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ObjetivoLogrado {
    pub id: i64,
    pub nombre: String,
    pub medida: Medida,
    pub nombre_campo: Option<String>,
}

/// Un logro, como se enseña.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Logro {
    pub tipo: TipoLogro,
    /// Palabras, minutos o la unidad del objetivo.
    pub valor: f64,
    /// En segundos desde 1970.
    pub momento: i64,
    pub sesion: i64,
    /// El de la sesión.
    pub proyecto: String,
    pub objetivo: Option<ObjetivoLogrado>,
}

/// Un hito que todavía no se ha guardado: sus palabras y cuándo se llegó.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Hito {
    pub palabras: i64,
    pub momento: i64,
}

/// De qué se quieren ver los logros. Llega como `{ "tipo": "sesion", "id": 3 }`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(tag = "tipo", content = "id", rename_all = "snake_case")]
pub enum DeLogros {
    Sesion(i64),
    Objetivo(i64),
    /// Las sesiones que pasan de la medianoche son del día en que empezaron.
    Dia(Dia),
}

/// Cada lista añade cuáles quiere. Lo que está en la papelera no sale.
const LOGROS: &str = "SELECT l.tipo, l.valor, unixepoch(l.momento), l.sesion_id, p.nombre,
    o.id, o.nombre, o.medida, c.nombre
  FROM v_logro l
  JOIN sesion s ON s.id = l.sesion_id AND s.borrado_en IS NULL
  JOIN proyecto p ON p.id = s.proyecto_id AND p.borrado_en IS NULL
  LEFT JOIN objetivo o ON o.id = l.objetivo_id
  LEFT JOIN proyecto po ON po.id = o.proyecto_id
  LEFT JOIN campo c ON c.id = o.campo_id
  WHERE o.borrado_en IS NULL AND po.borrado_en IS NULL";

impl Base {
    /// Guarda algo de una sesión y devuelve los logros que hay que enseñar: los objetivos que se
    /// han completado con ello y los de serie.
    ///
    /// Un fallo al mirar los logros no impide guardar lo escrito: solo se pierde el logro.
    pub fn con_logros(
        &mut self,
        sesion: i64,
        momento: i64,
        guardar: impl FnOnce(&mut Self) -> Resultado<()>,
    ) -> Resultado<Vec<Logro>> {
        let antes = self.foto(sesion);
        guardar(self)?;
        let logrados = antes.and_then(|antes| self.apuntar_logrado(sesion, momento, &antes));
        Ok(logrados.unwrap_or_else(|error| {
            eprintln!("no se pudieron mirar los logros: {error}");
            Vec::new()
        }))
    }

    /// Apunta los hitos de una sesión. Los que ya estaban no se repiten.
    pub fn apuntar_hitos(&self, sesion: i64, hitos: &[Hito]) -> Resultado<()> {
        for hito in hitos {
            self.conexion.execute(
                "INSERT OR IGNORE INTO logro (sesion_id, tipo, valor, momento)
                 VALUES (?1, 'hito', ?2, strftime('%Y-%m-%dT%H:%M:%SZ', ?3, 'unixepoch'))",
                params![sesion, hito.palabras, hito.momento],
            )?;
        }
        Ok(())
    }

    /// Enseña o no los logros de una sesión. No cambia su plantilla.
    pub fn mostrar_logros(&self, sesion: i64, mostrar: bool) -> Resultado<()> {
        self.conexion.execute(
            "UPDATE sesion SET logros = ?2 WHERE id = ?1",
            params![sesion, mostrar],
        )?;
        Ok(())
    }

    /// Si los logros de una sesión salen en la pantalla y si suenan.
    pub fn avisos_de_logros(&self, sesion: i64) -> Resultado<(bool, bool)> {
        let avisos = self.conexion.query_row(
            "SELECT logros, sonido_logros FROM sesion WHERE id = ?1",
            [sesion],
            |fila| Ok((fila.get(0)?, fila.get(1)?)),
        )?;
        Ok(avisos)
    }

    /// Los logros de una sesión, de un objetivo o de un día, del primero al último.
    pub fn logros(&self, de: DeLogros) -> Resultado<Vec<Logro>> {
        match de {
            DeLogros::Sesion(id) => self.leer_logros("AND l.sesion_id = ?1", &[&id]),
            DeLogros::Objetivo(id) => self.leer_logros("AND l.objetivo_id = ?1", &[&id]),
            DeLogros::Dia(dia) => self.leer_logros("AND s.dia_inicio = ?1", &[&dia.to_string()]),
        }
    }

    fn leer_logros(&self, cuales: &str, valores: &[&dyn ToSql]) -> Resultado<Vec<Logro>> {
        let mut consulta = self
            .conexion
            .prepare(&format!("{LOGROS} {cuales} ORDER BY l.momento, l.valor"))?;
        let filas = consulta.query_map(valores, leer_logro)?;
        Ok(filas.collect::<Result<_, _>>()?)
    }

    /// Cómo está todo el día de una sesión, que es al que se apunta lo que se hace en ella aunque
    /// pase de la medianoche.
    fn foto(&self, sesion: i64) -> Resultado<Foto> {
        let dia = self.dia_de_sesion(sesion)?;
        Ok(Foto {
            dia,
            situaciones: self.situaciones(dia)?,
            llevado: self.llevado(sesion)?,
        })
    }

    /// Guarda lo que se ha logrado desde `antes` y devuelve lo que no constaba.
    fn apuntar_logrado(
        &mut self,
        sesion: i64,
        momento: i64,
        antes: &Foto,
    ) -> Resultado<Vec<Logro>> {
        let ahora = self.foto(sesion)?;
        let mut logrados = Vec::new();
        for nuevo in objetivos_nuevos(antes, &ahora) {
            logrados.extend(self.apuntar(sesion, momento, &nuevo)?);
        }
        for nuevo in self.de_racha(sesion, momento, antes, &ahora)? {
            logrados.extend(self.apuntar(sesion, momento, &nuevo)?);
        }
        for nuevo in self.de_progreso(sesion, antes, &ahora)? {
            logrados.extend(self.apuntar(sesion, momento, &nuevo)?);
        }

        // De los récords y el día grande que coinciden se enseña solo el primero, que es el más
        // importante. Los demás también se guardan.
        let mut ya_hay_uno = false;
        for superada in self.superadas(sesion, antes, &ahora)? {
            let apuntado = self.apuntar(sesion, momento, &de_superada(superada, &ahora))?;
            let es_semana = superada == Superada::SemanaEnAlza;
            if es_semana || !ya_hay_uno {
                ya_hay_uno |= apuntado.is_some() && !es_semana;
                logrados.extend(apuntado);
            }
        }
        Ok(logrados)
    }

    /// Guarda un logro. `None` si ya constaba.
    fn apuntar(&self, sesion: i64, momento: i64, nuevo: &Nuevo) -> Resultado<Option<Logro>> {
        let periodo = nuevo.periodo.map(|dia| dia.to_string()).unwrap_or_default();
        let apuntados = self.conexion.execute(
            "INSERT OR IGNORE INTO logro
               (sesion_id, objetivo_id, tipo, valor, momento, periodo)
             VALUES (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%SZ', ?5, 'unixepoch'), ?6)",
            params![
                sesion,
                nuevo.objetivo,
                nuevo.tipo.texto(),
                nuevo.valor,
                momento,
                periodo
            ],
        )?;
        if apuntados == 0 {
            return Ok(None);
        }
        let id = self.conexion.last_insert_rowid();
        Ok(self.leer_logros("AND l.id = ?1", &[&id])?.pop())
    }

    /// Lo que se logra al completar el día o al escribir en él por primera vez. Solo entonces se
    /// recorre el historial.
    fn de_racha(
        &self,
        sesion: i64,
        momento: i64,
        antes: &Foto,
        ahora: &Foto,
    ) -> Resultado<Vec<Nuevo>> {
        let dia = ahora.dia;
        let completa_el_dia =
            !antes.dia_hecho() && ahora.dia_hecho() && self.ganar_dia(sesion, momento, dia)?;
        let primeras_palabras = antes.llevado.dia == 0 && ahora.llevado.dia > 0;
        if !completa_el_dia && !primeras_palabras {
            return Ok(Vec::new());
        }

        let dias = self.dias_de_racha(dia)?;
        let mut nuevos = Vec::new();
        if completa_el_dia {
            let seguidos = racha(&dias.objetivos).actual;
            if es_escalon(seguidos) {
                nuevos.push(Nuevo::de_serie(TipoLogro::RachaObjetivos, seguidos, dia));
            }
            let queda = self
                .con_historia()?
                .iter()
                .any(|uno| queda_esta_semana(&uno.objetivo, &uno.historia, dia));
            let semanas = semanas_redondas(&dias.objetivos, dia);
            if !queda && semanas > 0 {
                let lunes = dia.lunes();
                nuevos.push(Nuevo::de_serie(TipoLogro::SemanaRedonda, semanas, lunes));
            }
        }
        if primeras_palabras {
            let seguidos = racha(&dias.escritura).actual;
            if es_escalon(seguidos) {
                nuevos.push(Nuevo::de_serie(TipoLogro::RachaEscritura, seguidos, dia));
            }
            let ultimo = self.ultimo_escrito_antes(dia)?;
            if let Some(parado) = ultimo.and_then(|ultimo| de_vuelta(dia.desde(ultimo))) {
                nuevos.push(Nuevo::de_serie(TipoLogro::DeVuelta, parado, dia));
            }
        }
        Ok(nuevos)
    }

    /// Apunta que ese día se ha hecho todo lo que tocaba. Dice si no constaba.
    fn ganar_dia(&self, sesion: i64, momento: i64, dia: Dia) -> Resultado<bool> {
        let apuntados = self.conexion.execute(
            "INSERT OR IGNORE INTO dia_cumplido (dia, sesion_id, momento)
             VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%SZ', ?3, 'unixepoch'))",
            params![dia.to_string(), sesion, momento],
        )?;
        Ok(apuntados > 0)
    }

    /// Las cifras redondas del proyecto y los objetivos que se recuperan.
    fn de_progreso(&self, sesion: i64, antes: &Foto, ahora: &Foto) -> Resultado<Vec<Nuevo>> {
        let mut nuevos = Vec::new();
        if let Some(cifra) = cifra_redonda(antes.llevado.total, ahora.llevado.total) {
            if !self.cifra_ya_celebrada(sesion, cifra)? {
                nuevos.push(Nuevo::de_serie(TipoLogro::CifraRedonda, cifra, ahora.dia));
            }
        }
        for (id, _, situacion) in &ahora.situaciones {
            let iba_mal = matches!(
                antes.estado_de(*id),
                Some(EstadoObjetivo::ConRetraso | EstadoObjetivo::EnRiesgo)
            );
            // Si además se ha cumplido, ya lo dice su propio logro.
            let va_bien = matches!(
                situacion.estado,
                EstadoObjetivo::AlDia | EstadoObjetivo::PorDelante
            );
            if iba_mal && va_bien {
                nuevos.push(Nuevo {
                    tipo: TipoLogro::Remontada,
                    objetivo: Some(*id),
                    valor: situacion.hecho,
                    periodo: Some(ahora.dia),
                });
            }
        }
        Ok(nuevos)
    }

    /// Las marcas propias que se han batido, si ya hay historial para tenerlas.
    fn superadas(&mut self, sesion: i64, antes: &Foto, ahora: &Foto) -> Resultado<Vec<Superada>> {
        let marcas = self.marcas(sesion)?;
        Ok(marcas
            .map(|marcas| marcas.superadas(&antes.llevado, &ahora.llevado))
            .unwrap_or_default())
    }

    /// Apunta los minutos que se llevan sin salir ni pausar, si llegan a algo que celebrar.
    pub fn apuntar_concentracion(
        &self,
        sesion: i64,
        minutos: i64,
        momento: i64,
    ) -> Resultado<Option<Logro>> {
        let Some(meta) = concentracion(minutos) else {
            return Ok(None);
        };
        let nuevo = Nuevo {
            tipo: TipoLogro::Concentracion,
            objetivo: None,
            valor: meta as f64,
            periodo: None,
        };
        self.apuntar(sesion, momento, &nuevo)
    }

    /// Lo que solo se sabe al finalizar: si se ha ido más rápido de lo habitual y en cuánto se
    /// han quedado los récords, que saltan en cuanto se pasa la marca anterior.
    pub fn rematar_logros(&mut self, sesion: i64, fin: i64) -> Resultado<Option<Logro>> {
        let dia = self.dia_de_sesion(sesion)?;
        let llevado = self.llevado(sesion)?;
        for superada in [
            Superada::RecordDia,
            Superada::RecordSesion,
            Superada::RecordDuracion,
            Superada::DiaGrande,
            Superada::SemanaEnAlza,
        ] {
            let suya = de_superada(
                superada,
                &Foto {
                    dia,
                    situaciones: Vec::new(),
                    llevado,
                },
            );
            // Los de una sesión son solo de ella. Los del día y la semana siguen creciendo.
            let solo_suyo = matches!(superada, Superada::RecordSesion | Superada::RecordDuracion);
            self.conexion.execute(
                "UPDATE logro SET valor = ?1
                 WHERE tipo = ?2 AND periodo = ?3 AND (sesion_id = ?4 OR NOT ?5)",
                params![
                    suya.valor,
                    suya.tipo.texto(),
                    suya.periodo.map(|dia| dia.to_string()),
                    sesion,
                    solo_suyo
                ],
            )?;
        }

        let jornada = self.jornada_de_sesion(sesion)?;
        let ritmo = self
            .marcas(sesion)?
            .and_then(|marcas| marcas.buen_ritmo(jornada));
        match ritmo {
            Some(ritmo) => {
                let nuevo = Nuevo::de_serie(TipoLogro::BuenRitmo, ritmo.round() as i64, dia);
                self.apuntar(sesion, fin, &nuevo)
            }
            None => Ok(None),
        }
    }
}

impl Nuevo {
    /// Uno de serie que no es de ningún objetivo.
    fn de_serie(tipo: TipoLogro, valor: i64, periodo: Dia) -> Self {
        Self {
            tipo,
            objetivo: None,
            valor: valor as f64,
            periodo: Some(periodo),
        }
    }
}

/// Los objetivos que están completados ahora y antes no.
fn objetivos_nuevos(antes: &Foto, ahora: &Foto) -> Vec<Nuevo> {
    nuevos(&antes.completados(), &ahora.completados())
        .into_iter()
        .map(|uno| Nuevo {
            tipo: match uno.parte {
                Parcial::Hoy => TipoLogro::ObjetivoHoy,
                Parcial::Meta => TipoLogro::ObjetivoMeta,
            },
            objetivo: Some(uno.objetivo),
            valor: uno.valor,
            periodo: uno.periodo,
        })
        .collect()
}

/// Una marca batida, con lo que se lleva. La semana va con su lunes: así salta una vez.
fn de_superada(superada: Superada, ahora: &Foto) -> Nuevo {
    let Llevado {
        dia,
        semana,
        sesion,
        segundos,
        ..
    } = ahora.llevado;
    let (tipo, valor, periodo) = match superada {
        Superada::RecordDia => (TipoLogro::RecordDia, dia, ahora.dia),
        Superada::RecordSesion => (TipoLogro::RecordSesion, sesion, ahora.dia),
        Superada::RecordDuracion => (TipoLogro::RecordDuracion, segundos / 60, ahora.dia),
        Superada::DiaGrande => (TipoLogro::DiaGrande, dia, ahora.dia),
        Superada::SemanaEnAlza => (TipoLogro::SemanaEnAlza, semana, ahora.dia.lunes()),
    };
    Nuevo::de_serie(tipo, valor, periodo)
}

fn leer_logro(fila: &Row) -> rusqlite::Result<Logro> {
    let tipo: String = fila.get(0)?;
    let objetivo = match fila.get::<_, Option<i64>>(5)? {
        Some(id) => Some(ObjetivoLogrado {
            id,
            nombre: fila.get(6)?,
            medida: una_medida(&fila.get::<_, String>(7)?),
            nombre_campo: fila.get(8)?,
        }),
        None => None,
    };
    Ok(Logro {
        tipo: TIPOS
            .iter()
            .find(|(_, texto)| *texto == tipo)
            .map_or(TipoLogro::Hito, |(tipo, _)| *tipo),
        valor: fila.get(1)?,
        momento: fila.get(2)?,
        sesion: fila.get(3)?,
        proyecto: fila.get(4)?,
        objetivo,
    })
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::objetivos::pruebas::{dia, ficha, momento};
    use crate::papelera::Tipo;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;
    use nucleo::{Cifras, Hecho, Lote, Meta, Periodo};

    fn tipos(logros: &[Logro]) -> Vec<(TipoLogro, f64)> {
        logros.iter().map(|uno| (uno.tipo, uno.valor)).collect()
    }

    /// Una base con un proyecto y una sesión empezada a esa hora.
    fn con_sesion(inicio: &str) -> (Base, i64, i64) {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let sesion = empezar(&mut base, novela, inicio);
        (base, novela, sesion)
    }

    fn empezar(base: &mut Base, novela: i64, inicio: &str) -> i64 {
        let inicio = momento(base, inicio);
        base.iniciar_sesion(novela, None, &Opciones::por_defecto(vec![]), inicio)
            .unwrap()
    }

    /// Guarda palabras como lo hace la aplicación y devuelve lo logrado.
    fn escribir(base: &mut Base, sesion: i64, hora: &str, escritas: u32) -> Vec<Logro> {
        let momento = momento(base, hora);
        let lote = Lote {
            momento,
            aplicacion: None,
            cifras: Cifras {
                escritas,
                ..Cifras::default()
            },
        };
        base.con_logros(sesion, momento, |base| {
            base.guardar_avance(sesion, &[lote], &[], momento)
        })
        .unwrap()
    }

    #[test]
    fn un_diario_se_logra_una_sola_vez_al_dia() {
        let (mut base, novela, sesion) = con_sesion("2026-12-23 10:00:00");
        let ahora = momento(&base, "2026-12-23 10:00:00");
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Diario, 500.0), ahora)
            .unwrap();
        assert!(escribir(&mut base, sesion, "2026-12-23 10:05:00", 400).is_empty());
        let logrado = escribir(&mut base, sesion, "2026-12-23 10:10:00", 100);
        assert_eq!(tipos(&logrado), [(TipoLogro::ObjetivoMeta, 500.0)]);
        assert_eq!(logrado[0].objetivo.as_ref().unwrap().id, id);
        assert_eq!(logrado[0].proyecto, "Novela");
        assert!(escribir(&mut base, sesion, "2026-12-23 10:15:00", 300).is_empty());
        let fin = momento(&base, "2026-12-23 11:00:00");
        base.finalizar_sesion(sesion, fin, &Cierre::default(), fin)
            .unwrap();

        // En otra sesión del mismo día ya estaba cumplido. Al día siguiente, de nuevo.
        let otra = empezar(&mut base, novela, "2026-12-23 12:00:00");
        assert!(escribir(&mut base, otra, "2026-12-23 12:05:00", 600).is_empty());
        let fin = momento(&base, "2026-12-23 12:30:00");
        base.finalizar_sesion(otra, fin, &Cierre::default(), fin)
            .unwrap();
        let siguiente = empezar(&mut base, novela, "2026-12-24 10:00:00");
        assert_eq!(
            escribir(&mut base, siguiente, "2026-12-24 10:05:00", 500).len(),
            1
        );
        assert_eq!(base.logros(DeLogros::Objetivo(id)).unwrap().len(), 2);
        assert_eq!(
            base.logros(DeLogros::Dia(dia("2026-12-23"))).unwrap().len(),
            1
        );
    }

    /// Lo escrito pasada la medianoche es del día en que empezó la sesión, y su logro también.
    #[test]
    fn pasada_la_medianoche_se_logra_lo_del_dia_de_la_sesion() {
        let (mut base, _, sesion) = con_sesion("2026-12-24 23:30:00");
        let ahora = momento(&base, "2026-12-24 23:30:00");
        base.guardar_objetivo(None, &ficha(Periodo::Diario, 700.0), ahora)
            .unwrap();
        assert!(escribir(&mut base, sesion, "2026-12-24 23:45:00", 600).is_empty());
        assert_eq!(
            escribir(&mut base, sesion, "2026-12-25 00:10:00", 200).len(),
            1
        );
        assert_eq!(
            base.logros(DeLogros::Dia(dia("2026-12-24"))).unwrap().len(),
            1
        );
        assert!(base
            .logros(DeLogros::Dia(dia("2026-12-25")))
            .unwrap()
            .is_empty());
    }

    #[test]
    fn el_hito_y_el_objetivo_a_la_vez_se_guardan_los_dos() {
        let (mut base, _, sesion) = con_sesion("2026-12-23 10:00:00");
        let ahora = momento(&base, "2026-12-23 10:00:00");
        base.guardar_objetivo(None, &ficha(Periodo::Unico, 100.0), ahora)
            .unwrap();
        let hito = Hito {
            palabras: 100,
            momento: momento(&base, "2026-12-23 10:05:00"),
        };
        base.apuntar_hitos(sesion, &[hito]).unwrap();
        base.apuntar_hitos(sesion, &[hito]).unwrap();
        escribir(&mut base, sesion, "2026-12-23 10:05:00", 100);
        let suyos = base.logros(DeLogros::Sesion(sesion)).unwrap();
        assert_eq!(suyos.len(), 2);
        assert!(suyos.iter().any(|uno| uno.tipo == TipoLogro::Hito));
    }

    #[test]
    fn las_palabras_a_mano_no_crean_ni_dejan_pendiente_un_logro() {
        let (mut base, novela, sesion) = con_sesion("2026-12-23 10:00:00");
        let ahora = momento(&base, "2026-12-23 10:00:00");
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Unico, 500.0), ahora)
            .unwrap();
        base.conexion
            .execute(
                "INSERT INTO registro_palabras (proyecto_id, momento, dia, escritas, origen)
                 VALUES (?1, '2026-12-23T10:01:00Z', '2026-12-23', 600, 'manual')",
                [novela],
            )
            .unwrap();
        assert!(escribir(&mut base, sesion, "2026-12-23 10:05:00", 50).is_empty());
        assert!(base.logros(DeLogros::Objetivo(id)).unwrap().is_empty());
    }

    #[test]
    fn al_finalizar_se_logran_los_de_sesiones_y_continuar_no_los_repite() {
        let (mut base, _, sesion) = con_sesion("2026-12-23 10:00:00");
        let fin = momento(&base, "2026-12-23 10:30:00");
        let sesiones = crate::objetivos::FichaObjetivo {
            medida: Medida::Sesiones,
            ..ficha(Periodo::Diario, 1.0)
        };
        base.guardar_objetivo(None, &sesiones, fin).unwrap();
        let finalizar = |base: &mut Base| {
            base.con_logros(sesion, fin, |base| {
                base.finalizar_sesion(sesion, fin, &Cierre::default(), fin)
            })
            .unwrap()
            .len()
        };
        assert_eq!(finalizar(&mut base), 1);
        base.reabrir_sesion(sesion).unwrap();
        assert_eq!(finalizar(&mut base), 0);
        assert_eq!(base.logros(DeLogros::Sesion(sesion)).unwrap().len(), 1);
    }

    /// Si se dice que acabó antes, lo que se logró después con el tiempo sobra.
    #[test]
    fn acabar_antes_quita_los_objetivos_de_despues() {
        let (mut base, _, sesion) = con_sesion("2026-12-23 10:00:00");
        let ahora = momento(&base, "2026-12-23 10:20:00");
        let de_tiempo = crate::objetivos::FichaObjetivo {
            medida: Medida::Tiempo,
            ..ficha(Periodo::Diario, 20.0)
        };
        base.guardar_objetivo(None, &de_tiempo, ahora).unwrap();
        let logrado = base
            .con_logros(sesion, ahora, |base| {
                base.guardar_avance(sesion, &[], &[], ahora)
            })
            .unwrap();
        assert_eq!(logrado.len(), 1);
        let fin = momento(&base, "2026-12-23 10:10:00");
        base.finalizar_sesion(sesion, fin, &Cierre::default(), ahora)
            .unwrap();
        assert!(base.logros(DeLogros::Sesion(sesion)).unwrap().is_empty());
    }

    #[test]
    fn las_metas_de_la_sesion_salen_y_lo_borrado_no() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let inicio = momento(&base, "2026-12-23 10:00:00");
        let opciones = Opciones {
            meta_minutos: Some(25),
            ..Opciones::por_defecto(vec![])
        };
        let sesion = base
            .iniciar_sesion(novela, None, &opciones, inicio)
            .unwrap();
        let alcanzada = Hecho::MetaAlcanzada {
            meta: Meta::Tiempo,
            momento: inicio + 1_500,
        };
        base.guardar_avance(sesion, &[], &[alcanzada], inicio + 1_500)
            .unwrap();
        let fin = inicio + 1_800;
        base.finalizar_sesion(sesion, fin, &Cierre::default(), fin)
            .unwrap();
        let suyos = base.logros(DeLogros::Sesion(sesion)).unwrap();
        assert_eq!(tipos(&suyos), [(TipoLogro::MetaTiempo, 25.0)]);
        assert_eq!(suyos[0].momento, inicio + 1_500);

        base.borrar(Tipo::Sesion, sesion, fin).unwrap();
        assert!(base
            .logros(DeLogros::Dia(dia("2026-12-23")))
            .unwrap()
            .is_empty());
    }

    #[test]
    fn el_boton_de_la_sesion_sigue_igual_al_continuarla() {
        let (base, _, sesion) = con_sesion("2026-12-23 10:00:00");
        let muestra = |base: &Base| base.sesion_abierta().unwrap().unwrap().opciones.logros;
        assert!(muestra(&base));
        assert_eq!(base.avisos_de_logros(sesion).unwrap(), (true, true));
        base.mostrar_logros(sesion, false).unwrap();
        base.marcar_interrumpida().unwrap();
        assert!(!muestra(&base));
        assert_eq!(base.avisos_de_logros(sesion).unwrap(), (false, true));
    }
}
