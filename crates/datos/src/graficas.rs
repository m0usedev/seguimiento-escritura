//! Las gráficas del panel: qué enseña cada una, cómo se agrupa y sus filtros.
//!
//! Aquí se guardan. Las cifras que pintan se calculan en `series_de_grafica.rs`.

use nucleo::Dia;
use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::calendarios::{comprobar_color, comprobar_tamano};
use crate::etiquetas::ETIQUETAS_DE_GRAFICA;
use crate::objetivos::leer_dia;
use crate::panel::{comprobar_tramo, Filtros};
use crate::{Base, ErrorDatos, Resultado};

/// Declara una lista de opciones con el texto con el que se guarda cada una.
///
/// Es una macro: escribe por nosotros el `enum` y las funciones `texto` y `leer`. Sin ella habría
/// que repetir lo mismo en los cinco de abajo. Un texto que no se conoce se lee como la primera.
macro_rules! opciones {
    ($(#[$nota:meta])* $nombre:ident { $primera:ident = $texto:literal,
        $($otra:ident = $otro_texto:literal),+ $(,)? }) => {
        $(#[$nota])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(rename_all = "snake_case")]
        pub enum $nombre { $primera, $($otra),+ }

        impl $nombre {
            /// Cómo se guarda.
            fn texto(self) -> &'static str {
                match self { Self::$primera => $texto, $(Self::$otra => $otro_texto),+ }
            }

            fn leer(texto: &str) -> Self {
                match texto { $($otro_texto => Self::$otra,)+ _ => Self::$primera }
            }
        }
    };
}

opciones! {
    /// Cómo se dibuja.
    TipoGrafica {
        Barras = "barras", Lineas = "lineas", Area = "area", Cifra = "cifra", Tabla = "tabla",
    }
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

/// Lo que se rellena al crear o cambiar una gráfica.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FichaGrafica {
    pub nombre: String,
    /// Vacío: el de la aplicación.
    pub color: Option<String>,
    pub tipo: TipoGrafica,
    pub medida: MedidaGrafica,
    /// Cuál, si mide un campo propio.
    pub campo: Option<i64>,
    pub agrupacion: Agrupacion,
    pub calculo: Calculo,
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

impl FichaGrafica {
    /// Falla si lo elegido no se puede pintar. El nombre se mira al guardar.
    pub(crate) fn comprobar(&self) -> Resultado<()> {
        let medida = self.medida;
        if (medida == MedidaGrafica::Campo) != self.campo.is_some() {
            return Err(ErrorDatos::NoValido("Elige el campo que se mide."));
        }
        if medida.es_proporcion() && self.calculo != Calculo::Suma {
            return Err(ErrorDatos::NoValido("Esa medida no lleva cálculo."));
        }
        // Una cifra no tiene grupos: lo demás no le afecta.
        if self.tipo == TipoGrafica::Cifra {
            if self.calculo == Calculo::Acumulado {
                return Err(ErrorDatos::NoValido("Una cifra no se puede acumular."));
            }
        } else {
            if self.calculo == Calculo::Acumulado && !self.agrupacion.es_de_fechas() {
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
            let en_linea = matches!(self.tipo, TipoGrafica::Lineas | TipoGrafica::Area);
            let con_orden = self.agrupacion.es_de_fechas()
                || matches!(self.agrupacion, Agrupacion::Hora | Agrupacion::DiaSemana);
            if en_linea && !con_orden {
                return Err(ErrorDatos::NoValido("Una línea necesita días u horas."));
            }
        }
        comprobar_tamano(self.ancho, self.alto)?;
        comprobar_color(self.color.as_deref())
    }
}

const PERIODO: &str = "panel_periodo";
const DESDE: &str = "panel_desde";
const HASTA: &str = "panel_hasta";

/// Falla si una orden no ha cambiado ninguna gráfica.
fn exigir_una(cambiadas: usize) -> Resultado<()> {
    if cambiadas == 0 {
        return Err(ErrorDatos::NoValido("Esa gráfica ya no existe."));
    }
    Ok(())
}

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
        // La de un campo que está en la papelera vuelve con él.
        let mut consulta = self.conexion.prepare(
            "SELECT g.id, g.nombre, g.color, g.tipo, g.medida, g.campo_id, g.agrupacion, g.calculo,
               g.proyecto_id, g.plantilla_id, g.desvinculada, g.ancho, g.alto
             FROM grafica g LEFT JOIN campo c ON c.id = g.campo_id
             LEFT JOIN proyecto p ON p.id = c.proyecto_id
             WHERE g.borrado_en IS NULL AND c.borrado_en IS NULL AND p.borrado_en IS NULL
             ORDER BY g.orden, g.id",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Grafica {
                id: fila.get(0)?,
                ficha: FichaGrafica {
                    nombre: fila.get(1)?,
                    color: fila.get(2)?,
                    tipo: TipoGrafica::leer(&fila.get::<_, String>(3)?),
                    medida: MedidaGrafica::leer(&fila.get::<_, String>(4)?),
                    campo: fila.get(5)?,
                    agrupacion: Agrupacion::leer(&fila.get::<_, String>(6)?),
                    calculo: Calculo::leer(&fila.get::<_, String>(7)?),
                    filtros: Filtros {
                        proyecto: fila.get(8)?,
                        plantilla: fila.get(9)?,
                        etiquetas: Vec::new(),
                    },
                    desvinculada: fila.get(10)?,
                    ancho: fila.get(11)?,
                    alto: fila.get(12)?,
                },
            })
        })?;
        let mut graficas: Vec<Grafica> = filas.collect::<Result<_, _>>()?;
        for Grafica { id, ficha } in &mut graficas {
            ficha.filtros.etiquetas = ETIQUETAS_DE_GRAFICA.leer(&self.conexion, *id)?;
        }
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
                    "INSERT INTO grafica (nombre, orden)
                     SELECT '', coalesce(max(orden), 0) + 1 FROM grafica",
                    [],
                )?;
                transaccion.last_insert_rowid()
            }
        };
        exigir_una(transaccion.execute(
            "UPDATE grafica SET nombre = ?2, color = ?3, tipo = ?4, medida = ?5, campo_id = ?6,
               agrupacion = ?7, calculo = ?8, proyecto_id = ?9, plantilla_id = ?10,
               desvinculada = ?11, ancho = ?12, alto = ?13
             WHERE id = ?1 AND borrado_en IS NULL",
            params![
                id,
                nombre,
                ficha.color,
                ficha.tipo.texto(),
                ficha.medida.texto(),
                ficha.campo,
                ficha.agrupacion.texto(),
                ficha.calculo.texto(),
                ficha.filtros.proyecto,
                ficha.filtros.plantilla,
                ficha.desvinculada,
                ficha.ancho,
                ficha.alto
            ],
        )?)?;
        ETIQUETAS_DE_GRAFICA.cambiar(&transaccion, id, &ficha.filtros.etiquetas)?;
        transaccion.commit()?;
        Ok(id)
    }

    /// Cambia solo el tamaño, al estirar la tarjeta.
    pub fn cambiar_tamano_de_grafica(&self, id: i64, ancho: i64, alto: i64) -> Resultado<()> {
        comprobar_tamano(ancho, alto)?;
        exigir_una(self.conexion.execute(
            "UPDATE grafica SET ancho = ?2, alto = ?3 WHERE id = ?1",
            params![id, ancho, alto],
        )?)
    }

    /// Pone las gráficas en ese orden. Las que no estén en la lista van detrás.
    pub fn ordenar_graficas(&mut self, ids: &[i64]) -> Resultado<()> {
        let transaccion = self.conexion.transaction()?;
        transaccion.execute("UPDATE grafica SET orden = orden + ?1", [ids.len() as i64])?;
        for (orden, id) in ids.iter().enumerate() {
            transaccion.execute(
                "UPDATE grafica SET orden = ?2 WHERE id = ?1",
                params![id, orden as i64 + 1],
            )?;
        }
        transaccion.commit()?;
        Ok(())
    }

    /// Quita una gráfica del panel. Como un calendario, no sale en la papelera: se recupera con
    /// «Deshacer».
    pub fn borrar_grafica(&self, id: i64, ahora: i64) -> Resultado<()> {
        exigir_una(self.conexion.execute(
            "UPDATE grafica SET borrado_en = strftime('%Y-%m-%dT%H:%M:%SZ', ?2, 'unixepoch')
             WHERE id = ?1 AND borrado_en IS NULL",
            params![id, ahora],
        )?)
    }

    /// Devuelve al panel una gráfica borrada, en el sitio en el que estaba.
    pub fn recuperar_grafica(&self, id: i64) -> Resultado<()> {
        exigir_una(
            self.conexion
                .execute("UPDATE grafica SET borrado_en = NULL WHERE id = ?1", [id])?,
        )
    }
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::base::pruebas::en_memoria;
    use crate::campos::FichaCampo;
    use crate::objetivos::pruebas::{dia, manana, momento};
    use crate::papelera::Tipo;
    use crate::proyectos::pruebas::ficha as proyecto;

    /// Una de barras que suma.
    pub fn grafica(medida: MedidaGrafica, agrupacion: Agrupacion) -> FichaGrafica {
        FichaGrafica {
            nombre: "Prueba".into(),
            color: None,
            tipo: TipoGrafica::Barras,
            medida,
            campo: None,
            agrupacion,
            calculo: Calculo::Suma,
            filtros: Filtros::default(),
            desvinculada: false,
            ancho: 2,
            alto: 1,
        }
    }

    fn nombres(base: &Base) -> Vec<String> {
        let graficas = base.graficas().unwrap();
        graficas.into_iter().map(|una| una.ficha.nombre).collect()
    }

    #[test]
    fn de_partida_hay_cuatro_y_son_validas() {
        let base = en_memoria();
        let graficas = base.graficas().unwrap();
        let elegido: Vec<_> = graficas
            .iter()
            .map(|una| (una.ficha.medida, una.ficha.agrupacion, una.ficha.tipo))
            .collect();
        assert_eq!(
            elegido,
            [
                (
                    MedidaGrafica::Escritas,
                    Agrupacion::Dia,
                    TipoGrafica::Barras
                ),
                (
                    MedidaGrafica::Tiempo,
                    Agrupacion::Semana,
                    TipoGrafica::Barras
                ),
                (MedidaGrafica::Ritmo, Agrupacion::Hora, TipoGrafica::Barras),
                (MedidaGrafica::Metas, Agrupacion::Dia, TipoGrafica::Cifra),
            ]
        );
        for una in &graficas {
            una.ficha.comprobar().unwrap();
        }
    }

    #[test]
    fn se_crea_se_cambia_se_ordena_y_se_deshace_el_borrado() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let mut nueva = grafica(MedidaGrafica::Avance, Agrupacion::Mes);
        nueva.nombre = " Avance ".into();
        nueva.tipo = TipoGrafica::Area;
        nueva.calculo = Calculo::Acumulado;
        nueva.color = Some("#aa3355".into());
        nueva.filtros.proyecto = Some(novela);
        nueva.desvinculada = true;
        nueva.alto = 3;
        let id = base.guardar_grafica(None, &nueva).unwrap();

        nueva.nombre = "Avance".into();
        assert_eq!(base.graficas().unwrap()[4].ficha, nueva);

        base.ordenar_graficas(&[id, 2]).unwrap();
        assert_eq!(
            nombres(&base)[..3],
            ["Avance", "Tiempo por semana", "Palabras por día"]
        );

        base.cambiar_tamano_de_grafica(id, 1, 2).unwrap();
        let puesta = &base.graficas().unwrap()[0].ficha;
        assert_eq!((puesta.ancho, puesta.alto), (1, 2));

        base.borrar_grafica(id, 0).unwrap();
        assert!(!nombres(&base).contains(&"Avance".into()));
        assert!(base.guardar_grafica(Some(id), &nueva).is_err());
        base.recuperar_grafica(id).unwrap();
        assert_eq!(nombres(&base)[0], "Avance");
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
        falla(|una| una.medida = MedidaGrafica::Campo);
        falla(|una| una.campo = Some(1));
        falla(|una| una.ancho = 4);
        falla(|una| una.color = Some("rojo".into()));
        falla(|una| {
            una.calculo = Calculo::Acumulado;
            una.agrupacion = Agrupacion::Proyecto;
        });
        falla(|una| {
            una.medida = MedidaGrafica::Ritmo;
            una.calculo = Calculo::Media;
        });
        falla(|una| {
            una.medida = MedidaGrafica::Tiempo;
            una.agrupacion = Agrupacion::Aplicacion;
        });
        falla(|una| {
            una.medida = MedidaGrafica::Metas;
            una.agrupacion = Agrupacion::Hora;
        });
        falla(|una| {
            una.tipo = TipoGrafica::Lineas;
            una.agrupacion = Agrupacion::Etiqueta;
        });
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
        ficha.campo = Some(campo);
        base.guardar_grafica(None, &ficha).unwrap();
        base.borrar(Tipo::Campo, campo, 0).unwrap();
        assert_eq!(base.graficas().unwrap().len(), 4);
        base.recuperar(Tipo::Campo, campo).unwrap();
        assert_eq!(base.graficas().unwrap().len(), 5);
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
