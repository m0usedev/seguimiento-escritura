//! Los objetivos: lo que se elige, lo que cuenta en cada uno y sus días libres.
//!
//! Aquí solo se lee y se guarda. Las cuentas (el plan, el estado, la previsión) las hace
//! `nucleo` con lo que sale de `leer_historia`.

use std::collections::{BTreeMap, BTreeSet};

use nucleo::{Aporte, Dia, Historia, Medida, Objetivo, Pasado, Periodo, Plazo, Situacion};
use rusqlite::{named_params, params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

use crate::calendarios::objetivo_a_la_vista;
use crate::datos_widget::{leer_datos, poner_los_de_fabrica, DatoElegido};
use crate::etiquetas::ETIQUETAS_DE_OBJETIVO;
use crate::plantillas::{MetaPrincipal, Opciones};
use crate::traslados::{devolver_al_dia, leer_sitios, recolocar};
use crate::widgets::{elementos_elegidos, Elemento};
use crate::{Base, ErrorDatos, Resultado};

/// Cómo se enseña lo que se lleva.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Formato {
    Porcentaje,
    Cantidad,
    Ambos,
}

/// Lo que se rellena al crear o editar un objetivo.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FichaObjetivo {
    pub nombre: String,
    /// Vacío: el de su proyecto.
    pub color: Option<String>,
    pub medida: Medida,
    /// El campo propio que se mide, si es eso.
    pub campo: Option<i64>,
    // Lo que cuenta. Vacío: cualquiera.
    pub proyecto: Option<i64>,
    pub plantilla: Option<i64>,
    pub aplicacion: Option<i64>,
    /// Basta con que la sesión tenga una.
    pub etiquetas: Vec<i64>,
    /// En la unidad de la medida; el tiempo, en minutos.
    pub meta: f64,
    pub periodo: Periodo,
    pub desde: Dia,
    pub plazos: Vec<Plazo>,
    /// Si se escribe cada día de la semana, desde el lunes.
    pub semana: [bool; 7],
    pub minutos_sesion: i64,
    pub ritmo_a_mano: Option<f64>,
    pub formato: Formato,
}

/// Un objetivo con todo lo que se enseña de él.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct VistaObjetivo {
    pub id: i64,
    pub archivado: bool,
    #[serde(flatten)]
    pub ficha: FichaObjetivo,
    pub situacion: Situacion,
    /// Los periodos anteriores, del último al primero.
    pub anteriores: Vec<Pasado>,
    /// Si la sesión que hay abierta cuenta en él.
    pub en_la_sesion: bool,
    /// Lo que hace falta para enseñarlo sin leer nada más.
    pub color_proyecto: Option<String>,
    pub nombre_campo: Option<String>,
    /// Los datos que enseña el widget debajo de su barra, en su orden.
    pub datos_widget: Vec<DatoElegido>,
}

/// Las reglas de un objetivo y todo lo que ha pasado en él, para hacer cuentas.
pub(crate) struct ConHistoria {
    pub id: i64,
    pub objetivo: Objetivo,
    pub historia: Historia,
}

/// Con qué empieza una sesión para un objetivo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Inicio {
    pub proyecto: i64,
    pub plantilla: Option<i64>,
    pub opciones: Opciones,
}

/// Para quién es libre un día.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Libre {
    Este,
    Todos,
}

/// Un día en el calendario de un objetivo.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DiaDeObjetivo {
    pub dia: Dia,
    /// Si se escribe, por su día de la semana o porque se ha puesto a mano.
    pub de_escritura: bool,
    /// Si se ha puesto a mano: por la semana no tocaría.
    pub extra: bool,
    /// El trabajo de cuántos días se hace en este. Ninguno, si es libre o no toca.
    pub jornadas: i64,
    pub libre: Option<Libre>,
    pub hecho: f64,
    /// Lo que toca hacer, de hoy en adelante. Vacío si no hay nada asignado.
    pub previsto: Option<f64>,
    /// Lo que tocaba hacer, en los días que ya han pasado.
    pub tocaba: Option<f64>,
    /// Si se llegó a la meta. Solo en los diarios.
    pub cumplido: Option<bool>,
}

/// Un mes de un objetivo, para verlos todos juntos.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MesDeObjetivo {
    pub objetivo: i64,
    pub dias: Vec<DiaDeObjetivo>,
}

/// Una sesión que empezó en un periodo de un objetivo y acabó en el siguiente.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Compartida {
    pub objetivo: i64,
    pub nombre: String,
    pub medida: Medida,
    pub campo: Option<i64>,
    pub periodo: Periodo,
    pub sesion: i64,
    pub empezo: Dia,
    /// El primer día de su segunda parte, que es con el que se marca.
    pub dia: Dia,
    /// Lo que mide su segunda parte.
    pub cantidad: f64,
    pub marcada: bool,
}

/// La fecha con la que se guarda la primera meta, que vale también para lo anterior.
const DESDE_SIEMPRE: &str = "0001-01-01";

/// Cuántos periodos anteriores se enseñan.
const ANTERIORES: usize = 14;

/// Los años que puede durar un plazo como mucho.
const DIAS_DE_PLAZO: i64 = 36_525;

/// Lo que tiene que cumplir una sesión `s`, de un proyecto `p`, para contar en un objetivo.
pub(crate) const CUENTA: &str = "s.borrado_en IS NULL AND p.borrado_en IS NULL
    AND (:proyecto IS NULL OR s.proyecto_id = :proyecto)
    AND (:plantilla IS NULL OR s.plantilla_id IN
      -- Al elegir una general cuentan también las copias de los proyectos
      (SELECT id FROM plantilla WHERE id = :plantilla OR origen_id = :plantilla))
    AND (json_array_length(:etiquetas) = 0 OR EXISTS (SELECT 1 FROM sesion_etiqueta se
      WHERE se.sesion_id = s.id AND se.etiqueta_id IN (SELECT value FROM json_each(:etiquetas))))
    AND (:aplicacion IS NULL OR EXISTS (SELECT 1 FROM registro_palabras ra
      WHERE ra.sesion_id = s.id AND ra.aplicacion_id = :aplicacion))";

/// Lo que enseña la vista de los objetivos del widget.
#[derive(Debug, Clone, Serialize)]
pub struct VistaDelWidget {
    /// Sus barras, en su orden y con cómo van hoy.
    pub objetivos: Vec<VistaObjetivo>,
    /// Cuántas barras van delante del calendario. Vacío si no se enseña.
    pub calendario: Option<usize>,
}

impl Base {
    /// Los objetivos, con los archivados al final. No salen los de un proyecto borrado.
    pub fn objetivos(&self, ahora: i64) -> Resultado<Vec<VistaObjetivo>> {
        let hoy = self.hoy(ahora)?;
        let abierta = self.sesion_sin_finalizar()?;
        let guardados = leer_todos(&self.conexion)?;
        guardados
            .into_iter()
            .map(|guardado| ver(&self.conexion, guardado, abierta, hoy))
            .collect()
    }

    /// Lo que enseña la vista de los objetivos del widget. Los archivados no salen.
    pub fn vista_del_widget(&self, ahora: i64) -> Resultado<VistaDelWidget> {
        let hoy = self.hoy(ahora)?;
        let abierta = self.sesion_sin_finalizar()?;
        let mut guardados = leer_todos(&self.conexion)?;
        let mut vista = VistaDelWidget {
            objetivos: Vec::new(),
            calendario: None,
        };
        for elemento in elementos_elegidos(&self.conexion)? {
            let Elemento::Objetivo(id) = elemento else {
                // Va detrás de las barras que ya se han puesto.
                vista.calendario = Some(vista.objetivos.len());
                continue;
            };
            // Los que están en la papelera no se han leído.
            let sitio = guardados
                .iter()
                .position(|uno| uno.id == id && !uno.archivado);
            if let Some(sitio) = sitio {
                let guardado = guardados.swap_remove(sitio);
                let suya = ver(&self.conexion, guardado, abierta, hoy)?;
                vista.objetivos.push(suya);
            }
        }
        Ok(vista)
    }

    /// Los objetivos en marcha en los que cuenta una sesión.
    pub fn objetivos_de_sesion(&self, sesion: i64, ahora: i64) -> Resultado<Vec<VistaObjetivo>> {
        let hoy = self.hoy(ahora)?;
        let mut suyos = Vec::new();
        for guardado in leer_todos(&self.conexion)? {
            if guardado.archivado {
                continue;
            }
            let vista = ver(&self.conexion, guardado, Some(sesion), hoy)?;
            if vista.en_la_sesion {
                suyos.push(vista);
            }
        }
        Ok(suyos)
    }

    /// Cómo van ese día los objetivos en marcha, sin nada más: su número, cada cuánto se
    /// repiten y su situación.
    pub(crate) fn situaciones(&self, dia: Dia) -> Resultado<Vec<(i64, Periodo, Situacion)>> {
        let todas = self.con_historia()?.into_iter().map(|uno| {
            let situacion = nucleo::situacion(&uno.objetivo, &uno.historia, dia);
            (uno.id, uno.objetivo.periodo, situacion)
        });
        Ok(todas.collect())
    }

    /// Los objetivos sin archivar, con todo lo que ha pasado en cada uno.
    pub(crate) fn con_historia(&self) -> Resultado<Vec<ConHistoria>> {
        leer_todos(&self.conexion)?
            .into_iter()
            .filter(|guardado| !guardado.archivado)
            .map(|guardado| {
                let historia = leer_historia(&self.conexion, &guardado.ficha, Some(guardado.id))?;
                Ok(ConHistoria {
                    id: guardado.id,
                    objetivo: objetivo_de(&guardado.ficha),
                    historia,
                })
            })
            .collect()
    }

    /// Con qué empezar una sesión para un objetivo: su proyecto y su plantilla, lo que falta
    /// para que cuente en él y, de meta, lo que queda hoy. Vacío si no se sabe con qué
    /// proyecto.
    pub fn inicio_de_objetivo(&self, id: i64, ahora: i64) -> Resultado<Option<Inicio>> {
        let ficha = leer_uno(&self.conexion, id)?;
        let suya = match ficha.plantilla {
            Some(plantilla) => Some(
                self.plantillas()?
                    .into_iter()
                    .find(|una| una.id == plantilla)
                    .ok_or(ErrorDatos::NoValido(
                        "La plantilla de este objetivo ya no existe.",
                    ))?,
            ),
            None => None,
        };
        let de_la_plantilla = suya.as_ref().and_then(|una| una.ficha.proyecto_id);
        let elegido = ficha.proyecto.or(de_la_plantilla);
        let Some(proyecto) = elegido.map_or_else(|| self.proyecto_actual(), |id| Ok(Some(id)))?
        else {
            return Ok(None);
        };
        // De una general se usa la copia del proyecto, que puede tener algo cambiado.
        let suya = match suya {
            Some(general) if general.ficha.proyecto_id.is_none() => {
                let copia = self.plantillas()?.into_iter().find(|una| {
                    una.origen_id == Some(general.id) && una.ficha.proyecto_id == Some(proyecto)
                });
                Some(copia.unwrap_or(general))
            }
            otra => otra,
        };
        let plantilla = suya.as_ref().map(|una| una.id);
        let mut opciones = match suya {
            Some(suya) => suya.ficha.opciones,
            None => {
                let todas = self.aplicaciones()?;
                Opciones::por_defecto(todas.iter().map(|aplicacion| aplicacion.id).collect())
            }
        };
        hacer_que_cuente(&mut opciones, &ficha);

        let historia = leer_historia(&self.conexion, &ficha, Some(id))?;
        let situacion = nucleo::situacion(&objetivo_de(&ficha), &historia, self.hoy(ahora)?);
        poner_meta(&mut opciones, ficha.medida, situacion.para_una_sesion());
        Ok(Some(Inicio {
            proyecto,
            plantilla,
            opciones,
        }))
    }

    /// Cómo quedaría un objetivo sin guardarlo. `id` es el que se está editando, si lo hay,
    /// para tener en cuenta sus días libres.
    pub fn probar_objetivo(
        &self,
        id: Option<i64>,
        ficha: &FichaObjetivo,
        ahora: i64,
    ) -> Resultado<Situacion> {
        let ficha = ficha.clone().sin_sobrantes();
        ficha.comprobar()?;
        let mut historia = leer_historia(&self.conexion, &ficha, id)?;
        historia.metas = vec![(Dia::leer(DESDE_SIEMPRE).unwrap_or(ficha.desde), ficha.meta)];
        Ok(nucleo::situacion(
            &objetivo_de(&ficha),
            &historia,
            self.hoy(ahora)?,
        ))
    }

    /// Crea un objetivo o, si se indica cuál, guarda sus cambios. Devuelve su número.
    pub fn guardar_objetivo(
        &mut self,
        id: Option<i64>,
        ficha: &FichaObjetivo,
        ahora: i64,
    ) -> Resultado<i64> {
        let ficha = ficha.clone().sin_sobrantes();
        if ficha.nombre.trim().is_empty() {
            return Err(ErrorDatos::NoValido("El objetivo necesita un nombre."));
        }
        ficha.comprobar()?;
        let hoy = self.hoy(ahora)?;
        let transaccion = self.conexion.transaction()?;
        let id = match id {
            Some(id) => {
                let antes = leer_uno(&transaccion, id)?;
                escribir(&transaccion, Some(id), &ficha)?;
                cambiar_meta(&transaccion, id, &antes, &ficha, hoy)?;
                id
            }
            None => {
                let id = escribir(&transaccion, None, &ficha)?;
                poner_unica_meta(&transaccion, id, ficha.meta)?;
                poner_los_de_fabrica(&transaccion, id)?;
                id
            }
        };
        ETIQUETAS_DE_OBJETIVO.cambiar(&transaccion, id, &ficha.etiquetas)?;
        ETIQUETAS_DE_OBJETIVO.quitar_ajenas(&transaccion, id, ficha.proyecto)?;
        cambiar_plazos(&transaccion, id, &ficha.plazos)?;
        transaccion.commit()?;
        Ok(id)
    }

    /// Archiva un objetivo o lo saca del archivo. No pierde nada.
    pub fn archivar_objetivo(&self, id: i64, archivado: bool) -> Resultado<()> {
        self.conexion.execute(
            "UPDATE objetivo SET archivado = ?2 WHERE id = ?1",
            params![id, archivado],
        )?;
        Ok(())
    }

    /// Le quita los plazos, para seguir sin límite después de agotarse.
    pub fn quitar_plazos(&self, id: i64) -> Resultado<()> {
        self.conexion
            .execute("DELETE FROM objetivo_plazo WHERE objetivo_id = ?1", [id])?;
        Ok(())
    }

    /// Los días del mes de una fecha, con lo hecho en cada uno.
    pub fn calendario_de_objetivo(
        &self,
        id: i64,
        mes: Dia,
        ahora: i64,
    ) -> Resultado<Vec<DiaDeObjetivo>> {
        let ficha = leer_uno(&self.conexion, id)?;
        self.mes_de_objetivo(id, &ficha, mes, self.hoy(ahora)?)
    }

    /// El mismo mes en todos los objetivos en marcha.
    pub fn calendario_de_todos(&self, mes: Dia, ahora: i64) -> Resultado<Vec<MesDeObjetivo>> {
        let hoy = self.hoy(ahora)?;
        self.en_marcha()?
            .into_iter()
            .map(|(objetivo, ficha)| {
                let dias = self.mes_de_objetivo(objetivo, &ficha, mes, hoy)?;
                Ok(MesDeObjetivo { objetivo, dias })
            })
            .collect()
    }

    fn mes_de_objetivo(
        &self,
        id: i64,
        ficha: &FichaObjetivo,
        mes: Dia,
        hoy: Dia,
    ) -> Resultado<Vec<DiaDeObjetivo>> {
        let historia = leer_historia(&self.conexion, ficha, Some(id))?;
        let objetivo = objetivo_de(ficha);
        let de_todos = leer_libres(&self.conexion, None)?;
        let (primero, ultimo) = (mes.primero_de_mes(), mes.ultimo_de_mes());
        let agenda = nucleo::agenda(&objetivo, &historia, hoy, (primero, ultimo));
        let tocaba = nucleo::lo_que_tocaba(&objetivo, &historia, hoy, (primero, ultimo));
        Ok(primero
            .hasta(ultimo)
            .map(|dia| {
                let diario = ficha.periodo == Periodo::Diario && dia >= ficha.desde;
                let pasado = diario.then(|| objetivo.pasado(dia, &historia));
                let de_ese_dia = historia
                    .aportes
                    .iter()
                    .filter(|aporte| aporte.dia == dia && dia >= ficha.desde);
                let de_la_semana = objetivo.semana[dia.de_la_semana()];
                let extra = !de_la_semana && historia.extra.contains_key(&dia);
                DiaDeObjetivo {
                    dia,
                    de_escritura: de_la_semana || extra,
                    extra,
                    jornadas: objetivo.jornadas(dia, &historia),
                    libre: if de_todos.contains(&dia) {
                        Some(Libre::Todos)
                    } else {
                        historia.libres.contains(&dia).then_some(Libre::Este)
                    },
                    hecho: match &pasado {
                        Some(pasado) => pasado.hecho,
                        None => objetivo.sumar(de_ese_dia.map(|aporte| (dia, aporte))),
                    },
                    previsto: agenda.get(&dia).copied(),
                    tocaba: tocaba.get(&dia).copied(),
                    cumplido: pasado.map(|pasado| pasado.cumplido),
                }
            })
            .collect())
    }

    /// Cuánto se llevaba de la meta cada día, en tanto por ciento.
    ///
    /// En un objetivo diario es lo de ese día. En los demás, lo que se llevaba del periodo al
    /// acabarlo. Los días de antes de empezar y los que no han llegado no salen.
    pub(crate) fn porcentajes_de_objetivo(
        &self,
        id: i64,
        desde: Dia,
        hasta: Dia,
        ahora: i64,
    ) -> Resultado<BTreeMap<Dia, f64>> {
        if !objetivo_a_la_vista(&self.conexion, id)? {
            return Ok(BTreeMap::new());
        }
        let ficha = leer_uno(&self.conexion, id)?;
        let historia = leer_historia(&self.conexion, &ficha, Some(id))?;
        let objetivo = objetivo_de(&ficha);
        let (primero, ultimo) = (desde.max(ficha.desde), hasta.min(self.hoy(ahora)?));
        Ok(primero
            .hasta(ultimo)
            .filter_map(|dia| {
                let cuenta = objetivo.lo_que_cuenta(dia, &historia).into_iter();
                let hecho = historia.inicial
                    + objetivo.sumar(cuenta.filter(|(apuntado, _)| *apuntado <= dia));
                let meta = objetivo.meta_de(dia, &historia);
                (meta > 0.0).then_some((dia, hecho / meta * 100.0))
            })
            .collect())
    }

    /// Marca como libres, o deja de marcar, todos los días entre dos.
    ///
    /// `objetivo` es para cuál; vacío, para todos. Al quitarlos de uno se quitan solo los
    /// suyos: los que son de todos siguen siéndolo. Lo que se hubiera quitado de esos días, o
    /// llevado a otros, vuelve.
    pub fn marcar_libres(
        &mut self,
        objetivo: Option<i64>,
        desde: Dia,
        hasta: Dia,
        libre: bool,
    ) -> Resultado<()> {
        if !(0..=DIAS_DE_PLAZO).contains(&hasta.desde(desde)) {
            return Err(ErrorDatos::NoValido("Esos días no son válidos."));
        }
        let transaccion = self.conexion.transaction()?;
        for dia in desde.hasta(hasta) {
            if let (Some(objetivo), false) = (objetivo, libre) {
                devolver_al_dia(&transaccion, objetivo, dia)?;
                continue;
            }
            let dia = dia.to_string();
            let orden = if libre {
                "INSERT OR IGNORE INTO dia_libre (objetivo_id, dia) VALUES (?1, ?2)"
            } else {
                "DELETE FROM dia_libre WHERE objetivo_id IS ?1 AND dia = ?2"
            };
            transaccion.execute(orden, params![objetivo, dia])?;
        }
        transaccion.commit()?;
        Ok(())
    }

    /// Los objetivos que no están archivados.
    pub(crate) fn en_marcha(&self) -> Resultado<Vec<(i64, FichaObjetivo)>> {
        let todos = leer_todos(&self.conexion)?.into_iter();
        Ok(todos
            .filter(|guardado| !guardado.archivado)
            .map(|guardado| (guardado.id, guardado.ficha))
            .collect())
    }

    /// Las sesiones que pasan de un periodo a otro, las últimas primero.
    ///
    /// De un objetivo, o de todos los que están en marcha si no se indica. Y de una sesión, o
    /// de cualquiera.
    pub fn compartidas(
        &self,
        objetivo: Option<i64>,
        sesion: Option<i64>,
    ) -> Resultado<Vec<Compartida>> {
        let mut todas = Vec::new();
        for guardado in leer_todos(&self.conexion)? {
            let elegido = objetivo.map_or(!guardado.archivado, |id| id == guardado.id);
            if !elegido || guardado.ficha.periodo == Periodo::Unico {
                continue;
            }
            let historia = leer_historia(&self.conexion, &guardado.ficha, Some(guardado.id))?;
            let objetivo = objetivo_de(&guardado.ficha);
            let segundas = objetivo.segundas_partes(&historia);
            todas.extend(
                segundas
                    .into_iter()
                    .filter(|parte| sesion.is_none_or(|sesion| sesion == parte.sesion))
                    .map(|parte| Compartida {
                        objetivo: guardado.id,
                        nombre: guardado.ficha.nombre.clone(),
                        medida: guardado.ficha.medida,
                        campo: guardado.ficha.campo,
                        periodo: guardado.ficha.periodo,
                        sesion: parte.sesion,
                        empezo: parte.empezo,
                        dia: parte.dia,
                        cantidad: parte.cantidad,
                        marcada: parte.marcada,
                    }),
            );
        }
        todas.sort_by_key(|una| std::cmp::Reverse((una.dia, una.sesion)));
        Ok(todas)
    }

    /// Hace que una sesión de dos días cuente también en el segundo, o que deje de contar.
    pub fn marcar_compartida(
        &self,
        objetivo: i64,
        sesion: i64,
        dia: Dia,
        cuenta: bool,
    ) -> Resultado<()> {
        let orden = if cuenta {
            "INSERT OR IGNORE INTO objetivo_sesion (objetivo_id, sesion_id, dia)
             VALUES (?1, ?2, ?3)"
        } else {
            "DELETE FROM objetivo_sesion WHERE objetivo_id = ?1 AND sesion_id = ?2 AND dia = ?3"
        };
        self.conexion
            .execute(orden, params![objetivo, sesion, dia.to_string()])?;
        Ok(())
    }

    /// Qué día es en este ordenador.
    pub(crate) fn hoy(&self, ahora: i64) -> Resultado<Dia> {
        self.conexion
            .query_row(
                "SELECT date(?1, 'unixepoch', 'localtime')",
                [ahora],
                |fila| fila.get::<_, String>(0),
            )
            .map_err(ErrorDatos::from)
            .and_then(|dia| leer_dia(&dia))
    }

    fn sesion_sin_finalizar(&self) -> Resultado<Option<i64>> {
        Ok(self
            .conexion
            .query_row(
                "SELECT id FROM sesion WHERE estado <> 'finalizada'",
                [],
                |fila| fila.get(0),
            )
            .optional()?)
    }
}

impl FichaObjetivo {
    /// Quita lo que no tiene sentido con lo elegido, que puede venir de antes de cambiarlo.
    fn sin_sobrantes(mut self) -> Self {
        if self.medida != Medida::Campo {
            self.campo = None;
        }
        if self.medida == Medida::Total {
            // El total de un proyecto lo cuenta todo, venga de donde venga.
            self.plantilla = None;
            self.aplicacion = None;
            self.etiquetas.clear();
        }
        if self.periodo != Periodo::Unico {
            self.plazos.clear();
        }
        self
    }

    /// Falla si con esto no se puede hacer ninguna cuenta. El nombre se mira al guardar.
    fn comprobar(&self) -> Resultado<()> {
        let positivo = |numero: f64| numero.is_finite() && numero > 0.0;
        let motivo = if !positivo(self.meta) {
            "La meta tiene que ser mayor que cero."
        } else if self.medida == Medida::Total && self.proyecto.is_none() {
            "Para medir el total de palabras, elige un proyecto."
        } else if self.medida == Medida::Campo && (self.proyecto.is_none() || self.campo.is_none())
        {
            "Elige un proyecto y uno de sus campos."
        } else if self.medida == Medida::Total && self.periodo != Periodo::Unico {
            "El total del proyecto no vuelve a cero. Para un periodo, mide el avance."
        } else if !self.semana.contains(&true) {
            "Elige al menos un día de escritura."
        } else if !(1..=1_440).contains(&self.minutos_sesion) {
            "Una sesión va de 1 a 1.440 minutos."
        } else if self.ritmo_a_mano.is_some_and(|ritmo| !positivo(ritmo)) {
            "El ritmo tiene que ser mayor que cero."
        } else {
            return self.comprobar_plazos();
        };
        Err(ErrorDatos::NoValido(motivo))
    }

    fn comprobar_plazos(&self) -> Resultado<()> {
        let mut tipos = BTreeSet::new();
        for plazo in &self.plazos {
            let (tipo, cantidad) = tipo_y_cantidad(*plazo);
            let motivo = if !tipos.insert(tipo) {
                "No puede haber dos plazos del mismo tipo."
            } else if cantidad.is_some_and(|cantidad| !cantidad.is_finite() || cantidad <= 0.0) {
                "Los plazos tienen que ser mayores que cero."
            } else if tipo.starts_with("ritmo") && self.plazos.len() > 1 {
                "Un ritmo fijo no se puede combinar con otros plazos."
            } else if mide_lo_mismo(self.medida, *plazo) {
                "Un plazo no puede medir lo mismo que la meta."
            } else if matches!(plazo, Plazo::Fecha(dia)
                if !(0..=DIAS_DE_PLAZO).contains(&dia.desde(self.desde)))
            {
                "La fecha límite tiene que ser posterior al inicio."
            } else {
                continue;
            };
            return Err(ErrorDatos::NoValido(motivo));
        }
        Ok(())
    }
}

/// Hace las cuentas de un objetivo. `sesion` es la que se mira si cuenta en él.
fn ver(
    conexion: &Connection,
    guardado: Guardado,
    sesion: Option<i64>,
    hoy: Dia,
) -> Resultado<VistaObjetivo> {
    let historia = leer_historia(conexion, &guardado.ficha, Some(guardado.id))?;
    let objetivo = objetivo_de(&guardado.ficha);
    let mut aportes = historia.aportes.iter();
    Ok(VistaObjetivo {
        id: guardado.id,
        archivado: guardado.archivado,
        situacion: nucleo::situacion(&objetivo, &historia, hoy),
        anteriores: objetivo.anteriores(&historia, hoy, ANTERIORES),
        en_la_sesion: sesion.is_some() && aportes.any(|aporte| aporte.sesion == sesion),
        color_proyecto: leer_texto(
            conexion,
            "SELECT color FROM proyecto WHERE id = ?1",
            guardado.ficha.proyecto,
        )?,
        nombre_campo: leer_texto(
            conexion,
            "SELECT nombre FROM campo WHERE id = ?1",
            guardado.ficha.campo,
        )?,
        datos_widget: leer_datos(conexion, guardado.id)?,
        ficha: guardado.ficha,
    })
}

/// Lee un texto de la fila con ese número. Vacío si no hay número o no hay fila.
fn leer_texto(conexion: &Connection, orden: &str, id: Option<i64>) -> Resultado<Option<String>> {
    let leido = conexion.query_row(orden, [id], |fila| fila.get(0));
    Ok(leido.optional()?)
}

/// Añade a las opciones lo que pide el objetivo: sin su etiqueta o su aplicación, la sesión no
/// contaría en él. De varias etiquetas basta con una.
fn hacer_que_cuente(opciones: &mut Opciones, ficha: &FichaObjetivo) {
    let tiene_alguna = ficha
        .etiquetas
        .iter()
        .any(|etiqueta| opciones.etiquetas.contains(etiqueta));
    if !tiene_alguna {
        opciones.etiquetas.extend(ficha.etiquetas.first());
    }
    // Sin ninguna aplicación elegida ya valen todas.
    if let Some(aplicacion) = ficha.aplicacion {
        let elegidas = &mut opciones.aplicaciones;
        if !elegidas.is_empty() && !elegidas.contains(&aplicacion) {
            elegidas.push(aplicacion);
        }
    }
}

/// Deja como única meta lo que se pide a la sesión. Las sesiones, los días y los campos no se
/// pueden medir mientras se escribe: esa sesión va sin meta.
fn poner_meta(opciones: &mut Opciones, medida: Medida, cantidad: Option<f64>) {
    let cantidad = cantidad.map(|cantidad| cantidad as i64);
    opciones.meta_minutos = None;
    opciones.meta_palabras = None;
    match medida {
        Medida::Total | Medida::Avance | Medida::Escritas => {
            opciones.meta_palabras = cantidad;
            opciones.meta_principal = MetaPrincipal::Palabras;
        }
        Medida::Tiempo => {
            opciones.meta_minutos = cantidad;
            opciones.meta_principal = MetaPrincipal::Tiempo;
        }
        Medida::Sesiones | Medida::Dias | Medida::Campo => {}
    }
}

/// Las reglas de un objetivo, sin los filtros ni la meta, que van en su historia.
fn objetivo_de(ficha: &FichaObjetivo) -> Objetivo {
    Objetivo {
        medida: ficha.medida,
        periodo: ficha.periodo,
        desde: ficha.desde,
        plazos: ficha.plazos.clone(),
        semana: ficha.semana,
        minutos_sesion: ficha.minutos_sesion,
        ritmo_a_mano: ficha.ritmo_a_mano,
    }
}

// --- Leer lo que cuenta ---

/// Todo lo que pasa los filtros de un objetivo, con sus metas y sus días libres.
fn leer_historia(
    conexion: &Connection,
    ficha: &FichaObjetivo,
    id: Option<i64>,
) -> Resultado<Historia> {
    let sitios = leer_sitios(conexion, id)?;
    let aportes = recolocar(leer_aportes(conexion, ficha)?, &sitios, ficha.periodo);
    let mut libres = leer_libres(conexion, None)?;
    if id.is_some() {
        libres.extend(leer_libres(conexion, id)?);
    }
    Ok(Historia {
        inicial: inicial(conexion, ficha, &aportes)?,
        metas: leer_metas(conexion, id)?,
        marcadas: leer_marcadas(conexion, id)?,
        aportes,
        libres,
        extra: leer_dias_de_escritura(conexion, id)?,
    })
}

/// Lo que ya había al empezar: solo se tiene en cuenta en el total de un proyecto.
fn inicial(conexion: &Connection, ficha: &FichaObjetivo, aportes: &[Aporte]) -> Resultado<f64> {
    if ficha.medida != Medida::Total {
        return Ok(0.0);
    }
    let al_crearlo: i64 = conexion.query_row(
        "SELECT palabras_iniciales FROM proyecto WHERE id = ?1",
        [ficha.proyecto],
        |fila| fila.get(0),
    )?;
    let antes = aportes.iter().filter(|aporte| aporte.dia < ficha.desde);
    Ok(al_crearlo as f64 + antes.map(|aporte| aporte.cantidad).sum::<f64>())
}

/// Lo hecho en cada sesión y día. Las palabras, el tiempo y los campos van en filas aparte.
pub(crate) fn leer_aportes(conexion: &Connection, ficha: &FichaObjetivo) -> Resultado<Vec<Aporte>> {
    let cantidad = match ficha.medida {
        Medida::Escritas => "coalesce(sum(r.escritas) FILTER (WHERE r.origen <> 'ajuste'), 0)",
        // Lo que se mide es el campo: las palabras solo dicen si ese día se escribió.
        Medida::Campo => "0",
        _ => "sum(r.escritas + r.pegadas - r.borradas)",
    };
    let escrito =
        "coalesce(sum(r.escritas + r.pegadas) FILTER (WHERE r.origen <> 'ajuste'), 0) > 0";
    let mut consulta = conexion.prepare(&format!(
        "SELECT s.id, s.dia_inicio, r.dia, {cantidad}, 0, {escrito}, s.estado = 'finalizada'
         FROM registro_palabras r JOIN sesion s ON s.id = r.sesion_id
         JOIN proyecto p ON p.id = s.proyecto_id
         WHERE {CUENTA} AND (:aplicacion IS NULL OR r.aplicacion_id = :aplicacion)
         GROUP BY s.id, r.dia
         UNION ALL
         SELECT s.id, s.dia_inicio, d.dia, 0, d.trabajado_s, FALSE, s.estado = 'finalizada'
         FROM v_sesion_dia d JOIN sesion s ON s.id = d.sesion_id
         JOIN proyecto p ON p.id = s.proyecto_id
         WHERE {CUENTA}
         UNION ALL
         -- Lo apuntado es de la sesión entera, así que va al día en que empezó
         SELECT s.id, s.dia_inicio, s.dia_inicio, sc.valor, 0, FALSE, s.estado = 'finalizada'
         FROM sesion_campo sc JOIN sesion s ON s.id = sc.sesion_id
         JOIN proyecto p ON p.id = s.proyecto_id
         WHERE sc.campo_id = :campo AND {CUENTA}
         UNION ALL
         -- Lo añadido a mano no tiene sesión: solo se puede filtrar por proyecto
         SELECT NULL, r.dia, r.dia, {cantidad}, 0, {escrito}, TRUE
         FROM registro_palabras r JOIN proyecto p ON p.id = r.proyecto_id
         WHERE r.sesion_id IS NULL AND r.origen = 'manual' AND p.borrado_en IS NULL
           AND (:proyecto IS NULL OR r.proyecto_id = :proyecto)
           AND :plantilla IS NULL AND :aplicacion IS NULL AND json_array_length(:etiquetas) = 0
         GROUP BY r.dia"
    ))?;
    let valores = named_params! {
        ":proyecto": ficha.proyecto,
        ":plantilla": ficha.plantilla,
        ":aplicacion": ficha.aplicacion,
        ":campo": ficha.campo,
        // «[3, 4]», una lista que SQLite entiende.
        ":etiquetas": format!("{:?}", ficha.etiquetas),
    };
    let filas = consulta.query_map(valores, |fila| {
        Ok((
            fila.get::<_, String>(1)?,
            fila.get::<_, String>(2)?,
            Aporte {
                sesion: fila.get(0)?,
                // Se ponen después: leer una fecha puede fallar de otra forma.
                empezo: Dia::NUNCA,
                dia: Dia::NUNCA,
                cantidad: fila.get::<_, i64>(3)? as f64,
                segundos: fila.get(4)?,
                escrito: fila.get(5)?,
                finalizada: fila.get(6)?,
            },
        ))
    })?;
    filas
        .map(|fila| {
            let (empezo, dia, aporte) = fila?;
            Ok(Aporte {
                empezo: leer_dia(&empezo)?,
                dia: leer_dia(&dia)?,
                ..aporte
            })
        })
        .collect()
}

/// Los días libres de un objetivo o, sin indicar cuál, los de todos.
pub(crate) fn leer_libres(
    conexion: &Connection,
    objetivo: Option<i64>,
) -> Resultado<BTreeSet<Dia>> {
    let mut consulta = conexion.prepare("SELECT dia FROM dia_libre WHERE objetivo_id IS ?1")?;
    let filas = consulta.query_map([objetivo], |fila| fila.get::<_, String>(0))?;
    filas.map(|dia| leer_dia(&dia?)).collect()
}

/// Los días con el trabajo cambiado a mano, y el de cuántos se hace en cada uno.
fn leer_dias_de_escritura(
    conexion: &Connection,
    objetivo: Option<i64>,
) -> Resultado<BTreeMap<Dia, i64>> {
    let mut consulta =
        conexion.prepare("SELECT dia, jornadas FROM dia_escritura WHERE objetivo_id = ?1")?;
    let filas = consulta.query_map([objetivo], |fila| {
        Ok((fila.get::<_, String>(0)?, fila.get(1)?))
    })?;
    filas
        .map(|fila| {
            let (dia, jornadas) = fila?;
            Ok((leer_dia(&dia)?, jornadas))
        })
        .collect()
}

fn leer_metas(conexion: &Connection, objetivo: Option<i64>) -> Resultado<Vec<(Dia, f64)>> {
    let mut consulta = conexion
        .prepare("SELECT desde, meta FROM objetivo_meta WHERE objetivo_id = ?1 ORDER BY desde")?;
    let filas = consulta.query_map([objetivo], |fila| {
        Ok((fila.get::<_, String>(0)?, fila.get(1)?))
    })?;
    filas
        .map(|fila| {
            let (desde, meta) = fila?;
            Ok((leer_dia(&desde)?, meta))
        })
        .collect()
}

pub(crate) fn leer_marcadas(
    conexion: &Connection,
    objetivo: Option<i64>,
) -> Resultado<Vec<(i64, Dia)>> {
    let mut consulta =
        conexion.prepare("SELECT sesion_id, dia FROM objetivo_sesion WHERE objetivo_id = ?1")?;
    let filas = consulta.query_map([objetivo], |fila| {
        Ok((fila.get(0)?, fila.get::<_, String>(1)?))
    })?;
    filas
        .map(|fila| {
            let (sesion, dia) = fila?;
            Ok((sesion, leer_dia(&dia)?))
        })
        .collect()
}

// --- Leer y guardar lo elegido ---

/// Un objetivo como está guardado.
struct Guardado {
    id: i64,
    archivado: bool,
    ficha: FichaObjetivo,
}

/// Las columnas de `leer_fila`, con la meta de ahora, que es la última.
const COLUMNAS: &str = "o.id, o.archivado, o.nombre, o.color, o.medida, o.campo_id,
    o.proyecto_id, o.plantilla_id, o.aplicacion_id, o.periodo, o.desde, o.dias_semana,
    o.minutos_sesion, o.ritmo_a_mano, o.formato,
    (SELECT m.meta FROM objetivo_meta m WHERE m.objetivo_id = o.id
      ORDER BY m.desde DESC LIMIT 1)";

fn leer_todos(conexion: &Connection) -> Resultado<Vec<Guardado>> {
    let mut consulta = conexion.prepare(&format!(
        "SELECT {COLUMNAS} FROM objetivo o LEFT JOIN proyecto p ON p.id = o.proyecto_id
         WHERE o.borrado_en IS NULL AND p.borrado_en IS NULL
         ORDER BY o.archivado, o.id"
    ))?;
    let mut filas = consulta.query([])?;
    let mut todos = Vec::new();
    while let Some(fila) = filas.next()? {
        todos.push(leer_fila(conexion, fila)?);
    }
    Ok(todos)
}

pub(crate) fn leer_uno(conexion: &Connection, id: i64) -> Resultado<FichaObjetivo> {
    let mut consulta = conexion.prepare(&format!(
        "SELECT {COLUMNAS} FROM objetivo o WHERE o.id = ?1"
    ))?;
    let mut filas = consulta.query([id])?;
    match filas.next()? {
        Some(fila) => Ok(leer_fila(conexion, fila)?.ficha),
        None => Err(ErrorDatos::NoValido("Ese objetivo ya no existe.")),
    }
}

fn leer_fila(conexion: &Connection, fila: &Row<'_>) -> Resultado<Guardado> {
    let id = fila.get(0)?;
    let dias: String = fila.get(11)?;
    let ficha = FichaObjetivo {
        nombre: fila.get(2)?,
        color: fila.get(3)?,
        medida: una_medida(&fila.get::<_, String>(4)?),
        campo: fila.get(5)?,
        proyecto: fila.get(6)?,
        plantilla: fila.get(7)?,
        aplicacion: fila.get(8)?,
        periodo: un_periodo(&fila.get::<_, String>(9)?),
        desde: leer_dia(&fila.get::<_, String>(10)?)?,
        // «12345»: cada día está o no está.
        semana: std::array::from_fn(|dia| dias.contains(&(dia + 1).to_string())),
        minutos_sesion: fila.get(12)?,
        ritmo_a_mano: fila.get(13)?,
        formato: match fila.get::<_, String>(14)?.as_str() {
            "porcentaje" => Formato::Porcentaje,
            "cantidad" => Formato::Cantidad,
            _ => Formato::Ambos,
        },
        meta: fila.get(15)?,
        etiquetas: ETIQUETAS_DE_OBJETIVO.leer(conexion, id)?,
        plazos: leer_plazos(conexion, id)?,
    };
    Ok(Guardado {
        id,
        archivado: fila.get(1)?,
        ficha,
    })
}

/// Escribe las columnas de un objetivo nuevo o de uno que ya existe. Devuelve su número.
fn escribir(conexion: &Connection, id: Option<i64>, ficha: &FichaObjetivo) -> Resultado<i64> {
    let semana: String = (1..=7)
        .zip(ficha.semana)
        .filter(|(_, toca)| *toca)
        .map(|(dia, _)| dia.to_string())
        .collect();
    // Con un número que ya existe, SQLite cambia esa fila en vez de crear otra.
    conexion.execute(
        "INSERT INTO objetivo (id, nombre, color, medida, campo_id, proyecto_id, plantilla_id,
           aplicacion_id, periodo, desde, dias_semana, minutos_sesion, ritmo_a_mano, formato)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
         ON CONFLICT (id) DO UPDATE SET
           nombre = excluded.nombre, color = excluded.color, medida = excluded.medida,
           campo_id = excluded.campo_id, proyecto_id = excluded.proyecto_id,
           plantilla_id = excluded.plantilla_id, aplicacion_id = excluded.aplicacion_id,
           periodo = excluded.periodo, desde = excluded.desde,
           dias_semana = excluded.dias_semana, minutos_sesion = excluded.minutos_sesion,
           ritmo_a_mano = excluded.ritmo_a_mano, formato = excluded.formato",
        params![
            id,
            ficha.nombre.trim(),
            ficha.color,
            nombre_de_medida(ficha.medida),
            ficha.campo,
            ficha.proyecto,
            ficha.plantilla,
            ficha.aplicacion,
            nombre_de_periodo(ficha.periodo),
            ficha.desde.to_string(),
            semana,
            ficha.minutos_sesion,
            ficha.ritmo_a_mano,
            match ficha.formato {
                Formato::Porcentaje => "porcentaje",
                Formato::Cantidad => "cantidad",
                Formato::Ambos => "ambos",
            },
        ],
    )?;
    Ok(id.unwrap_or_else(|| conexion.last_insert_rowid()))
}

/// Guarda la meta nueva. En los que tienen periodo vale desde el actual: los anteriores se
/// quedan con la que tenían.
fn cambiar_meta(
    conexion: &Connection,
    id: i64,
    antes: &FichaObjetivo,
    ficha: &FichaObjetivo,
    hoy: Dia,
) -> Resultado<()> {
    let comparables = antes.medida == ficha.medida && antes.periodo == ficha.periodo;
    let periodo = ficha.periodo.alrededor_de(hoy).filter(|_| comparables);
    let Some((primero, _)) = periodo else {
        return poner_unica_meta(conexion, id, ficha.meta);
    };
    if antes.meta == ficha.meta {
        return Ok(());
    }
    conexion.execute(
        "INSERT OR REPLACE INTO objetivo_meta (objetivo_id, desde, meta) VALUES (?1, ?2, ?3)",
        params![id, primero.to_string(), ficha.meta],
    )?;
    Ok(())
}

/// Deja una sola meta, que vale para siempre.
fn poner_unica_meta(conexion: &Connection, id: i64, meta: f64) -> Resultado<()> {
    conexion.execute("DELETE FROM objetivo_meta WHERE objetivo_id = ?1", [id])?;
    conexion.execute(
        "INSERT INTO objetivo_meta (objetivo_id, desde, meta) VALUES (?1, ?2, ?3)",
        params![id, DESDE_SIEMPRE, meta],
    )?;
    Ok(())
}

fn leer_plazos(conexion: &Connection, id: i64) -> Resultado<Vec<Plazo>> {
    let mut consulta = conexion.prepare(
        "SELECT tipo, fecha, cantidad FROM objetivo_plazo WHERE objetivo_id = ?1 ORDER BY tipo",
    )?;
    let filas = consulta.query_map([id], |fila| {
        Ok((
            fila.get::<_, String>(0)?,
            fila.get::<_, Option<String>>(1)?,
            fila.get::<_, Option<f64>>(2)?,
        ))
    })?;
    filas
        .map(|fila| {
            let (tipo, fecha, cantidad) = fila?;
            // La tabla comprueba que cada tipo tiene lo suyo.
            let cantidad = cantidad.unwrap_or_default();
            Ok(match tipo.as_str() {
                "fecha" => Plazo::Fecha(leer_dia(&fecha.unwrap_or_default())?),
                "horas" => Plazo::Horas(cantidad),
                "sesiones" => Plazo::Sesiones(cantidad),
                "dias_escritura" => Plazo::DiasEscritura(cantidad),
                "ritmo_semanal" => Plazo::RitmoSemanal(cantidad),
                _ => Plazo::RitmoDiario(cantidad),
            })
        })
        .collect()
}

fn cambiar_plazos(conexion: &Connection, id: i64, plazos: &[Plazo]) -> Resultado<()> {
    conexion.execute("DELETE FROM objetivo_plazo WHERE objetivo_id = ?1", [id])?;
    for plazo in plazos {
        let (tipo, cantidad) = tipo_y_cantidad(*plazo);
        let fecha = match plazo {
            Plazo::Fecha(dia) => Some(dia.to_string()),
            _ => None,
        };
        conexion.execute(
            "INSERT INTO objetivo_plazo (objetivo_id, tipo, fecha, cantidad)
             VALUES (?1, ?2, ?3, ?4)",
            params![id, tipo, fecha, cantidad],
        )?;
    }
    Ok(())
}

/// Falla si algún objetivo cuenta solo lo de esa etiqueta, plantilla, aplicación o campo. Sin
/// ella pasaría a contarlo todo, y nadie se daría cuenta.
pub(crate) fn comprobar_sin_objetivos(
    conexion: &Connection,
    donde: &str,
    id: i64,
) -> Resultado<()> {
    // `donde` es una condición escrita en este programa, nunca algo que llegue de fuera.
    let objetivo: Option<(String, bool)> = conexion
        .query_row(
            &format!(
                "SELECT o.nombre, o.borrado_en IS NOT NULL FROM objetivo o WHERE {donde}
                 ORDER BY 2 LIMIT 1"
            ),
            [id],
            |fila| Ok((fila.get(0)?, fila.get(1)?)),
        )
        .optional()?;
    match objetivo {
        None => Ok(()),
        Some((nombre, false)) => Err(ErrorDatos::Explicado(format!(
            "El objetivo «{nombre}» depende de esto. Cámbialo o bórralo antes."
        ))),
        Some((nombre, true)) => Err(ErrorDatos::Explicado(format!(
            "El objetivo «{nombre}», que está en la papelera, depende de esto. Elimínalo antes."
        ))),
    }
}

// --- Nombres con los que se guarda cada cosa ---

fn nombre_de_medida(medida: Medida) -> &'static str {
    match medida {
        Medida::Total => "total",
        Medida::Avance => "avance",
        Medida::Escritas => "escritas",
        Medida::Tiempo => "tiempo",
        Medida::Sesiones => "sesiones",
        Medida::Dias => "dias",
        Medida::Campo => "campo",
    }
}

/// La tabla solo admite estos nombres.
pub(crate) fn una_medida(nombre: &str) -> Medida {
    match nombre {
        "total" => Medida::Total,
        "escritas" => Medida::Escritas,
        "tiempo" => Medida::Tiempo,
        "sesiones" => Medida::Sesiones,
        "dias" => Medida::Dias,
        "campo" => Medida::Campo,
        _ => Medida::Avance,
    }
}

fn nombre_de_periodo(periodo: Periodo) -> &'static str {
    match periodo {
        Periodo::Unico => "unico",
        Periodo::Diario => "diario",
        Periodo::Semanal => "semanal",
        Periodo::Mensual => "mensual",
    }
}

fn un_periodo(nombre: &str) -> Periodo {
    match nombre {
        "diario" => Periodo::Diario,
        "semanal" => Periodo::Semanal,
        "mensual" => Periodo::Mensual,
        _ => Periodo::Unico,
    }
}

/// El nombre de un tipo de plazo y su cantidad, que la fecha no tiene.
fn tipo_y_cantidad(plazo: Plazo) -> (&'static str, Option<f64>) {
    match plazo {
        Plazo::Fecha(_) => ("fecha", None),
        Plazo::Horas(horas) => ("horas", Some(horas)),
        Plazo::Sesiones(sesiones) => ("sesiones", Some(sesiones)),
        Plazo::DiasEscritura(dias) => ("dias_escritura", Some(dias)),
        Plazo::RitmoDiario(ritmo) => ("ritmo_diario", Some(ritmo)),
        Plazo::RitmoSemanal(ritmo) => ("ritmo_semanal", Some(ritmo)),
    }
}

fn mide_lo_mismo(medida: Medida, plazo: Plazo) -> bool {
    matches!(
        (medida, plazo),
        (Medida::Tiempo, Plazo::Horas(_))
            | (Medida::Sesiones, Plazo::Sesiones(_))
            | (Medida::Dias, Plazo::DiasEscritura(_))
    )
}

pub(crate) fn leer_dia(texto: &str) -> Resultado<Dia> {
    Dia::leer(texto).ok_or(ErrorDatos::NoValido("Hay una fecha mal guardada."))
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::aplicaciones::Papel;
    use crate::base::pruebas::en_memoria;
    use crate::campos::{FichaCampo, Valor};
    use crate::papelera::Tipo;
    use crate::plantillas::pruebas::plantilla;
    use crate::plantillas::Opciones;
    use crate::proyectos::pruebas::ficha as proyecto;
    use crate::sesiones::Cierre;
    use nucleo::{Cifras, EstadoObjetivo, Hecho, Lote, OrigenPausa};

    pub fn dia(texto: &str) -> Dia {
        Dia::leer(texto).unwrap()
    }

    /// Una hora local de este ordenador, en segundos desde 1970.
    pub fn momento(base: &Base, hora: &str) -> i64 {
        base.conexion
            .query_row("SELECT unixepoch(?1, 'utc')", [hora], |fila| fila.get(0))
            .unwrap()
    }

    /// Un objetivo de avance sin ningún filtro, todos los días.
    pub fn ficha(periodo: Periodo, meta: f64) -> FichaObjetivo {
        FichaObjetivo {
            nombre: "Acabar".into(),
            color: None,
            medida: Medida::Avance,
            campo: None,
            proyecto: None,
            plantilla: None,
            aplicacion: None,
            etiquetas: vec![],
            meta,
            periodo,
            desde: dia("2026-12-01"),
            plazos: vec![],
            semana: [true; 7],
            minutos_sesion: 30,
            ritmo_a_mano: None,
            formato: Formato::Ambos,
        }
    }

    /// Una sesión finalizada, con lo escrito en cada momento.
    pub fn sesion(
        base: &mut Base,
        proyecto: i64,
        plantilla: Option<i64>,
        (inicio, fin): (&str, &str),
        escrito: &[(&str, Option<i64>, u32)],
        cierre: &Cierre,
    ) -> i64 {
        let (inicio, fin) = (momento(base, inicio), momento(base, fin));
        let opciones = Opciones::por_defecto(vec![]);
        let numero = base
            .iniciar_sesion(proyecto, plantilla, &opciones, inicio)
            .unwrap();
        let lotes: Vec<Lote> = escrito
            .iter()
            .map(|(hora, aplicacion, escritas)| Lote {
                momento: momento(base, hora),
                aplicacion: *aplicacion,
                cifras: Cifras {
                    escritas: *escritas,
                    ..Cifras::default()
                },
            })
            .collect();
        base.guardar_avance(numero, &lotes, &[], fin).unwrap();
        base.finalizar_sesion(numero, fin, cierre, fin).unwrap();
        numero
    }

    /// Una sesión de media hora, una mañana.
    pub fn manana(base: &mut Base, proyecto: i64, dia: &str, escritas: u32) -> i64 {
        let (inicio, fin) = (format!("{dia} 10:00:00"), format!("{dia} 10:30:00"));
        sesion(
            base,
            proyecto,
            None,
            (&inicio, &fin),
            &[(&inicio, None, escritas)],
            &Cierre::default(),
        )
    }

    fn hecho(base: &Base, ficha: &FichaObjetivo, cuando: &str) -> f64 {
        let ahora = momento(base, cuando);
        base.probar_objetivo(None, ficha, ahora).unwrap().hecho
    }

    /// La sesión de 23:30 a 00:30 del documento, de la base de datos al objetivo.
    #[test]
    fn la_sesion_que_cruza_la_medianoche() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let numero = sesion(
            &mut base,
            novela,
            None,
            ("2026-12-24 23:30:00", "2026-12-25 00:30:00"),
            &[
                ("2026-12-24 23:45:00", None, 600),
                ("2026-12-25 00:10:00", None, 200),
            ],
            &Cierre::default(),
        );
        let ahora = momento(&base, "2026-12-25 09:00:00");
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Diario, 500.0), ahora)
            .unwrap();
        let dias = |base: &Base| -> Vec<(f64, Option<bool>)> {
            let mes = base
                .calendario_de_objetivo(id, dia("2026-12-01"), ahora)
                .unwrap();
            assert_eq!(mes.len(), 31);
            mes[23..25]
                .iter()
                .map(|uno| (uno.hecho, uno.cumplido))
                .collect()
        };
        assert_eq!(dias(&base), [(800.0, Some(true)), (0.0, Some(false))]);

        let compartidas = base.compartidas(None, Some(numero)).unwrap();
        assert_eq!(compartidas.len(), 1);
        let compartida = &compartidas[0];
        assert_eq!((compartida.objetivo, compartida.sesion), (id, numero));
        assert_eq!((compartida.cantidad, compartida.marcada), (200.0, false));

        base.marcar_compartida(id, numero, compartida.dia, true)
            .unwrap();
        assert_eq!(dias(&base), [(800.0, Some(true)), (200.0, Some(false))]);
        assert!(base.compartidas(Some(id), None).unwrap()[0].marcada);
        base.marcar_compartida(id, numero, compartida.dia, false)
            .unwrap();
        assert_eq!(dias(&base)[1].0, 0.0);

        // En estadísticas, cada día lo suyo. Y en uno único se cuenta una vez.
        let unico = ficha(Periodo::Unico, 5_000.0);
        assert_eq!(hecho(&base, &unico, "2026-12-25 09:00:00"), 800.0);
        let id = base.guardar_objetivo(None, &unico, ahora).unwrap();
        let mes = base
            .calendario_de_objetivo(id, dia("2026-12-25"), ahora)
            .unwrap();
        assert_eq!((mes[23].hecho, mes[24].hecho), (600.0, 200.0));
        assert!(base.compartidas(Some(id), None).unwrap().is_empty());
    }

    #[test]
    fn el_tiempo_se_parte_a_medianoche_sin_las_pausas() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let inicio = momento(&base, "2026-12-24 23:00:00");
        let opciones = Opciones::por_defecto(vec![]);
        let numero = base
            .iniciar_sesion(novela, None, &opciones, inicio)
            .unwrap();
        // Una pausa de 40 minutos, 10 antes de medianoche y 30 después
        let pausa = [
            Hecho::PausaEmpieza {
                origen: OrigenPausa::Manual,
                momento: inicio + 3_000,
            },
            Hecho::PausaTermina {
                momento: inicio + 5_400,
            },
        ];
        base.guardar_avance(numero, &[], &pausa, inicio + 7_200)
            .unwrap();
        base.finalizar_sesion(numero, inicio + 7_200, &Cierre::default(), inicio + 7_200)
            .unwrap();
        let mut consulta = base
            .conexion
            .prepare("SELECT dia, trabajado_s FROM v_sesion_dia ORDER BY dia")
            .unwrap();
        let dias: Vec<(String, i64)> = consulta
            .query_map([], |fila| Ok((fila.get(0)?, fila.get(1)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert_eq!(
            dias,
            [("2026-12-24".into(), 3_000), ("2026-12-25".into(), 1_800)]
        );
        let tiempo = FichaObjetivo {
            medida: Medida::Tiempo,
            ..ficha(Periodo::Unico, 600.0)
        };
        assert_eq!(hecho(&base, &tiempo, "2026-12-25 09:00:00"), 80.0);
    }

    #[test]
    fn empezar_con_la_cuota_pide_lo_que_queda_hoy() {
        let mut base = en_memoria();
        let ahora = momento(&base, "2026-12-25 12:00:00");
        let diario = ficha(Periodo::Diario, 500.0);
        let id = base.guardar_objetivo(None, &diario, ahora).unwrap();
        // Sin ningún proyecto no se puede empezar.
        assert_eq!(base.inicio_de_objetivo(id, ahora).unwrap(), None);

        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        base.elegir_proyecto(novela).unwrap();
        let metas = |base: &Base, id: i64| {
            let inicio = base.inicio_de_objetivo(id, ahora).unwrap().unwrap();
            assert_eq!((inicio.proyecto, inicio.plantilla), (novela, None));
            (inicio.opciones.meta_palabras, inicio.opciones.meta_minutos)
        };
        assert_eq!(metas(&base, id), (Some(500), None));
        let hoy = manana(&mut base, novela, "2026-12-25", 180);
        assert_eq!(metas(&base, id), (Some(320), None));

        // Media hora ya hecha de 45 minutos
        let mut otro = |medida, meta| {
            let ficha = FichaObjetivo {
                medida,
                ..ficha(Periodo::Diario, meta)
            };
            base.guardar_objetivo(None, &ficha, ahora).unwrap()
        };
        let tiempo = otro(Medida::Tiempo, 45.0);
        let sesiones = otro(Medida::Sesiones, 3.0);
        assert_eq!(metas(&base, tiempo), (None, Some(15)));
        assert_eq!(metas(&base, sesiones), (None, None));

        // La sesión de hoy cuenta en los tres. En uno archivado no se mira.
        let suyos = |base: &Base| base.objetivos_de_sesion(hoy, ahora).unwrap().len();
        assert_eq!(suyos(&base), 3);
        base.archivar_objetivo(tiempo, true).unwrap();
        assert_eq!(suyos(&base), 2);
    }

    #[test]
    fn la_sesion_de_la_cuota_cumple_los_filtros_del_objetivo() {
        let mut base = en_memoria();
        let ahora = momento(&base, "2026-12-25 12:00:00");
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let obsidian = base
            .anadir_aplicacion("Obsidian", "Obsidian.exe", Papel::Escritura)
            .unwrap();
        let word = base
            .anadir_aplicacion("Word", "winword.exe", Papel::Escritura)
            .unwrap();
        let borrador = base.crear_etiqueta("borrador", None).unwrap();
        let esquema = base.crear_etiqueta("esquema", None).unwrap();
        let mut mananas = plantilla("Mañanas", Opciones::por_defecto(vec![word]));
        mananas.opciones.meta_minutos = Some(25);
        let general = base.guardar_plantilla(None, &mananas).unwrap();
        let filtrado = FichaObjetivo {
            proyecto: Some(novela),
            plantilla: Some(general),
            aplicacion: Some(obsidian),
            etiquetas: vec![borrador, esquema],
            ..ficha(Periodo::Diario, 500.0)
        };
        let id = base.guardar_objetivo(None, &filtrado, ahora).unwrap();
        let inicio = |base: &Base| base.inicio_de_objetivo(id, ahora).unwrap().unwrap();

        // Sin copia en el proyecto vale la general. Con ella, manda la copia.
        assert_eq!(inicio(&base).plantilla, Some(general));
        let copia = base.anadir_plantilla(novela, general).unwrap();
        let inicio = inicio(&base);
        assert_eq!(inicio.plantilla, Some(copia));
        assert_eq!(inicio.opciones.aplicaciones, [word, obsidian]);
        assert_eq!(inicio.opciones.etiquetas, [borrador]);
        assert_eq!(inicio.opciones.meta_minutos, None);

        // Y con lo escrito en esa aplicación, cuenta de verdad
        let numero = base
            .iniciar_sesion(inicio.proyecto, inicio.plantilla, &inicio.opciones, ahora)
            .unwrap();
        let lote = Lote {
            momento: ahora,
            aplicacion: Some(obsidian),
            cifras: Cifras {
                escritas: 100,
                ..Cifras::default()
            },
        };
        base.guardar_avance(numero, &[lote], &[], ahora + 60)
            .unwrap();
        let vista = &base.objetivos(ahora).unwrap()[0];
        assert!(vista.en_la_sesion);
        assert_eq!(vista.situacion.hecho, 100.0);

        // Su plantilla queda elegida para la siguiente. La general no se puede elegir.
        base.elegir_proyecto(inicio.proyecto).unwrap();
        base.recordar_plantilla_usada(Some(general)).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), None);
        for usada in [inicio.plantilla, None] {
            base.recordar_plantilla_usada(usada).unwrap();
            assert_eq!(base.plantilla_actual().unwrap(), Some(copia));
        }
    }

    #[test]
    fn cada_filtro_deja_pasar_solo_lo_suyo() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 1_000), 0).unwrap();
        let relatos = base.crear_proyecto(&proyecto("Relatos", 0), 0).unwrap();
        let obsidian = base
            .anadir_aplicacion("Obsidian", "Obsidian.exe", Papel::Escritura)
            .unwrap();
        let word = base
            .anadir_aplicacion("Word", "winword.exe", Papel::Escritura)
            .unwrap();
        let borrador = base.crear_etiqueta("borrador", None).unwrap();
        let esquema = base.crear_etiqueta("esquema", None).unwrap();
        let general = base
            .guardar_plantilla(None, &plantilla("Mañanas", Opciones::por_defecto(vec![])))
            .unwrap();
        let copia = base.anadir_plantilla(novela, general).unwrap();
        let paginas = FichaCampo {
            nombre: "Páginas".into(),
            etiquetas: vec![],
        };
        let paginas = base.crear_campo(novela, &paginas).unwrap();

        let cierre = Cierre {
            etiquetas: vec![borrador],
            campos: vec![Valor {
                campo: paginas,
                valor: 7,
            }],
            ..Cierre::default()
        };
        let horas = ("2026-12-10 10:00:00", "2026-12-10 11:00:00");
        let escrito = [(horas.0, Some(obsidian), 300), (horas.0, Some(word), 50)];
        sesion(&mut base, novela, Some(copia), horas, &escrito, &cierre);
        manana(&mut base, relatos, "2026-12-11", 40);
        base.anadir_a_mano(
            novela,
            "2026-12-12",
            5,
            momento(&base, "2026-12-12 13:00:00"),
        )
        .unwrap();
        // Antes de que empiece el objetivo
        manana(&mut base, novela, "2026-11-30", 9);

        let todo = ficha(Periodo::Unico, 5_000.0);
        let con = |cambiar: fn(&mut FichaObjetivo, i64), valor: i64| {
            let mut ficha = todo.clone();
            cambiar(&mut ficha, valor);
            hecho(&base, &ficha, "2026-12-24 09:00:00")
        };
        assert_eq!(con(|_, _| {}, 0), 395.0);
        assert_eq!(con(|una, id| una.proyecto = Some(id), novela), 355.0);
        assert_eq!(con(|una, id| una.etiquetas = vec![id], borrador), 350.0);
        assert_eq!(
            con(|una, id| una.etiquetas = vec![id, id - 1], esquema),
            350.0
        );
        assert_eq!(con(|una, id| una.etiquetas = vec![id], esquema), 0.0);
        assert_eq!(con(|una, id| una.plantilla = Some(id), copia), 350.0);
        assert_eq!(con(|una, id| una.plantilla = Some(id), general), 350.0);
        assert_eq!(con(|una, id| una.aplicacion = Some(id), word), 50.0);

        // El total cuenta también lo de antes; el campo, lo apuntado.
        let mut otro = FichaObjetivo {
            medida: Medida::Total,
            proyecto: Some(novela),
            ..todo.clone()
        };
        assert_eq!(hecho(&base, &otro, "2026-12-24 09:00:00"), 1_364.0);
        otro.medida = Medida::Campo;
        otro.campo = Some(paginas);
        assert_eq!(hecho(&base, &otro, "2026-12-24 09:00:00"), 7.0);
        otro.medida = Medida::Dias;
        assert_eq!(hecho(&base, &otro, "2026-12-24 09:00:00"), 2.0);
        otro.medida = Medida::Sesiones;
        assert_eq!(hecho(&base, &otro, "2026-12-24 09:00:00"), 1.0);
    }

    #[test]
    fn se_guarda_todo_y_se_puede_cambiar() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let borrador = base.crear_etiqueta("borrador", Some(novela)).unwrap();
        let ahora = momento(&base, "2026-12-24 09:00:00");
        let mut elegida = FichaObjetivo {
            nombre: "Acabar la novela".into(),
            color: Some("#7c3aed".into()),
            proyecto: Some(novela),
            etiquetas: vec![borrador],
            plazos: vec![Plazo::Fecha(dia("2027-06-30")), Plazo::Horas(100.0)],
            semana: [true, true, true, true, true, false, false],
            ritmo_a_mano: Some(600.0),
            formato: Formato::Porcentaje,
            ..ficha(Periodo::Unico, 57_700.0)
        };
        let id = base.guardar_objetivo(None, &elegida, ahora).unwrap();
        let leido = base.objetivos(ahora).unwrap().remove(0);
        assert_eq!((leido.id, leido.archivado), (id, false));
        assert_eq!(leido.ficha, elegida);
        assert_eq!(leido.situacion.plazos.len(), 2);

        // Al dejar de tener periodo único, los plazos sobran.
        elegida.periodo = Periodo::Semanal;
        base.guardar_objetivo(Some(id), &elegida, ahora).unwrap();
        let leido = base.objetivos(ahora).unwrap().remove(0);
        assert!(leido.ficha.plazos.is_empty());
        assert_eq!(leido.ficha.meta, 57_700.0);

        base.archivar_objetivo(id, true).unwrap();
        assert!(base.objetivos(ahora).unwrap()[0].archivado);
    }

    #[test]
    fn una_meta_nueva_no_cambia_los_periodos_anteriores() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        manana(&mut base, novela, "2026-12-22", 600);
        let ahora = momento(&base, "2026-12-24 09:00:00");
        let id = base
            .guardar_objetivo(None, &ficha(Periodo::Diario, 500.0), ahora)
            .unwrap();
        base.guardar_objetivo(Some(id), &ficha(Periodo::Diario, 1_000.0), ahora)
            .unwrap();
        let leido = base.objetivos(ahora).unwrap().remove(0);
        assert_eq!(leido.situacion.meta, 1_000.0);
        let martes = &leido.anteriores[1];
        assert_eq!((martes.meta, martes.cumplido), (500.0, true));
        // Cambiarla otra vez el mismo día sustituye a la de hoy.
        base.guardar_objetivo(Some(id), &ficha(Periodo::Diario, 700.0), ahora)
            .unwrap();
        assert_eq!(base.objetivos(ahora).unwrap()[0].situacion.meta, 700.0);
    }

    #[test]
    fn los_dias_libres_son_de_uno_o_de_todos() {
        let mut base = en_memoria();
        let ahora = momento(&base, "2026-12-24 09:00:00");
        let mut elegida = ficha(Periodo::Unico, 1_000.0);
        elegida.plazos = vec![Plazo::Fecha(dia("2026-12-31"))];
        let uno = base.guardar_objetivo(None, &elegida, ahora).unwrap();
        base.guardar_objetivo(None, &elegida, ahora).unwrap();
        let quedan = |base: &Base| -> Vec<f64> {
            let objetivos = base.objetivos(ahora).unwrap();
            objetivos
                .iter()
                .map(|uno| uno.situacion.plazos[0].queda)
                .collect()
        };
        assert_eq!(quedan(&base), [8.0, 8.0]);
        base.marcar_libres(None, dia("2026-12-24"), dia("2026-12-26"), true)
            .unwrap();
        // Repetirlo, o marcar uno que ya es de todos, no cambia nada.
        base.marcar_libres(None, dia("2026-12-24"), dia("2026-12-24"), true)
            .unwrap();
        base.marcar_libres(Some(uno), dia("2026-12-26"), dia("2026-12-27"), true)
            .unwrap();
        assert_eq!(quedan(&base), [4.0, 5.0]);
        let mes = base
            .calendario_de_objetivo(uno, dia("2026-12-01"), ahora)
            .unwrap();
        let libres: Vec<_> = mes[23..28].iter().map(|uno| uno.libre).collect();
        let (todos, este) = (Some(Libre::Todos), Some(Libre::Este));
        assert_eq!(libres, [todos, todos, todos, este, None]);
        // De las 1.000, 250 cada uno de los cuatro días que quedan: del 28 al 31.
        let tocan: Vec<_> = mes.iter().filter_map(|uno| uno.previsto).collect();
        assert_eq!(tocan, [250.0; 4]);

        base.marcar_libres(None, dia("2026-12-24"), dia("2026-12-26"), false)
            .unwrap();
        assert_eq!(quedan(&base), [6.0, 8.0]);
        assert!(base
            .marcar_libres(None, dia("2026-12-26"), dia("2026-12-24"), true)
            .is_err());
    }

    #[test]
    fn un_dia_se_mueve_en_un_objetivo_o_en_todos() {
        let mut base = en_memoria();
        let ahora = momento(&base, "2026-12-14 09:00:00");
        let todos_los_dias = ficha(Periodo::Unico, 1_000.0);
        let entre_semana = FichaObjetivo {
            semana: [true, true, true, true, true, false, false],
            ..todos_los_dias.clone()
        };
        let uno = base.guardar_objetivo(None, &entre_semana, ahora).unwrap();
        let otro = base.guardar_objetivo(None, &todos_los_dias, ahora).unwrap();
        // Del lunes 14 al domingo 20: libre (l o L, si es de todos), extra (e) o nada.
        let semana = |base: &Base, id: i64| -> String {
            let meses = base.calendario_de_todos(dia("2026-12-01"), ahora).unwrap();
            let suyo = meses.into_iter().find(|mes| mes.objetivo == id).unwrap();
            suyo.dias[13..20]
                .iter()
                .map(|dia| match (dia.libre, dia.extra) {
                    (Some(Libre::Todos), _) => 'L',
                    (Some(Libre::Este), _) => 'l',
                    (None, true) => 'e',
                    (None, false) => '.',
                })
                .collect()
        };
        let (martes, jueves, sabado) = (dia("2026-12-15"), dia("2026-12-17"), dia("2026-12-19"));

        // Lo del martes, al sábado: en el que ya escribe los sábados no hay nada que mover.
        base.mover_dia(None, martes, sabado, ahora).unwrap();
        assert_eq!(semana(&base, uno), ".l...e.");
        assert_eq!(semana(&base, otro), ".......");
        base.mover_dia(Some(uno), martes, jueves, ahora).unwrap();
        assert_eq!(semana(&base, uno), "...l.e.");

        // El libre de todos se mueve entero, y no se puede mover en uno solo.
        base.marcar_libres(None, martes, martes, true).unwrap();
        assert!(base.mover_dia(Some(otro), martes, jueves, ahora).is_err());
        base.mover_dia(None, sabado, martes, ahora).unwrap();
        assert_eq!(semana(&base, uno), "...l.L.");
        assert_eq!(semana(&base, otro), ".....L.");

        base.archivar_objetivo(otro, true).unwrap();
        let meses = base.calendario_de_todos(dia("2026-12-01"), ahora).unwrap();
        assert_eq!(meses.len(), 1);
    }

    #[test]
    fn no_acepta_lo_que_no_se_puede_calcular() {
        let mut base = en_memoria();
        let ahora = momento(&base, "2026-12-24 09:00:00");
        let buena = ficha(Periodo::Unico, 1_000.0);
        let con = |cambiar: fn(&mut FichaObjetivo)| {
            let mut mala = buena.clone();
            cambiar(&mut mala);
            mala
        };
        for mala in [
            con(|una| una.nombre = "  ".into()),
            con(|una| una.meta = 0.0),
            con(|una| una.meta = f64::NAN),
            con(|una| una.medida = Medida::Total),
            con(|una| una.medida = Medida::Campo),
            con(|una| una.semana = [false; 7]),
            con(|una| una.minutos_sesion = 0),
            con(|una| una.plazos = vec![Plazo::Fecha(dia("2026-11-30"))]),
            con(|una| una.plazos = vec![Plazo::Horas(0.0)]),
            con(|una| una.plazos = vec![Plazo::Horas(5.0), Plazo::Horas(6.0)]),
            con(|una| una.plazos = vec![Plazo::RitmoDiario(500.0), Plazo::Horas(6.0)]),
            con(|una| {
                una.medida = Medida::Tiempo;
                una.plazos = vec![Plazo::Horas(6.0)];
            }),
        ] {
            assert!(
                base.guardar_objetivo(None, &mala, ahora).is_err(),
                "{mala:?}"
            );
        }
        assert!(base.objetivos(ahora).unwrap().is_empty());
        base.guardar_objetivo(None, &buena, ahora).unwrap();
    }

    #[test]
    fn va_a_la_papelera_y_vuelve_con_todo() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let borrador = base.crear_etiqueta("borrador", None).unwrap();
        let ahora = momento(&base, "2026-12-24 09:00:00");
        let mut elegida = ficha(Periodo::Unico, 1_000.0);
        elegida.proyecto = Some(novela);
        elegida.etiquetas = vec![borrador];
        elegida.plazos = vec![Plazo::Sesiones(10.0)];
        let id = base.guardar_objetivo(None, &elegida, ahora).unwrap();

        // Sin la etiqueta lo contaría todo: no se deja borrar mientras se use.
        assert!(base.borrar(Tipo::Etiqueta, borrador, ahora).is_err());
        base.borrar(Tipo::Objetivo, id, ahora).unwrap();
        assert!(base.objetivos(ahora).unwrap().is_empty());
        let borrado = &base.papelera(5).unwrap()[0];
        assert_eq!(
            (borrado.tipo, borrado.nombre.as_str()),
            (Tipo::Objetivo, "Acabar")
        );
        assert_eq!(borrado.proyecto.as_deref(), Some("Novela"));
        assert!(base.borrar(Tipo::Etiqueta, borrador, ahora).is_err());

        base.recuperar(Tipo::Objetivo, id).unwrap();
        assert_eq!(base.objetivos(ahora).unwrap()[0].ficha, elegida);

        // Con el proyecto se van también los suyos, y vuelven con él.
        base.borrar(Tipo::Proyecto, novela, ahora).unwrap();
        assert!(base.objetivos(ahora).unwrap().is_empty());
        base.recuperar(Tipo::Proyecto, novela).unwrap();
        assert_eq!(base.objetivos(ahora).unwrap().len(), 1);
        base.borrar(Tipo::Proyecto, novela, ahora).unwrap();
        base.eliminar(Tipo::Proyecto, novela).unwrap();
        base.borrar(Tipo::Etiqueta, borrador, ahora).unwrap();
    }

    #[test]
    fn sabe_si_la_sesion_abierta_cuenta() {
        let mut base = en_memoria();
        let novela = base.crear_proyecto(&proyecto("Novela", 0), 0).unwrap();
        let relatos = base.crear_proyecto(&proyecto("Relatos", 0), 0).unwrap();
        let ahora = momento(&base, "2026-12-24 09:00:00");
        for suyo in [novela, relatos] {
            let mut elegida = ficha(Periodo::Diario, 1_000.0);
            elegida.proyecto = Some(suyo);
            base.guardar_objetivo(None, &elegida, ahora).unwrap();
        }
        base.iniciar_sesion(novela, None, &Opciones::por_defecto(vec![]), ahora)
            .unwrap();
        let en_la_sesion: Vec<bool> = base
            .objetivos(ahora + 60)
            .unwrap()
            .iter()
            .map(|uno| uno.en_la_sesion)
            .collect();
        assert_eq!(en_la_sesion, [true, false]);
        assert_eq!(
            base.objetivos(ahora).unwrap()[0].situacion.estado,
            EstadoObjetivo::AlDia
        );
    }
}
