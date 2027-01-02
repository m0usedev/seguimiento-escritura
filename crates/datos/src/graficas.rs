//! Las gráficas del panel: qué enseña cada una, cómo se agrupa y sus filtros.
//!
//! Aquí se guardan. Las cifras que pintan se calculan en `series_de_grafica.rs`.

use nucleo::Dia;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::etiquetas::ETIQUETAS_DE_GRAFICA;
use crate::objetivos::leer_dia;
use crate::panel::{comprobar_tramo, Filtros};
use crate::tarjetas::{comprobar_color, comprobar_tamano, exigir_una, AL_FINAL};
use crate::{Base, ErrorDatos, Resultado};

/// Declara una lista de opciones con el texto con el que se guarda cada una.
///
/// Es una macro: escribe por nosotros el `enum` y las funciones `texto` y `leer`. Sin ella habría
/// que repetir lo mismo en los seis de abajo. Un texto que no se conoce se lee como la primera.
macro_rules! opciones {
    ($(#[$nota:meta])* $nombre:ident { $primera:ident = $texto:literal,
        $($otra:ident = $otro_texto:literal),+ $(,)? }) => {
        $(#[$nota])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(rename_all = "snake_case")]
        pub enum $nombre { $primera, $($otra),+ }

        impl $nombre {
            /// Cómo se guarda.
            pub(crate) fn texto(self) -> &'static str {
                match self { Self::$primera => $texto, $(Self::$otra => $otro_texto),+ }
            }

            pub(crate) fn leer(texto: &str) -> Self {
                match texto { $($otro_texto => Self::$otra,)+ _ => Self::$primera }
            }
        }
    };
}

opciones! {
    /// Cómo se coloca todo. En `Ejes` van las barras, las líneas y las áreas, que se mezclan.
    /// `MapaCalor` cruza los días de la semana con las horas: se guarda agrupado por horas.
    TipoGrafica {
        Ejes = "ejes", Dispersion = "dispersion", Cifra = "cifra", Tabla = "tabla",
        Circular = "circular", MapaCalor = "mapa_calor",
    }
}

opciones! {
    /// Cómo se dibuja una medida.
    Forma { Barras = "barras", Lineas = "lineas", Area = "area" }
}

opciones! {
    /// Lo que mide. Los tiempos, en segundos.
    MedidaGrafica {
        Escritas = "escritas", Borradas = "borradas", Modificadas = "modificadas",
        Pegadas = "pegadas", Avance = "avance", Tiempo = "tiempo", Pausa = "pausa",
        Sesiones = "sesiones", Salidas = "salidas", Fuera = "fuera", Ritmo = "ritmo",
        Metas = "metas", Campo = "campo",
    }
}

opciones! {
    /// Qué es cada barra, o cada punto.
    Agrupacion {
        Dia = "dia", Semana = "semana", Mes = "mes", DiaSemana = "dia_semana", Hora = "hora",
        Proyecto = "proyecto", Etiqueta = "etiqueta", Plantilla = "plantilla",
        Aplicacion = "aplicacion",
    }
}

opciones! {
    /// Qué se hace con los días de un mismo grupo.
    Calculo { Suma = "suma", Media = "media", Maximo = "maximo", Acumulado = "acumulado" }
}

opciones! {
    /// Las fechas que se ven en las gráficas.
    Periodo {
        Ultimos30 = "ultimos30", Ultimos7 = "ultimos7", Ultimos90 = "ultimos90",
        EsteAnio = "este_anio", Todo = "todo", Entre = "entre",
    }
}

/// El filtro de fechas del panel.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Fechas {
    pub periodo: Periodo,
    /// Solo cuentan con `Entre`.
    pub desde: Option<Dia>,
    pub hasta: Option<Dia>,
}

/// Cuántas medidas caben en una gráfica: las mismas que colores se distinguen bien.
const MAXIMO_DE_MEDIDAS: usize = 4;

/// Una de las medidas de una gráfica.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MedidaDeGrafica {
    pub medida: MedidaGrafica,
    /// Cuál, si mide un campo propio.
    pub campo: Option<i64>,
    pub calculo: Calculo,
    /// Solo cuenta si la gráfica es de ejes.
    pub forma: Forma,
    /// Vacío: el que le toca por su orden.
    pub color: Option<String>,
}

/// Lo que se rellena al crear o cambiar una gráfica.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FichaGrafica {
    pub nombre: String,
    pub tipo: TipoGrafica,
    /// En una de dispersión, la primera va a lo ancho y la segunda a lo alto.
    pub medidas: Vec<MedidaDeGrafica>,
    pub agrupacion: Agrupacion,
    /// Se suman a los del panel.
    pub filtros: Filtros,
    /// Si no hace caso de los filtros del panel. Las fechas le afectan igual.
    pub desvinculada: bool,
    pub ancho: i64,
    pub alto: i64,
}

/// Una gráfica guardada.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Grafica {
    pub id: i64,
    /// Su sitio en el panel, entre las demás gráficas y los calendarios.
    pub orden: i64,
    #[serde(flatten)]
    pub ficha: FichaGrafica,
}

impl MedidaGrafica {
    pub(crate) fn es_de_palabras(self) -> bool {
        matches!(
            self,
            Self::Escritas | Self::Borradas | Self::Modificadas | Self::Pegadas | Self::Avance
        )
    }

    /// Las que son una división, como palabras entre horas. No se pueden sumar.
    pub(crate) fn es_proporcion(self) -> bool {
        matches!(self, Self::Ritmo | Self::Metas)
    }
}

impl Agrupacion {
    /// Si los grupos van uno detrás de otro en el tiempo.
    pub(crate) fn es_de_fechas(self) -> bool {
        matches!(self, Self::Dia | Self::Semana | Self::Mes)
    }
}

impl TipoGrafica {
    /// Las medidas que puede llevar: las que menos y las que más.
    fn cuantas_medidas(self) -> (usize, usize) {
        match self {
            Self::Cifra | Self::Circular | Self::MapaCalor => (1, 1),
            Self::Dispersion => (2, 2),
            Self::Ejes | Self::Tabla => (1, MAXIMO_DE_MEDIDAS),
        }
    }
}

impl FichaGrafica {
    /// Falla si lo elegido no se puede pintar. El nombre se mira al guardar.
    pub(crate) fn comprobar(&self) -> Resultado<()> {
        let (menos, mas) = self.tipo.cuantas_medidas();
        if !(menos..=mas).contains(&self.medidas.len()) {
            return Err(ErrorDatos::NoValido(match self.tipo {
                TipoGrafica::Cifra => "Una cifra lleva una sola medida.",
                TipoGrafica::Circular => "La circular lleva una sola medida.",
                TipoGrafica::MapaCalor => "El mapa de calor lleva una sola medida.",
                TipoGrafica::Dispersion => "La dispersión necesita dos medidas.",
                _ => "Elige entre una y cuatro medidas.",
            }));
        }
        for (posicion, una) in self.medidas.iter().enumerate() {
            let es_la_misma = |otra: &MedidaDeGrafica| {
                (otra.medida, otra.campo, otra.calculo) == (una.medida, una.campo, una.calculo)
            };
            if self.medidas[..posicion].iter().any(es_la_misma) {
                return Err(ErrorDatos::NoValido("Esa medida ya está en la gráfica."));
            }
            self.comprobar_medida(una)?;
        }
        // Con las horas o los proyectos saldrían muy pocos puntos para ver una relación.
        if self.tipo == TipoGrafica::Dispersion && !self.agrupacion.es_de_fechas() {
            return Err(ErrorDatos::NoValido(
                "La dispersión solo va por días, semanas o meses.",
            ));
        }
        if self.tipo == TipoGrafica::MapaCalor && self.agrupacion != Agrupacion::Hora {
            return Err(ErrorDatos::NoValido("El mapa de calor va por horas."));
        }
        if self.tipo == TipoGrafica::Circular {
            self.comprobar_circular()?;
        }
        comprobar_tamano(self.ancho, self.alto)
    }

    /// Falla si las partes no suman el total, que es lo que enseña una circular.
    fn comprobar_circular(&self) -> Resultado<()> {
        // Por etiqueta no: una sesión con dos contaría dos veces.
        if !matches!(
            self.agrupacion,
            Agrupacion::Proyecto | Agrupacion::Plantilla | Agrupacion::Aplicacion
        ) {
            return Err(ErrorDatos::NoValido(
                "La circular solo va por proyecto, plantilla o aplicación.",
            ));
        }
        // El avance puede ser negativo, y una parte no.
        let se_reparte = |una: &MedidaDeGrafica| {
            !una.medida.es_proporcion()
                && una.medida != MedidaGrafica::Avance
                && una.calculo == Calculo::Suma
        };
        if !self.medidas.iter().all(se_reparte) {
            return Err(ErrorDatos::NoValido(
                "Esa medida no se puede repartir en una circular.",
            ));
        }
        Ok(())
    }

    /// Falla si una medida no va con el resto de la gráfica.
    fn comprobar_medida(&self, una: &MedidaDeGrafica) -> Resultado<()> {
        let medida = una.medida;
        comprobar_color(una.color.as_deref())?;
        if (medida == MedidaGrafica::Campo) != una.campo.is_some() {
            return Err(ErrorDatos::NoValido("Elige el campo que se mide."));
        }
        if medida.es_proporcion() && una.calculo != Calculo::Suma {
            return Err(ErrorDatos::NoValido("Esa medida no lleva cálculo."));
        }
        if una.calculo == Calculo::Acumulado {
            match self.tipo {
                TipoGrafica::Cifra => {
                    return Err(ErrorDatos::NoValido("Una cifra no se puede acumular."));
                }
                // Dos cosas que solo crecen parecen siempre relacionadas, aunque no lo estén.
                TipoGrafica::Dispersion => {
                    return Err(ErrorDatos::NoValido("La dispersión no se puede acumular."));
                }
                _ => {}
            }
        }
        // Una cifra no tiene grupos: lo demás no le afecta.
        if self.tipo == TipoGrafica::Cifra {
            return Ok(());
        }
        if una.calculo == Calculo::Acumulado && !self.agrupacion.es_de_fechas() {
            return Err(ErrorDatos::NoValido(
                "El acumulado solo va por días, semanas o meses.",
            ));
        }
        // De un programa solo se sabe qué palabras se escribieron en él.
        if self.agrupacion == Agrupacion::Aplicacion && !medida.es_de_palabras() {
            return Err(ErrorDatos::NoValido(
                "Por aplicación solo se pueden ver las palabras.",
            ));
        }
        // Lo apuntado y las metas son de la sesión entera, sin una hora.
        let sin_hora = matches!(medida, MedidaGrafica::Campo | MedidaGrafica::Metas);
        if self.agrupacion == Agrupacion::Hora && sin_hora {
            return Err(ErrorDatos::NoValido("Esa medida no tiene hora."));
        }
        let con_orden = self.agrupacion.es_de_fechas()
            || matches!(self.agrupacion, Agrupacion::Hora | Agrupacion::DiaSemana);
        if self.tipo == TipoGrafica::Ejes && una.forma != Forma::Barras && !con_orden {
            return Err(ErrorDatos::NoValido("Una línea necesita días u horas."));
        }
        Ok(())
    }
}

const PERIODO: &str = "panel_periodo";
const DESDE: &str = "panel_desde";
const HASTA: &str = "panel_hasta";

impl Base {
    /// Las fechas que se dejaron puestas. De partida, los últimos 30 días.
    pub fn fechas_del_panel(&self) -> Resultado<Fechas> {
        let dia = |clave: &str| -> Resultado<Option<Dia>> {
            let texto = self.ajuste(clave)?.unwrap_or_default();
            if texto.is_empty() {
                Ok(None)
            } else {
                leer_dia(&texto).map(Some)
            }
        };
        Ok(Fechas {
            periodo: Periodo::leer(&self.ajuste(PERIODO)?.unwrap_or_default()),
            desde: dia(DESDE)?,
            hasta: dia(HASTA)?,
        })
    }

    pub fn guardar_fechas_del_panel(&self, fechas: &Fechas, ahora: i64) -> Resultado<()> {
        // Falla si no son válidas, antes de guardar nada.
        self.tramo_de_fechas(fechas, ahora)?;
        let texto = |dia: Option<Dia>| dia.map(|dia| dia.to_string()).unwrap_or_default();
        self.guardar_ajuste(PERIODO, fechas.periodo.texto())?;
        self.guardar_ajuste(DESDE, &texto(fechas.desde))?;
        self.guardar_ajuste(HASTA, &texto(fechas.hasta))
    }

    /// El primer y el último día de unas fechas.
    pub(crate) fn tramo_de_fechas(&self, fechas: &Fechas, ahora: i64) -> Resultado<(Dia, Dia)> {
        let hoy = self.hoy(ahora)?;
        let tramo = match fechas.periodo {
            Periodo::Ultimos7 => (hoy.mas(-6), hoy),
            Periodo::Ultimos30 => (hoy.mas(-29), hoy),
            Periodo::Ultimos90 => (hoy.mas(-89), hoy),
            Periodo::EsteAnio => (hoy.primero_de_anio(), hoy),
            Periodo::Todo => (self.primer_dia()?.unwrap_or(hoy).min(hoy), hoy),
            Periodo::Entre => match (fechas.desde, fechas.hasta) {
                (Some(desde), Some(hasta)) => (desde, hasta),
                _ => return Err(ErrorDatos::NoValido("Elige las dos fechas.")),
            },
        };
        comprobar_tramo(tramo.0, tramo.1)?;
        Ok(tramo)
    }

    /// El primer día en el que hay algo apuntado.
    fn primer_dia(&self) -> Resultado<Option<Dia>> {
        let primero: Option<String> = self.conexion.query_row(
            "SELECT min(dia) FROM (SELECT min(dia) AS dia FROM v_registro
             UNION ALL SELECT min(dia_inicio) FROM sesion WHERE borrado_en IS NULL)",
            [],
            |fila| fila.get(0),
        )?;
        primero.map(|dia| leer_dia(&dia)).transpose()
    }

    /// Las gráficas del panel, en su orden.
    pub fn graficas(&self) -> Resultado<Vec<Grafica>> {
        let mut consulta = self.conexion.prepare(
            "SELECT id, nombre, tipo, agrupacion, proyecto_id, plantilla_id, desvinculada, ancho,
               alto, orden
             FROM grafica WHERE borrado_en IS NULL ORDER BY orden, id",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Grafica {
                id: fila.get(0)?,
                orden: fila.get(9)?,
                ficha: FichaGrafica {
                    nombre: fila.get(1)?,
                    tipo: TipoGrafica::leer(&fila.get::<_, String>(2)?),
                    medidas: Vec::new(),
                    agrupacion: Agrupacion::leer(&fila.get::<_, String>(3)?),
                    filtros: Filtros {
                        proyecto: fila.get(4)?,
                        plantilla: fila.get(5)?,
                        etiquetas: Vec::new(),
                    },
                    desvinculada: fila.get(6)?,
                    ancho: fila.get(7)?,
                    alto: fila.get(8)?,
                },
            })
        })?;
        let mut graficas: Vec<Grafica> = filas.collect::<Result<_, _>>()?;
        for Grafica { id, ficha, .. } in &mut graficas {
            ficha.medidas = leer_medidas(&self.conexion, *id)?;
            ficha.filtros.etiquetas = ETIQUETAS_DE_GRAFICA.leer(&self.conexion, *id)?;
        }
        // Si las que le faltan están en la papelera, no se ve hasta que vuelvan.
        graficas.retain(|una| una.ficha.medidas.len() >= una.ficha.tipo.cuantas_medidas().0);
        Ok(graficas)
    }

    /// Crea una gráfica, al final, o cambia la que se indique. Devuelve su número.
    pub fn guardar_grafica(&mut self, id: Option<i64>, ficha: &FichaGrafica) -> Resultado<i64> {
        ficha.comprobar()?;
        let nombre = ficha.nombre.trim();
        if nombre.is_empty() {
            return Err(ErrorDatos::NoValido("La gráfica necesita un nombre."));
        }
        let transaccion = self.conexion.transaction()?;
        let id = match id {
            Some(id) => id,
            None => {
                transaccion.execute(
                    &format!("INSERT INTO grafica (nombre, orden) VALUES ('', {AL_FINAL})"),
                    [],
                )?;
                transaccion.last_insert_rowid()
            }
        };
        exigir_una(transaccion.execute(
            "UPDATE grafica SET nombre = ?2, tipo = ?3, agrupacion = ?4, proyecto_id = ?5,
               plantilla_id = ?6, desvinculada = ?7, ancho = ?8, alto = ?9
             WHERE id = ?1 AND borrado_en IS NULL",
            params![
                id,
                nombre,
                ficha.tipo.texto(),
                ficha.agrupacion.texto(),
                ficha.filtros.proyecto,
                ficha.filtros.plantilla,
                ficha.desvinculada,
                ficha.ancho,
                ficha.alto
            ],
        )?)?;
        transaccion.execute("DELETE FROM grafica_medida WHERE grafica_id = ?1", [id])?;
        for (orden, una) in ficha.medidas.iter().enumerate() {
            transaccion.execute(
                "INSERT INTO grafica_medida VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    id,
                    orden as i64 + 1,
                    una.medida.texto(),
                    una.campo,
                    una.calculo.texto(),
                    una.forma.texto(),
                    una.color
                ],
            )?;
        }
        ETIQUETAS_DE_GRAFICA.cambiar(&transaccion, id, &ficha.filtros.etiquetas)?;
        transaccion.commit()?;
        Ok(id)
    }
}

/// Lo que enseña una gráfica. Un campo que está en la papelera se salta hasta que vuelva.
fn leer_medidas(conexion: &Connection, grafica: i64) -> Resultado<Vec<MedidaDeGrafica>> {
    let mut consulta = conexion.prepare(
        "SELECT m.medida, m.campo_id, m.calculo, m.forma, m.color
         FROM grafica_medida m LEFT JOIN campo c ON c.id = m.campo_id
         LEFT JOIN proyecto p ON p.id = c.proyecto_id
         WHERE m.grafica_id = ?1 AND c.borrado_en IS NULL AND p.borrado_en IS NULL
         ORDER BY m.orden",
    )?;
    let filas = consulta.query_map([grafica], |fila| {
        Ok(MedidaDeGrafica {
            medida: MedidaGrafica::leer(&fila.get::<_, String>(0)?),
            campo: fila.get(1)?,
            calculo: Calculo::leer(&fila.get::<_, String>(2)?),
            forma: Forma::leer(&fila.get::<_, String>(3)?),
            color: fila.get(4)?,
        })
    })?;
    Ok(filas.collect::<Result<_, _>>()?)
}

/// Elimina las gráficas que se han quedado sin nada que enseñar, al eliminar un campo.
pub(crate) fn eliminar_las_vacias(conexion: &Connection) -> Resultado<()> {
    conexion.execute(
        "DELETE FROM grafica WHERE (SELECT count(*) FROM grafica_medida WHERE grafica_id = grafica.id)
           < CASE tipo WHEN 'dispersion' THEN 2 ELSE 1 END",
        [],
    )?;
    Ok(())
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::campos::FichaCampo;
    use crate::objetivos::pruebas::{dia, manana, momento};
    use crate::papelera::Tipo;
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::tarjetas::pruebas::la_grafica;

    /// La suma de algo, en barras.
    pub fn una_medida(medida: MedidaGrafica) -> MedidaDeGrafica {
        MedidaDeGrafica {
            medida,
            campo: None,
            calculo: Calculo::Suma,
            forma: Forma::Barras,
            color: None,
        }
    }

    /// Una de barras que suma.
    pub fn grafica(medida: MedidaGrafica, agrupacion: Agrupacion) -> FichaGrafica {
        FichaGrafica {
            nombre: "Prueba".into(),
            tipo: TipoGrafica::Ejes,
            medidas: vec![una_medida(medida)],
            agrupacion,
            filtros: Filtros::default(),
            desvinculada: false,
            ancho: 2,
            alto: 1,
        }
    }

    #[test]
    fn de_partida_hay_cuatro_y_son_validas() {
        let base = en_memoria();
        let graficas = base.graficas().unwrap();
        let elegido: Vec<_> = graficas
            .iter()
            .map(|una| {
                (
                    una.ficha.medidas[0].medida,
                    una.ficha.agrupacion,
                    una.ficha.tipo,
                )
            })
            .collect();
        assert_eq!(
            elegido,
            [
                (MedidaGrafica::Escritas, Agrupacion::Dia, TipoGrafica::Ejes),
                (MedidaGrafica::Tiempo, Agrupacion::Semana, TipoGrafica::Ejes),
                (MedidaGrafica::Ritmo, Agrupacion::Hora, TipoGrafica::Ejes),
                (MedidaGrafica::Metas, Agrupacion::Dia, TipoGrafica::Cifra),
            ]
        );
        for una in &graficas {
            una.ficha.comprobar().unwrap();
        }
    }

    #[test]
    fn se_crea_y_se_cambia_con_varias_medidas() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let mut nueva = grafica(MedidaGrafica::Avance, Agrupacion::Mes);
        nueva.nombre = " Avance ".into();
        nueva.medidas[0].forma = Forma::Area;
        nueva.medidas[0].calculo = Calculo::Acumulado;
        nueva.medidas[0].color = Some("#aa3355".into());
        nueva.medidas.push(una_medida(MedidaGrafica::Tiempo));
        nueva.filtros.proyecto = Some(novela);
        nueva.desvinculada = true;
        nueva.alto = 3;
        let id = base.guardar_grafica(None, &nueva).unwrap();
        nueva.nombre = "Avance".into();
        assert_eq!(base.graficas().unwrap()[4].ficha, nueva);

        nueva.medidas.swap(0, 1);
        nueva.medidas[0].forma = Forma::Lineas;
        base.guardar_grafica(Some(id), &nueva).unwrap();
        assert_eq!(base.graficas().unwrap()[4].ficha, nueva);

        base.borrar_tarjeta(la_grafica(id), 0).unwrap();
        assert!(base.guardar_grafica(Some(id), &nueva).is_err());
    }

    #[test]
    fn solo_se_guardan_combinaciones_con_sentido() {
        let mut base = en_memoria();
        let mut falla = |cambiar: fn(&mut FichaGrafica)| {
            let mut ficha = grafica(MedidaGrafica::Escritas, Agrupacion::Dia);
            cambiar(&mut ficha);
            assert!(base.guardar_grafica(None, &ficha).is_err(), "{ficha:?}");
        };
        falla(|una| una.nombre = "  ".into());
        falla(|una| una.medidas[0].medida = MedidaGrafica::Campo);
        falla(|una| una.medidas[0].campo = Some(1));
        falla(|una| una.ancho = 4);
        falla(|una| una.medidas[0].color = Some("rojo".into()));
        falla(|una| {
            una.medidas[0].calculo = Calculo::Acumulado;
            una.agrupacion = Agrupacion::Proyecto;
        });
        falla(|una| {
            una.medidas[0].medida = MedidaGrafica::Ritmo;
            una.medidas[0].calculo = Calculo::Media;
        });
        falla(|una| {
            una.medidas[0].medida = MedidaGrafica::Tiempo;
            una.agrupacion = Agrupacion::Aplicacion;
        });
        falla(|una| {
            una.medidas[0].medida = MedidaGrafica::Metas;
            una.agrupacion = Agrupacion::Hora;
        });
        falla(|una| {
            una.medidas[0].forma = Forma::Lineas;
            una.agrupacion = Agrupacion::Etiqueta;
        });
        falla(|una| una.medidas.clear());
        // Dos veces lo mismo, o más de las que se distinguen.
        falla(|una| una.medidas.push(una_medida(MedidaGrafica::Escritas)));
        falla(|una| {
            use MedidaGrafica as M;
            una.medidas = [M::Escritas, M::Tiempo, M::Ritmo, M::Pausa, M::Salidas]
                .map(una_medida)
                .to_vec();
        });
        falla(|una| {
            una.tipo = TipoGrafica::Cifra;
            una.medidas.push(una_medida(MedidaGrafica::Tiempo));
        });
        falla(|una| una.tipo = TipoGrafica::Dispersion);
        falla(|una| {
            una.tipo = TipoGrafica::Dispersion;
            una.medidas.push(una_medida(MedidaGrafica::Tiempo));
            una.agrupacion = Agrupacion::Hora;
        });
        falla(|una| {
            una.tipo = TipoGrafica::Dispersion;
            una.medidas.push(una_medida(MedidaGrafica::Tiempo));
            una.medidas[1].calculo = Calculo::Acumulado;
        });
        // Una circular reparte un total: por proyecto sí, pero no por días ni por etiquetas.
        falla(|una| una.tipo = TipoGrafica::Circular);
        falla(|una| {
            una.tipo = TipoGrafica::Circular;
            una.agrupacion = Agrupacion::Etiqueta;
        });
        falla(|una| {
            una.tipo = TipoGrafica::Circular;
            una.agrupacion = Agrupacion::Proyecto;
            una.medidas[0].calculo = Calculo::Media;
        });
        falla(|una| {
            una.tipo = TipoGrafica::Circular;
            una.agrupacion = Agrupacion::Proyecto;
            una.medidas[0].medida = MedidaGrafica::Avance;
        });
        falla(|una| una.tipo = TipoGrafica::MapaCalor);
        falla(|una| {
            una.tipo = TipoGrafica::MapaCalor;
            una.agrupacion = Agrupacion::Hora;
            una.medidas.push(una_medida(MedidaGrafica::Tiempo));
        });
    }

    #[test]
    fn la_circular_y_el_mapa_de_calor_se_guardan() {
        let mut base = en_memoria();
        for (tipo, agrupacion) in [
            (TipoGrafica::Circular, Agrupacion::Proyecto),
            (TipoGrafica::MapaCalor, Agrupacion::Hora),
        ] {
            let mut ficha = grafica(MedidaGrafica::Tiempo, agrupacion);
            ficha.tipo = tipo;
            base.guardar_grafica(None, &ficha).unwrap();
            assert_eq!(base.graficas().unwrap().last().unwrap().ficha, ficha);
        }
    }

    #[test]
    fn la_de_un_campo_se_va_a_la_papelera_y_vuelve_con_el() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let paginas = FichaCampo {
            nombre: "Páginas".into(),
            etiquetas: vec![],
        };
        let campo = base.crear_campo(novela, &paginas).unwrap();
        let mut ficha = grafica(MedidaGrafica::Campo, Agrupacion::Semana);
        ficha.medidas[0].campo = Some(campo);
        base.guardar_grafica(None, &ficha).unwrap();
        // Con algo más que enseñar, la gráfica sigue sin él.
        ficha.medidas.push(una_medida(MedidaGrafica::Tiempo));
        base.guardar_grafica(None, &ficha).unwrap();
        let medidas = |base: &Base| -> Vec<usize> {
            let graficas = base.graficas().unwrap();
            graficas[4..]
                .iter()
                .map(|una| una.ficha.medidas.len())
                .collect()
        };
        assert_eq!(medidas(&base), [1, 2]);
        base.borrar(Tipo::Campo, campo, 0).unwrap();
        assert_eq!(medidas(&base), [1]);
        base.recuperar(Tipo::Campo, campo).unwrap();
        assert_eq!(medidas(&base), [1, 2]);
        // Al eliminarlo para siempre, la que se queda sin nada se va con él.
        base.borrar(Tipo::Campo, campo, 0).unwrap();
        base.eliminar(Tipo::Campo, campo).unwrap();
        let quedan = "SELECT count(*) FROM grafica";
        let cuantas: i64 = base
            .conexion
            .query_row(quedan, [], |fila| fila.get(0))
            .unwrap();
        assert_eq!(cuantas, 5);
    }

    #[test]
    fn las_fechas_se_recuerdan_y_dicen_que_dias_son() {
        let mut base = en_memoria();
        let ahora = momento(&base, "2026-12-20 20:00:00");
        let puestas = base.fechas_del_panel().unwrap();
        assert_eq!(puestas.periodo, Periodo::Ultimos30);
        let tramo = |base: &Base, periodo| {
            let fechas = Fechas {
                periodo,
                desde: None,
                hasta: None,
            };
            base.tramo_de_fechas(&fechas, ahora).unwrap()
        };
        let hoy = dia("2026-12-20");
        assert_eq!(tramo(&base, Periodo::Ultimos7), (dia("2026-12-14"), hoy));
        assert_eq!(tramo(&base, Periodo::Ultimos30), (dia("2026-11-21"), hoy));
        assert_eq!(tramo(&base, Periodo::EsteAnio), (dia("2026-01-01"), hoy));
        // Sin nada escrito, «todo» es hoy.
        assert_eq!(tramo(&base, Periodo::Todo), (hoy, hoy));
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        manana(&mut base, novela, "2025-03-04", 10);
        assert_eq!(tramo(&base, Periodo::Todo), (dia("2025-03-04"), hoy));

        let mut entre = Fechas {
            periodo: Periodo::Entre,
            desde: Some(dia("2026-12-10")),
            hasta: None,
        };
        assert!(base.guardar_fechas_del_panel(&entre, ahora).is_err());
        entre.hasta = Some(dia("2026-12-01"));
        assert!(base.guardar_fechas_del_panel(&entre, ahora).is_err());
        entre.hasta = Some(dia("2026-12-12"));
        base.guardar_fechas_del_panel(&entre, ahora).unwrap();
        assert_eq!(base.fechas_del_panel().unwrap(), entre);
    }
}
