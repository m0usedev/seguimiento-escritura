//! Las cifras que pinta una gráfica del panel.
//!
//! Se hace en dos pasos. SQLite suma lo de cada sesión en cada día y dice de qué grupo es. Con
//! eso, aquí se juntan los días de cada grupo: se suman, se hace la media o se busca el mayor.
//! Con varias medidas se hace una vez por cada una, y después se unen los grupos que coinciden.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use nucleo::Dia;
use rusqlite::Connection;
use serde::Serialize;

use crate::graficas::{
    Agrupacion, Calculo, Fechas, FichaGrafica, MedidaDeGrafica, MedidaGrafica, TipoGrafica,
};
use crate::historial::FichaSesion;
use crate::objetivos::leer_dia;
use crate::panel::{comprobar_tramo, con_valores, elegidas, Filtros, PALABRAS_ELEGIDAS};
use crate::{Base, ErrorDatos, Resultado};

/// Una barra, un punto de la línea o una fila de la tabla.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Punto {
    /// El primer día del grupo, la hora, el día de la semana (0 es lunes) o el número de lo que
    /// sea. En un mapa de calor, el día de la semana y la hora: «2-15» es el miércoles a las 15.
    /// Vacío: lo que no tiene etiqueta, plantilla o aplicación.
    pub clave: Option<String>,
    /// Solo lo llevan los proyectos, las etiquetas, las plantillas y las aplicaciones.
    pub nombre: Option<String>,
    pub color: Option<String>,
    /// Lo que vale cada medida, en el orden de la ficha. Vacío si no se puede saber, como el
    /// ritmo de una hora en la que no se ha trabajado. Los tiempos, en segundos; el ritmo, en
    /// palabras por hora; y las metas, en porcentaje.
    pub valores: Vec<Option<f64>>,
}

/// Lo que pinta una gráfica.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Serie {
    pub puntos: Vec<Punto>,
    /// De todo lo que se ve, sin agrupar, para cada medida. Cada sesión cuenta una vez.
    pub totales: Vec<Option<f64>>,
    pub desde: Dia,
    pub hasta: Dia,
}

/// Una de las sesiones que hay detrás de una barra o de un punto.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SesionDeElemento {
    /// La sesión entera.
    #[serde(flatten)]
    pub ficha: FichaSesion,
    /// Lo que pone en ese elemento para cada medida, que puede ser menos que la sesión entera.
    pub valores: Vec<Option<f64>>,
}

/// De dónde sale una barra, un punto o una fila.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Elemento {
    /// Las sesiones, la más reciente primero.
    pub sesiones: Vec<SesionDeElemento>,
    /// Lo añadido a mano, que no tiene sesión. Vacío si no hay nada.
    pub a_mano: Option<Vec<Option<f64>>>,
}

/// Con qué se mira una gráfica: lo que se ha elegido en la barra del panel.
struct Mirada<'a> {
    filtros: [&'a Filtros; 2],
    desde: Dia,
    hasta: Dia,
    /// Los días elegidos en un calendario. Vacío: todos los que hay entre las dos fechas.
    elegidos: &'a [Dia],
}

impl Mirada<'_> {
    fn se_ve(&self, dia: Dia) -> bool {
        self.elegidos.is_empty() || self.elegidos.contains(&dia)
    }

    fn dias(&self) -> Vec<Dia> {
        let todos = self.desde.hasta(self.hasta);
        todos.filter(|dia| self.se_ve(*dia)).collect()
    }
}

/// Lo de una sesión en un día, dentro de un grupo. Lo añadido a mano no tiene sesión.
struct Hecho {
    dia: Dia,
    sesion: Option<i64>,
    clave: Option<i64>,
    nombre: Option<String>,
    color: Option<String>,
    valor: f64,
    /// Entre qué se divide, si es una proporción. En el avance, las palabras escritas.
    otro: f64,
}

/// Lo que se va juntando de un grupo.
#[derive(Default)]
struct Grupo {
    nombre: Option<String>,
    color: Option<String>,
    por_dia: BTreeMap<Dia, (f64, f64)>,
    sesiones: BTreeSet<i64>,
}

impl Grupo {
    fn anadir(&mut self, hecho: &Hecho) {
        let (valor, otro) = self.por_dia.entry(hecho.dia).or_default();
        *valor += hecho.valor;
        *otro += hecho.otro;
        self.sesiones.extend(hecho.sesion);
    }

    /// El valor del grupo. `None` si no hay con qué calcularlo.
    fn valor(&self, medida: MedidaGrafica, calculo: Calculo) -> Option<f64> {
        let suma: f64 = self.por_dia.values().map(|(valor, _)| valor).sum();
        let otro: f64 = self.por_dia.values().map(|(_, otro)| otro).sum();
        match medida {
            MedidaGrafica::Ritmo => return (otro > 0.0).then_some(suma * 3_600.0 / otro),
            MedidaGrafica::Metas => return (otro > 0.0).then_some(suma * 100.0 / otro),
            _ => {}
        }
        match calculo {
            // Una sesión que cruza la medianoche está en dos días, pero es una.
            Calculo::Suma | Calculo::Acumulado if medida == MedidaGrafica::Sesiones => {
                Some(self.sesiones.len() as f64)
            }
            Calculo::Suma | Calculo::Acumulado => Some(suma),
            Calculo::Media => {
                // Como en los calendarios, el avance se reparte entre los días escritos.
                let con_algo = |(valor, otro): &&(f64, f64)| match medida {
                    MedidaGrafica::Avance => *otro > 0.0,
                    _ => *valor != 0.0,
                };
                let dias = self.por_dia.values().filter(con_algo).count();
                (dias > 0).then_some(suma / dias as f64)
            }
            Calculo::Maximo => {
                let valores = self.por_dia.values().map(|(valor, _)| *valor);
                Some(valores.reduce(f64::max).unwrap_or(0.0))
            }
        }
    }
}

/// Una gráfica desvinculada no hace caso de los filtros del panel.
static NINGUNO: Filtros = Filtros {
    proyecto: None,
    plantilla: None,
    etiquetas: Vec::new(),
};

impl Base {
    /// Lo que pinta una gráfica. Vale también para una que aún no se ha guardado.
    ///
    /// Si hay días elegidos en un calendario, mandan sobre las fechas.
    pub fn serie_de_grafica(
        &self,
        ficha: &FichaGrafica,
        del_panel: &Filtros,
        fechas: &Fechas,
        elegidos: &[Dia],
        ahora: i64,
    ) -> Resultado<Serie> {
        let mirada = self.mirada(ficha, del_panel, fechas, elegidos, ahora)?;
        let dias = mirada.dias();
        let mut totales = Vec::new();
        let mut por_medida = Vec::new();
        for una in &ficha.medidas {
            let hechos = self.leer_los_que_se_ven(una, ficha.agrupacion, &mirada)?;
            let mut todo = Grupo::default();
            if ficha.agrupacion == Agrupacion::Etiqueta {
                // Una sesión con dos etiquetas está dos veces: el total se lee aparte.
                self.leer_los_que_se_ven(una, Agrupacion::Dia, &mirada)?
                    .iter()
                    .for_each(|hecho| todo.anadir(hecho));
            } else {
                hechos.iter().for_each(|hecho| todo.anadir(hecho));
            }
            totales.push(todo.valor(una.medida, una.calculo));
            if ficha.tipo != TipoGrafica::Cifra {
                por_medida.push(agrupar(ficha, una, &dias, &hechos));
            }
        }
        Ok(Serie {
            puntos: unir(ficha, por_medida),
            totales,
            desde: mirada.desde,
            hasta: mirada.hasta,
        })
    }

    /// Las sesiones que hay detrás de una barra, de un punto o de una fila.
    ///
    /// `clave` es la del punto. En el acumulado salen las de ese grupo, no las anteriores.
    pub fn elemento_de_grafica(
        &self,
        ficha: &FichaGrafica,
        del_panel: &Filtros,
        fechas: &Fechas,
        elegidos: &[Dia],
        clave: Option<&str>,
        ahora: i64,
    ) -> Resultado<Elemento> {
        let mirada = self.mirada(ficha, del_panel, fechas, elegidos, ahora)?;
        // Lo que pone cada sesión en cada medida. `None`: lo añadido a mano.
        let mut partes: BTreeMap<Option<i64>, Vec<Grupo>> = BTreeMap::new();
        for (posicion, una) in ficha.medidas.iter().enumerate() {
            for hecho in self.leer_los_que_se_ven(una, ficha.agrupacion, &mirada)? {
                if clave_de(ficha, &hecho).as_deref() != clave {
                    continue;
                }
                let suyas = partes
                    .entry(hecho.sesion)
                    .or_insert_with(|| ficha.medidas.iter().map(|_| Grupo::default()).collect());
                suyas[posicion].anadir(&hecho);
            }
        }
        let mut elemento = Elemento {
            sesiones: Vec::new(),
            a_mano: None,
        };
        for (sesion, suyas) in partes {
            // De una sola sesión no hay media ni acumulado: es lo que se hizo en ella.
            let valores: Vec<Option<f64>> = suyas
                .iter()
                .zip(&ficha.medidas)
                .map(|(grupo, una)| grupo.valor(una.medida, Calculo::Suma))
                .collect();
            match sesion {
                Some(id) => elemento.sesiones.push(SesionDeElemento {
                    ficha: self.ficha_sesion(id)?,
                    valores,
                }),
                None => elemento.a_mano = Some(valores),
            }
        }
        elemento
            .sesiones
            .sort_by_key(|una| std::cmp::Reverse((una.ficha.inicio, una.ficha.id)));
        Ok(elemento)
    }

    /// Qué días y qué filtros cuentan. Falla si la gráfica no se puede pintar.
    fn mirada<'a>(
        &self,
        ficha: &'a FichaGrafica,
        del_panel: &'a Filtros,
        fechas: &Fechas,
        elegidos: &'a [Dia],
        ahora: i64,
    ) -> Resultado<Mirada<'a>> {
        ficha.comprobar()?;
        let (desde, hasta) = match (elegidos.iter().min(), elegidos.iter().max()) {
            (Some(primero), Some(ultimo)) => (*primero, *ultimo),
            _ => self.tramo_de_fechas(fechas, ahora)?,
        };
        comprobar_tramo(desde, hasta)?;
        let del_panel = if ficha.desvinculada {
            &NINGUNO
        } else {
            del_panel
        };
        Ok(Mirada {
            filtros: [del_panel, &ficha.filtros],
            desde,
            hasta,
            elegidos,
        })
    }

    fn leer_los_que_se_ven(
        &self,
        una: &MedidaDeGrafica,
        agrupacion: Agrupacion,
        mirada: &Mirada,
    ) -> Resultado<Vec<Hecho>> {
        let mut hechos = leer_hechos(
            &self.conexion,
            (una.medida, una.campo),
            agrupacion,
            mirada.filtros,
            (mirada.desde, mirada.hasta),
        )?;
        hechos.retain(|hecho| mirada.se_ve(hecho.dia));
        Ok(hechos)
    }
}

/// El primer día del grupo de un día, si se agrupa por fechas.
fn primero_del_grupo(agrupacion: Agrupacion, dia: Dia) -> Dia {
    match agrupacion {
        Agrupacion::Semana => dia.lunes(),
        Agrupacion::Mes => dia.primero_de_mes(),
        _ => dia,
    }
}

/// La clave del grupo al que va algo, la misma que lleva su punto.
fn clave_de(ficha: &FichaGrafica, hecho: &Hecho) -> Option<String> {
    let de_la_semana = hecho.dia.de_la_semana() as i64;
    match ficha.agrupacion {
        Agrupacion::Hora if ficha.tipo == TipoGrafica::MapaCalor => {
            hecho.clave.map(|hora| format!("{de_la_semana}-{hora}"))
        }
        Agrupacion::Dia | Agrupacion::Semana | Agrupacion::Mes => {
            Some(primero_del_grupo(ficha.agrupacion, hecho.dia).to_string())
        }
        Agrupacion::DiaSemana => Some(de_la_semana.to_string()),
        _ => hecho.clave.map(|clave| clave.to_string()),
    }
}

/// Un grupo de una sola medida, antes de unirlo con los de las demás.
struct Suelto {
    clave: Option<String>,
    nombre: Option<String>,
    color: Option<String>,
    valor: Option<f64>,
}

/// Junta lo hecho en los grupos de la gráfica. Los que van en orden salen todos, también los que
/// están en blanco: un hueco se tiene que ver.
fn agrupar(
    ficha: &FichaGrafica,
    una: &MedidaDeGrafica,
    dias: &[Dia],
    hechos: &[Hecho],
) -> Vec<Suelto> {
    let agrupacion = ficha.agrupacion;
    // Las claves que tienen que estar, en el orden en el que se pintan.
    let mut claves: Vec<Option<String>> = match agrupacion {
        // Los 168 cuadros: las 24 horas del lunes, las del martes...
        Agrupacion::Hora if ficha.tipo == TipoGrafica::MapaCalor => (0..7 * 24)
            .map(|n| Some(format!("{}-{}", n / 24, n % 24)))
            .collect(),
        Agrupacion::Dia | Agrupacion::Semana | Agrupacion::Mes => {
            let primeros: BTreeSet<Dia> = dias
                .iter()
                .map(|dia| primero_del_grupo(agrupacion, *dia))
                .collect();
            primeros.iter().map(|dia| Some(dia.to_string())).collect()
        }
        Agrupacion::DiaSemana => (0..7).map(|n| Some(n.to_string())).collect(),
        Agrupacion::Hora => (0..24).map(|n| Some(n.to_string())).collect(),
        _ => Vec::new(),
    };
    let mut grupos: HashMap<Option<String>, Grupo> = HashMap::new();
    for clave in &claves {
        grupos.insert(clave.clone(), Grupo::default());
    }
    for hecho in hechos {
        let clave = clave_de(ficha, hecho);
        let grupo = grupos.entry(clave.clone()).or_insert_with(|| {
            claves.push(clave);
            Grupo::default()
        });
        grupo.nombre.clone_from(&hecho.nombre);
        grupo.color.clone_from(&hecho.color);
        grupo.anadir(hecho);
    }

    // En el acumulado, cada uno lleva también lo de los anteriores.
    let mut sesiones: BTreeSet<i64> = BTreeSet::new();
    let mut llevado = 0.0;
    let mut sueltos = Vec::new();
    for clave in claves {
        let grupo = grupos.remove(&clave).unwrap_or_default();
        let mut valor = grupo.valor(una.medida, una.calculo);
        if una.calculo == Calculo::Acumulado {
            llevado += valor.unwrap_or_default();
            sesiones.extend(&grupo.sesiones);
            valor = Some(match una.medida {
                MedidaGrafica::Sesiones => sesiones.len() as f64,
                _ => llevado,
            });
        }
        sueltos.push(Suelto {
            clave,
            nombre: grupo.nombre,
            color: grupo.color,
            valor,
        });
    }
    sueltos
}

/// Une los grupos de todas las medidas: cada punto lleva el valor de cada una.
fn unir(ficha: &FichaGrafica, por_medida: Vec<Vec<Suelto>>) -> Vec<Punto> {
    // Lo que vale una medida en un grupo en el que no hay nada suyo: cero o, en un ritmo, nada.
    let en_blanco: Vec<Option<f64>> = ficha
        .medidas
        .iter()
        .map(|una| Grupo::default().valor(una.medida, una.calculo))
        .collect();
    let mut puntos: Vec<Punto> = Vec::new();
    let mut donde: HashMap<Option<String>, usize> = HashMap::new();
    for (posicion, sueltos) in por_medida.into_iter().enumerate() {
        for suelto in sueltos {
            let cual = *donde.entry(suelto.clave.clone()).or_insert(puntos.len());
            if cual == puntos.len() {
                puntos.push(Punto {
                    clave: suelto.clave,
                    nombre: suelto.nombre,
                    color: suelto.color,
                    valores: en_blanco.clone(),
                });
            }
            puntos[cual].valores[posicion] = suelto.valor;
        }
    }

    let con_nombre = matches!(
        ficha.agrupacion,
        Agrupacion::Proyecto
            | Agrupacion::Etiqueta
            | Agrupacion::Plantilla
            | Agrupacion::Aplicacion
    );
    if con_nombre {
        let hay_algo = |valor: &Option<f64>| valor.is_some_and(|valor| valor != 0.0);
        puntos.retain(|punto| punto.valores.iter().any(hay_algo));
        // El mayor en la primera medida va delante. Con dos iguales, por orden alfabético.
        puntos.sort_by(|uno, otro| {
            let por_valor = otro.valores[0].partial_cmp(&uno.valores[0]);
            por_valor
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| uno.nombre.cmp(&otro.nombre))
        });
    }
    puntos
}

/// Lo de cada sesión en cada día, con el grupo al que va.
fn leer_hechos(
    conexion: &Connection,
    (medida, campo): (MedidaGrafica, Option<i64>),
    agrupacion: Agrupacion,
    filtros: [&Filtros; 2],
    tramo: (Dia, Dia),
) -> Resultado<Vec<Hecho>> {
    let por_horas = agrupacion == Agrupacion::Hora;
    // De dónde sale el grupo. Lo que no tiene ninguno se queda con la clave vacía.
    let (union, clave, nombre, color) = match agrupacion {
        Agrupacion::Hora => ("", "h.hora", "NULL", "NULL"),
        Agrupacion::Proyecto => (
            "JOIN proyecto x ON x.id = h.proyecto_id",
            "x.id",
            "x.nombre",
            "x.color",
        ),
        Agrupacion::Etiqueta => (
            "LEFT JOIN (SELECT se.sesion_id, e.* FROM sesion_etiqueta se
               JOIN etiqueta e ON e.id = se.etiqueta_id AND e.borrado_en IS NULL) x
               ON x.sesion_id = h.sesion_id",
            "x.id",
            "x.nombre",
            "x.color",
        ),
        // La copia de un proyecto cuenta como la general de la que salió.
        Agrupacion::Plantilla => (
            "LEFT JOIN sesion s ON s.id = h.sesion_id
             LEFT JOIN plantilla x ON x.id = s.plantilla_id AND x.borrado_en IS NULL",
            "coalesce(x.origen_id, x.id)",
            "x.nombre",
            "NULL",
        ),
        Agrupacion::Aplicacion => (
            "LEFT JOIN aplicacion x ON x.id = h.aplicacion_id",
            "x.id",
            "x.nombre",
            "NULL",
        ),
        _ => ("", "NULL", "NULL", "NULL"),
    };
    // Lo añadido a mano se apunta a mediodía, pero no se sabe a qué hora se escribió.
    let con_hora = if por_horas {
        "AND h.sesion_id IS NOT NULL"
    } else {
        ""
    };
    let consulta = format!(
        "{} SELECT h.dia, h.sesion_id, {clave} AS clave, min({nombre}), min({color}),
           sum(h.valor), sum(h.otro)
         FROM ({}) h {union}
         WHERE h.dia BETWEEN :desde AND :hasta {con_hora}
         GROUP BY h.dia, h.sesion_id, clave",
        elegidas(),
        fuente(medida, campo, por_horas)?
    );
    let filas = con_valores(conexion, &consulta, filtros, tramo, |fila| {
        Ok((
            fila.get::<_, String>(0)?,
            Hecho {
                dia: tramo.0, // se pone abajo: aquí un fallo no se podría contar
                sesion: fila.get(1)?,
                clave: fila.get(2)?,
                nombre: fila.get(3)?,
                color: fila.get(4)?,
                valor: fila.get(5)?,
                otro: fila.get(6)?,
            },
        ))
    })?;
    filas
        .into_iter()
        .map(|(dia, hecho)| {
            Ok(Hecho {
                dia: leer_dia(&dia)?,
                ..hecho
            })
        })
        .collect()
}

/// La consulta que da lo que se mide. Todas tienen las mismas columnas: `sesion_id`,
/// `proyecto_id`, `aplicacion_id`, `dia`, `hora`, `valor` y `otro`.
fn fuente(medida: MedidaGrafica, campo: Option<i64>, por_horas: bool) -> Resultado<String> {
    // Lo corregido con el total del editor suma en el avance, pero no son palabras escritas.
    let escritas = "r.escritas * (r.origen <> 'ajuste')";
    // Pasar a la hora local es lo que más tarda: solo se hace si se agrupa por horas.
    let hora_de = |momento: &str| {
        if por_horas {
            format!("CAST(strftime('%H', {momento}, 'localtime') AS INTEGER)")
        } else {
            "NULL".into()
        }
    };
    let palabras = |cifra: &str, otro: &str| {
        let hora = hora_de("r.momento");
        format!(
            "SELECT r.sesion_id, r.proyecto_id, r.aplicacion_id, r.dia, {hora} AS hora,
               {cifra} AS valor, {otro} AS otro
             FROM registro_palabras r JOIN proyecto p ON p.id = r.proyecto_id
             WHERE r.dia BETWEEN :desde AND :hasta AND {PALABRAS_ELEGIDAS}"
        )
    };
    // Lo que va entero al momento en que empezó, con la hora local.
    let al_empezar = |tabla: &str, inicio: &str, valor: &str, otro: &str, cuales: &str| {
        let hora = hora_de(inicio);
        format!(
            "SELECT s.id AS sesion_id, s.proyecto_id, NULL AS aplicacion_id,
               date({inicio}, 'localtime') AS dia, {hora} AS hora,
               {valor} AS valor, {otro} AS otro
             FROM {tabla} WHERE s.id IN (SELECT id FROM elegida) {cuales}"
        )
    };
    // La misma regla que en el detalle de los días: en una pausa hecha a mano no se sale de nada.
    let fuera = "AND f.papel = 'fuera' AND NOT EXISTS (SELECT 1 FROM pausa p
        WHERE p.sesion_id = f.sesion_id AND p.origen = 'manual' AND p.inicio <= f.inicio
          AND (p.fin IS NULL OR p.fin > f.inicio))";
    let tramos = "tramo_foco f JOIN sesion s ON s.id = f.sesion_id";
    let duro = |que: &str| {
        format!("unixepoch(coalesce({que}.fin, s.fin, s.ultima_senal)) - unixepoch({que}.inicio)")
    };

    Ok(match medida {
        MedidaGrafica::Escritas => palabras(escritas, "0"),
        MedidaGrafica::Borradas => palabras("r.borradas * (r.origen <> 'ajuste')", "0"),
        MedidaGrafica::Modificadas => palabras("r.modificadas", "0"),
        MedidaGrafica::Pegadas => palabras("r.pegadas", "0"),
        MedidaGrafica::Avance => palabras("r.escritas + r.pegadas - r.borradas", escritas),
        MedidaGrafica::Tiempo => tiempo("t.trabajado_s", "0", por_horas),
        MedidaGrafica::Ritmo => format!(
            "{} UNION ALL {}",
            palabras(escritas, "0"),
            tiempo("0", "t.trabajado_s", por_horas)
        ),
        // Por horas cuenta la hora en la que empezó; si no, cada día en el que estuvo.
        MedidaGrafica::Sesiones if por_horas => al_empezar("sesion s", "s.inicio", "1", "0", ""),
        MedidaGrafica::Sesiones => tiempo("1", "0", false),
        MedidaGrafica::Pausa => al_empezar(
            "pausa a JOIN sesion s ON s.id = a.sesion_id",
            "a.inicio",
            &duro("a"),
            "0",
            "",
        ),
        MedidaGrafica::Salidas => al_empezar(
            tramos,
            "f.inicio",
            // Varios programas seguidos son una sola salida.
            "coalesce((SELECT a.papel FROM tramo_foco a WHERE a.sesion_id = f.sesion_id
               AND a.id < f.id ORDER BY a.id DESC LIMIT 1) <> 'fuera', 0)",
            "0",
            fuera,
        ),
        MedidaGrafica::Fuera => al_empezar(tramos, "f.inicio", &duro("f"), "0", fuera),
        // De las que se pusieron, cuántas se alcanzaron. Solo de sesiones terminadas: en una
        // abierta todavía hay tiempo.
        MedidaGrafica::Metas => al_empezar(
            "sesion s",
            "s.inicio",
            "(s.meta_minutos IS NOT NULL AND s.meta_tiempo_en IS NOT NULL)
               + (s.meta_palabras IS NOT NULL AND s.meta_palabras_en IS NOT NULL)",
            "(s.meta_minutos IS NOT NULL) + (s.meta_palabras IS NOT NULL)",
            "AND s.estado = 'finalizada'",
        ),
        MedidaGrafica::Campo => {
            let campo = campo.ok_or(ErrorDatos::NoValido("Elige el campo que se mide."))?;
            al_empezar(
                "sesion_campo sc JOIN sesion s ON s.id = sc.sesion_id",
                "s.inicio",
                "sc.valor",
                "0",
                &format!("AND sc.campo_id = {campo}"),
            )
        }
    })
}

/// El tiempo trabajado `t.trabajado_s` de cada día o, si hace falta, de cada hora.
fn tiempo(valor: &str, otro: &str, por_horas: bool) -> String {
    let columnas = |dia: &str, hora: &str| {
        format!(
            "SELECT t.sesion_id, s.proyecto_id, NULL AS aplicacion_id, {dia} AS dia,
               {hora} AS hora, {valor} AS valor, {otro} AS otro"
        )
    };
    if !por_horas {
        return format!(
            "{} FROM v_sesion_dia t JOIN sesion s ON s.id = t.sesion_id
             WHERE t.sesion_id IN (SELECT id FROM elegida)",
            columnas("t.dia", "NULL")
        );
    }
    // Cada sesión se parte en cuartos de hora en punto, y a cada uno se le quitan sus pausas.
    // Son cuartos, y no horas, porque hay países con la hora desplazada 30 o 45 minutos.
    format!(
        "{} FROM (
           WITH RECURSIVE cuarto (sesion_id, desde, hasta, fin) AS (
             SELECT id, desde, min(fin, (desde / 900 + 1) * 900), fin
             FROM (SELECT id, unixepoch(inicio) AS desde,
                 unixepoch(coalesce(fin, ultima_senal)) AS fin
               FROM sesion WHERE id IN (SELECT id FROM elegida))
             UNION ALL
             SELECT sesion_id, hasta, min(fin, hasta + 900), fin FROM cuarto WHERE hasta < fin
           ),
           -- MATERIALIZED: la hora local se calcula una vez, y de ella salen el día y la hora
           con_hora AS MATERIALIZED (
             SELECT *, strftime('%Y-%m-%d %H', desde, 'unixepoch', 'localtime') AS local FROM cuarto
           )
           SELECT c.sesion_id, c.local,
             c.hasta - c.desde - coalesce((SELECT sum(max(0,
                 min(coalesce(unixepoch(p.fin), c.fin), c.hasta)
                   - max(unixepoch(p.inicio), c.desde)))
               FROM pausa p WHERE p.sesion_id = c.sesion_id), 0) AS trabajado_s
           FROM con_hora c
         ) t JOIN sesion s ON s.id = t.sesion_id",
        columnas(
            "substr(t.local, 1, 10)",
            "CAST(substr(t.local, 12) AS INTEGER)"
        )
    )
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::calendarios::pruebas::calendario;
    use crate::graficas::pruebas::{grafica, una_medida};
    use crate::graficas::Periodo;
    use crate::objetivos::pruebas::{dia, manana, momento, sesion};
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;

    fn diciembre() -> Fechas {
        Fechas {
            periodo: Periodo::Entre,
            desde: Some(dia("2026-12-01")),
            hasta: Some(dia("2026-12-31")),
        }
    }

    fn serie(base: &Base, ficha: &FichaGrafica) -> Serie {
        base.serie_de_grafica(ficha, &Filtros::default(), &diciembre(), &[], 0)
            .unwrap()
    }

    /// Los puntos que tienen algo, como «clave: valor».
    fn con_algo(serie: &Serie) -> Vec<(String, f64)> {
        let puntos = serie.puntos.iter();
        puntos
            .filter(|punto| punto.valores[0].is_some_and(|valor| valor != 0.0))
            .map(|punto| {
                let nombre = punto.nombre.clone().or(punto.clave.clone());
                (nombre.unwrap_or("nada".into()), punto.valores[0].unwrap())
            })
            .collect()
    }

    fn pares(esperado: &[(&str, f64)]) -> Vec<(String, f64)> {
        let pares = esperado.iter();
        pares.map(|(clave, n)| (clave.to_string(), *n)).collect()
    }

    /// Una sesión de 23:30 a 00:30 con 600 y 200 palabras, otra de media hora con 100, y 20
    /// añadidas a mano.
    fn con_datos() -> (Base, i64, i64, i64) {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let diario = base.crear_proyecto(&proyecto("Diario", 0), 0).unwrap();
        let noche = base.crear_etiqueta("noche", None).unwrap();
        let borrador = base.crear_etiqueta("borrador", None).unwrap();
        sesion(
            &mut base,
            novela,
            None,
            ("2026-12-10 23:30:00", "2026-12-11 00:30:00"),
            &[
                ("2026-12-10 23:40:00", None, 600),
                ("2026-12-11 00:10:00", None, 200),
            ],
            &Cierre {
                etiquetas: vec![noche, borrador],
                ..Cierre::default()
            },
        );
        manana(&mut base, diario, "2026-12-14", 100);
        let ahora = momento(&base, "2026-12-20 20:00:00");
        base.anadir_a_mano(diario, "2026-12-14", 20, ahora).unwrap();
        (base, novela, diario, noche)
    }

    #[test]
    fn por_dias_semanas_y_meses() {
        let (base, ..) = con_datos();
        let por_dias = serie(&base, &grafica(MedidaGrafica::Escritas, Agrupacion::Dia));
        // Los días en blanco también están.
        assert_eq!(por_dias.puntos.len(), 31);
        assert_eq!(por_dias.puntos[0].valores[0], Some(0.0));
        assert_eq!(por_dias.totales[0], Some(920.0));
        assert_eq!(
            con_algo(&por_dias),
            pares(&[
                ("2026-12-10", 600.0),
                ("2026-12-11", 200.0),
                ("2026-12-14", 120.0)
            ])
        );
        let por_semanas = serie(&base, &grafica(MedidaGrafica::Tiempo, Agrupacion::Semana));
        assert_eq!(
            con_algo(&por_semanas),
            pares(&[("2026-12-07", 3_600.0), ("2026-12-14", 1_800.0)])
        );
        // La que cruza la medianoche está en dos días, pero es una sola.
        let sesiones = serie(&base, &grafica(MedidaGrafica::Sesiones, Agrupacion::Mes));
        assert_eq!(con_algo(&sesiones), pares(&[("2026-12-01", 2.0)]));
        assert_eq!(sesiones.totales[0], Some(2.0));
    }

    #[test]
    fn media_maximo_y_acumulado() {
        let (base, ..) = con_datos();
        let mut ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Semana);
        ficha.medidas[0].calculo = Calculo::Media;
        let media = serie(&base, &ficha);
        assert_eq!(
            con_algo(&media),
            pares(&[("2026-12-07", 400.0), ("2026-12-14", 120.0)])
        );
        assert_eq!(media.totales[0].unwrap().round(), 307.0);
        // Una semana sin escribir no tiene media.
        assert_eq!(media.puntos[0].valores[0], None);

        ficha.medidas[0].calculo = Calculo::Maximo;
        let maximo = serie(&base, &ficha);
        assert_eq!(
            con_algo(&maximo),
            pares(&[("2026-12-07", 600.0), ("2026-12-14", 120.0)])
        );
        assert_eq!(maximo.totales[0], Some(600.0));

        ficha.medidas[0].calculo = Calculo::Acumulado;
        let valores: Vec<_> = serie(&base, &ficha)
            .puntos
            .iter()
            .map(|punto| punto.valores[0].unwrap())
            .collect();
        assert_eq!(valores, [0.0, 800.0, 920.0, 920.0, 920.0]);
        // Las sesiones acumuladas tampoco se repiten.
        let mut sesiones = grafica(MedidaGrafica::Sesiones, Agrupacion::Dia);
        sesiones.medidas[0].calculo = Calculo::Acumulado;
        assert_eq!(serie(&base, &sesiones).puntos[30].valores[0], Some(2.0));
    }

    #[test]
    fn el_ritmo_por_horas_reparte_el_tiempo_y_no_cuenta_lo_anadido_a_mano() {
        let (base, ..) = con_datos();
        let tiempo = serie(&base, &grafica(MedidaGrafica::Tiempo, Agrupacion::Hora));
        assert_eq!(tiempo.puntos.len(), 24);
        assert_eq!(
            con_algo(&tiempo),
            pares(&[("0", 1_800.0), ("10", 1_800.0), ("23", 1_800.0)])
        );
        let ritmo = serie(&base, &grafica(MedidaGrafica::Ritmo, Agrupacion::Hora));
        assert_eq!(
            con_algo(&ritmo),
            pares(&[("0", 400.0), ("10", 200.0), ("23", 1_200.0)])
        );
        // En una hora sin trabajar no es cero: no se sabe.
        assert_eq!(ritmo.puntos[5].valores[0], None);
    }

    #[test]
    fn el_mapa_de_calor_cruza_los_dias_de_la_semana_con_las_horas() {
        let (base, ..) = con_datos();
        let mut ficha = grafica(MedidaGrafica::Tiempo, Agrupacion::Hora);
        ficha.tipo = TipoGrafica::MapaCalor;
        let mapa = serie(&base, &ficha);
        assert_eq!(mapa.puntos.len(), 168);
        assert_eq!(mapa.puntos[24].clave.as_deref(), Some("1-0"));
        // La sesión que cruza la medianoche va del jueves a las 23 al viernes a las 0.
        assert_eq!(
            con_algo(&mapa),
            pares(&[("0-10", 1_800.0), ("3-23", 1_800.0), ("4-0", 1_800.0)])
        );
        assert_eq!(mapa.totales[0], Some(5_400.0));
        let elemento = base
            .elemento_de_grafica(
                &ficha,
                &Filtros::default(),
                &diciembre(),
                &[],
                Some("4-0"),
                0,
            )
            .unwrap();
        assert_eq!(elemento.sesiones.len(), 1);
        assert_eq!(elemento.sesiones[0].valores, [Some(1_800.0)]);
    }

    #[test]
    fn a_cada_hora_se_le_quitan_sus_pausas() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let horas = ("2026-12-10 10:30:00", "2026-12-10 12:10:00");
        let una = sesion(&mut base, novela, None, horas, &[], &Cierre::default());
        let inicio = momento(&base, "2026-12-10 10:50:00");
        let fin = momento(&base, "2026-12-10 11:20:00");
        base.conexion
            .execute(
                "INSERT INTO pausa (sesion_id, inicio, fin, origen)
                 VALUES (?1, strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch'),
                   strftime('%Y-%m-%dT%H:%M:%SZ', ?3, 'unixepoch'), 'manual')",
                [una, inicio, fin],
            )
            .unwrap();
        let tiempo = serie(&base, &grafica(MedidaGrafica::Tiempo, Agrupacion::Hora));
        assert_eq!(
            con_algo(&tiempo),
            pares(&[("10", 1_200.0), ("11", 2_400.0), ("12", 600.0)])
        );
        assert_eq!(tiempo.totales[0], Some(4_200.0));
        let pausa = serie(&base, &grafica(MedidaGrafica::Pausa, Agrupacion::Hora));
        assert_eq!(con_algo(&pausa), pares(&[("10", 1_800.0)]));
    }

    #[test]
    fn por_proyecto_y_por_etiqueta() {
        let (base, ..) = con_datos();
        let proyectos = serie(
            &base,
            &grafica(MedidaGrafica::Escritas, Agrupacion::Proyecto),
        );
        assert_eq!(
            con_algo(&proyectos),
            pares(&[("Novela", 800.0), ("Diario", 120.0)])
        );
        assert!(proyectos.puntos[0].color.is_some());
        // La sesión cuenta entera en sus dos etiquetas, pero el total no la repite.
        let etiquetas = serie(
            &base,
            &grafica(MedidaGrafica::Escritas, Agrupacion::Etiqueta),
        );
        assert_eq!(
            con_algo(&etiquetas),
            pares(&[("borrador", 800.0), ("noche", 800.0), ("nada", 120.0)])
        );
        assert_eq!(etiquetas.totales[0], Some(920.0));
    }

    #[test]
    fn los_filtros_se_suman_y_desvinculada_solo_usa_los_suyos() {
        let (base, novela, diario, noche) = con_datos();
        let del_panel = Filtros {
            proyecto: Some(diario),
            ..Filtros::default()
        };
        let total = |ficha: &FichaGrafica| {
            base.serie_de_grafica(ficha, &del_panel, &diciembre(), &[], 0)
                .unwrap()
                .totales[0]
        };
        let mut ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Dia);
        assert_eq!(total(&ficha), Some(120.0));
        ficha.filtros.etiquetas = vec![noche];
        assert_eq!(total(&ficha), Some(0.0));
        ficha.desvinculada = true;
        assert_eq!(total(&ficha), Some(800.0));
        ficha.filtros = Filtros {
            proyecto: Some(novela),
            ..Filtros::default()
        };
        assert_eq!(total(&ficha), Some(800.0));
    }

    #[test]
    fn los_dias_elegidos_mandan_sobre_las_fechas() {
        let (base, ..) = con_datos();
        let elegidos = [dia("2026-12-14"), dia("2026-12-10")];
        let semana = Fechas {
            periodo: Periodo::Ultimos7,
            desde: None,
            hasta: None,
        };
        let ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Dia);
        let serie = base
            .serie_de_grafica(&ficha, &Filtros::default(), &semana, &elegidos, 0)
            .unwrap();
        // El 11 queda en medio, pero no se ha elegido.
        assert_eq!(serie.puntos.len(), 2);
        assert_eq!(serie.totales[0], Some(720.0));
    }

    #[test]
    fn el_porcentaje_de_metas_es_de_las_que_se_pusieron() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        for (dia, metas) in [
            (
                "2026-12-10",
                "meta_palabras = 50, meta_palabras_en = inicio",
            ),
            (
                "2026-12-11",
                "meta_palabras = 900, meta_minutos = 10, meta_tiempo_en = fin",
            ),
            ("2026-12-12", "meta_palabras = NULL, meta_minutos = NULL"),
        ] {
            let una = manana(&mut base, novela, dia, 100);
            let orden = format!("UPDATE sesion SET {metas} WHERE id = {una}");
            base.conexion.execute(&orden, []).unwrap();
        }
        let metas = serie(&base, &grafica(MedidaGrafica::Metas, Agrupacion::Dia));
        assert_eq!(metas.totales[0].unwrap().round(), 67.0);
        assert_eq!(
            con_algo(&metas),
            pares(&[("2026-12-10", 100.0), ("2026-12-11", 50.0)])
        );
        // Sin ninguna meta puesta no es un 0 %.
        assert_eq!(metas.puntos[11].valores[0], None);
    }

    /// Las gráficas y los calendarios salen de consultas distintas: tienen que decir lo mismo.
    #[test]
    fn cuadran_con_los_calendarios() {
        let (base, _, diario, noche) = con_datos();
        let tramo = (dia("2026-12-01"), dia("2026-12-31"));
        for filtros in [
            Filtros::default(),
            Filtros {
                proyecto: Some(diario),
                ..Filtros::default()
            },
            Filtros {
                etiquetas: vec![noche],
                ..Filtros::default()
            },
        ] {
            let suyo = base
                .totales_de_calendario(&calendario("Todo"), &filtros, tramo)
                .unwrap();
            let total = |medida, calculo| {
                let mut ficha = grafica(medida, Agrupacion::Dia);
                ficha.medidas[0].calculo = calculo;
                base.serie_de_grafica(&ficha, &filtros, &diciembre(), &[], 0)
                    .unwrap()
                    .totales[0]
            };
            let cifra = |n: i64| Some(n as f64);
            let suma = Calculo::Suma;
            assert_eq!(
                total(MedidaGrafica::Escritas, suma),
                cifra(suyo.total.escritas)
            );
            assert_eq!(total(MedidaGrafica::Avance, suma), cifra(suyo.total.avance));
            assert_eq!(
                total(MedidaGrafica::Tiempo, suma),
                cifra(suyo.total.segundos)
            );
            assert_eq!(
                total(MedidaGrafica::Sesiones, suma),
                cifra(suyo.total.sesiones)
            );
            assert_eq!(total(MedidaGrafica::Escritas, Calculo::Media), suyo.media);
            // El calendario quita los decimales del ritmo.
            let ritmo = total(MedidaGrafica::Ritmo, suma).map(|ritmo| ritmo as i64);
            assert_eq!(ritmo, suyo.por_hora);
        }
    }

    /// Ninguna combinación de las que se pueden elegir da una consulta que falle.
    #[test]
    fn todas_las_medidas_se_pueden_leer() {
        use Agrupacion as A;
        use MedidaGrafica as M;
        let (base, ..) = con_datos();
        let medidas = [
            M::Escritas,
            M::Borradas,
            M::Modificadas,
            M::Pegadas,
            M::Avance,
            M::Tiempo,
            M::Pausa,
            M::Sesiones,
            M::Salidas,
            M::Fuera,
            M::Ritmo,
            M::Metas,
            M::Campo,
        ];
        let agrupaciones = [
            A::Dia,
            A::Semana,
            A::Mes,
            A::DiaSemana,
            A::Hora,
            A::Proyecto,
            A::Etiqueta,
            A::Plantilla,
            A::Aplicacion,
        ];
        let mut leidas = 0;
        for medida in medidas {
            for agrupacion in agrupaciones {
                let mut ficha = grafica(medida, agrupacion);
                ficha.medidas[0].campo = (medida == M::Campo).then_some(1);
                if ficha.comprobar().is_ok() {
                    serie(&base, &ficha);
                    leidas += 1;
                }
            }
        }
        assert_eq!(leidas, 13 * 9 - 8 - 2);
    }

    #[test]
    fn varias_medidas_se_unen_en_los_mismos_puntos() {
        let (base, ..) = con_datos();
        let mut ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Dia);
        ficha.medidas.push(una_medida(MedidaGrafica::Tiempo));
        ficha.medidas.push(una_medida(MedidaGrafica::Ritmo));
        let por_dias = serie(&base, &ficha);
        assert_eq!(por_dias.puntos.len(), 31);
        assert_eq!(
            por_dias.totales,
            [Some(920.0), Some(5_400.0), Some(920.0 / 1.5)]
        );
        // El día 10: 600 palabras en media hora.
        assert_eq!(
            por_dias.puntos[9].valores,
            [Some(600.0), Some(1_800.0), Some(1_200.0)]
        );
        // Un día en blanco no tiene ritmo.
        assert_eq!(por_dias.puntos[0].valores, [Some(0.0), Some(0.0), None]);

        // Por proyecto manda la primera: en tiempo también va delante la novela.
        ficha.agrupacion = Agrupacion::Proyecto;
        let proyectos = serie(&base, &ficha).puntos;
        assert_eq!(proyectos[1].nombre.as_deref(), Some("Diario"));
        assert_eq!(
            proyectos[1].valores,
            [Some(120.0), Some(1_800.0), Some(240.0)]
        );
    }

    #[test]
    fn detras_de_una_barra_estan_sus_sesiones() {
        let (base, _, diario, noche) = con_datos();
        let mirar = |ficha: &FichaGrafica, clave: Option<&str>| {
            base.elemento_de_grafica(ficha, &Filtros::default(), &diciembre(), &[], clave, 0)
                .unwrap()
        };
        let mut ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Dia);
        ficha.medidas.push(una_medida(MedidaGrafica::Tiempo));
        // De la sesión que cruza la medianoche, solo la parte de ese día.
        let once = mirar(&ficha, Some("2026-12-11"));
        assert_eq!(once.sesiones.len(), 1);
        assert_eq!(once.sesiones[0].valores, [Some(200.0), Some(1_800.0)]);
        assert_eq!(once.sesiones[0].ficha.escritas, 800);
        assert_eq!(once.a_mano, None);
        // Lo añadido a mano va aparte.
        let catorce = mirar(&ficha, Some("2026-12-14"));
        assert_eq!(catorce.sesiones[0].valores, [Some(100.0), Some(1_800.0)]);
        assert_eq!(catorce.a_mano, Some(vec![Some(20.0), Some(0.0)]));
        // Un día en blanco no tiene nada.
        assert!(mirar(&ficha, Some("2026-12-01")).sesiones.is_empty());

        // En el acumulado salen las de ese grupo, y la más reciente primero.
        ficha.agrupacion = Agrupacion::Mes;
        ficha.medidas[0].calculo = Calculo::Acumulado;
        let mes = mirar(&ficha, Some("2026-12-01"));
        let suyas: Vec<_> = mes.sesiones.iter().map(|una| una.valores[0]).collect();
        assert_eq!(suyas, [Some(100.0), Some(800.0)]);

        let por = |agrupacion, clave: Option<String>| {
            let ficha = grafica(MedidaGrafica::Escritas, agrupacion);
            mirar(&ficha, clave.as_deref()).sesiones.len()
        };
        assert_eq!(por(Agrupacion::Proyecto, Some(diario.to_string())), 1);
        assert_eq!(por(Agrupacion::Etiqueta, Some(noche.to_string())), 1);
        assert_eq!(por(Agrupacion::Etiqueta, None), 1);
        assert_eq!(por(Agrupacion::Hora, Some("23".into())), 1);
        assert_eq!(por(Agrupacion::DiaSemana, Some("0".into())), 1);
    }
}
