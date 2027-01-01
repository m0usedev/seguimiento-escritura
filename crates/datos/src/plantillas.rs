//! Las plantillas: configuraciones guardadas para empezar una sesión con un clic.
//!
//! Las que no son de ningún proyecto son **generales** y sirven de modelo. Un proyecto usa
//! sus propias copias, que se cambian sin tocar la general, o plantillas creadas solo para él.

use nucleo::{AlSalir, Condiciones, Meta, Metas};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

use crate::etiquetas::{APLICACIONES_DE_PLANTILLA, ETIQUETAS_DE_PLANTILLA};
use crate::{Base, ErrorDatos, Resultado};

/// La última plantilla usada.
const PLANTILLA_ACTUAL: &str = "plantilla_actual";

/// La meta que da la sesión por cumplida. Es la de la barra y la del premio.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MetaPrincipal {
    #[default]
    Palabras,
    Tiempo,
    /// Las dos avisan al alcanzarse, pero ninguna da la sesión por cumplida.
    Ninguna,
}

impl MetaPrincipal {
    /// El nombre con el que se guarda.
    pub(crate) fn texto(self) -> &'static str {
        match self {
            Self::Palabras => "palabras",
            Self::Tiempo => "tiempo",
            Self::Ninguna => "ninguna",
        }
    }

    /// La que está en la columna `meta_principal`, que solo admite esos tres valores.
    pub(crate) fn de_fila(fila: &Row) -> rusqlite::Result<Self> {
        let guardada: String = fila.get("meta_principal")?;
        Ok(match guardada.as_str() {
            "tiempo" => Self::Tiempo,
            "ninguna" => Self::Ninguna,
            _ => Self::Palabras,
        })
    }
}

/// Todo lo que se elige al empezar una sesión, además del proyecto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Opciones {
    /// Sin ninguna, cuenta cualquier programa.
    pub aplicaciones: Vec<i64>,
    pub etiquetas: Vec<i64>,
    /// Si salir para el tiempo o solo se anota.
    pub pausar_al_salir: bool,
    pub margen_salida_s: i64,
    pub reanudar_al_volver: bool,
    pub meta_minutos: Option<i64>,
    pub meta_palabras: Option<i64>,
    /// Si está sin rellenar, manda la otra.
    pub meta_principal: MetaPrincipal,
    /// Si al cumplirla se para el tiempo y el widget pasa delante.
    pub interrumpir: bool,
    /// Cada cuántas palabras hay un hito. `None`: lo que digan los ajustes. Con 0 no hay.
    pub palabras_por_hito: Option<i64>,
    /// Si empieza con los datos de la sesión desenfocados, para que no distraigan.
    pub ofuscar: bool,
    /// Si los logros salen en la pantalla. Se guardan siempre.
    pub logros: bool,
    /// Si además suenan.
    pub sonido_logros: bool,
    pub alarma_tiempo: bool,
    pub alarma_palabras: bool,
    /// El de la meta de tiempo: nombre de uno de los sonidos de Windows.
    pub sonido: Option<String>,
    /// El de la meta de palabras.
    pub sonido_palabras: Option<String>,
    /// De 0 a 100.
    pub volumen: i64,
}

impl Opciones {
    /// Las opciones de una sesión sin plantilla.
    pub fn por_defecto(aplicaciones: Vec<i64>) -> Self {
        Self {
            aplicaciones,
            etiquetas: Vec::new(),
            pausar_al_salir: true,
            margen_salida_s: 5,
            reanudar_al_volver: true,
            meta_minutos: None,
            meta_palabras: None,
            meta_principal: MetaPrincipal::Palabras,
            interrumpir: false,
            palabras_por_hito: None,
            ofuscar: false,
            logros: true,
            sonido_logros: true,
            alarma_tiempo: true,
            alarma_palabras: true,
            sonido: None,
            sonido_palabras: Some("tada".into()),
            volumen: 70,
        }
    }

    /// Las condiciones, como las necesita el núcleo.
    pub fn condiciones(&self) -> Condiciones {
        Condiciones {
            al_salir: if self.pausar_al_salir {
                AlSalir::Pausar
            } else {
                AlSalir::Registrar
            },
            margen: self.margen_salida_s,
            reanudar_al_volver: self.reanudar_al_volver,
        }
    }

    /// Las metas, aún sin alcanzar.
    pub fn metas(&self) -> Metas {
        Metas {
            segundos: self.meta_minutos.map(|minutos| minutos * 60),
            palabras: self.meta_palabras,
            elegida: match self.meta_principal {
                MetaPrincipal::Palabras => Some(Meta::Palabras),
                MetaPrincipal::Tiempo => Some(Meta::Tiempo),
                MetaPrincipal::Ninguna => None,
            },
            ..Metas::default()
        }
    }

    /// Comprueba que los números tienen sentido.
    pub(crate) fn validar(&self) -> Resultado<()> {
        let metas = [self.meta_minutos, self.meta_palabras];
        if metas.iter().flatten().any(|meta| *meta < 1) {
            return Err(ErrorDatos::NoValido("Las metas empiezan en 1."));
        }
        if !(0..=600).contains(&self.margen_salida_s) {
            return Err(ErrorDatos::NoValido(
                "El margen de salida va de 0 a 600 segundos.",
            ));
        }
        if !(0..=100_000).contains(&self.palabras_por_hito.unwrap_or(0)) {
            return Err(ErrorDatos::NoValido(
                "Las palabras entre hitos van de 0 a 100.000.",
            ));
        }
        if !(0..=100).contains(&self.volumen) {
            return Err(ErrorDatos::NoValido("El volumen va de 0 a 100."));
        }
        Ok(())
    }

    /// Lee las columnas que tienen en común `plantilla` y `sesion`. Las listas van aparte.
    pub(crate) fn de_fila(fila: &Row) -> rusqlite::Result<Self> {
        let al_salir: String = fila.get("al_salir")?;
        Ok(Self {
            aplicaciones: Vec::new(),
            etiquetas: Vec::new(),
            pausar_al_salir: al_salir == "pausar",
            margen_salida_s: fila.get("margen_salida_s")?,
            reanudar_al_volver: fila.get("reanudar_al_volver")?,
            meta_minutos: fila.get("meta_minutos")?,
            meta_palabras: fila.get("meta_palabras")?,
            meta_principal: MetaPrincipal::de_fila(fila)?,
            interrumpir: fila.get("interrumpir")?,
            palabras_por_hito: fila.get("palabras_por_hito")?,
            ofuscar: fila.get("ofuscar")?,
            logros: fila.get("logros")?,
            sonido_logros: fila.get("sonido_logros")?,
            alarma_tiempo: fila.get("alarma_tiempo")?,
            alarma_palabras: fila.get("alarma_palabras")?,
            sonido: fila.get("sonido")?,
            sonido_palabras: fila.get("sonido_palabras")?,
            volumen: fila.get("volumen")?,
        })
    }

    /// El valor que se guarda en la columna `al_salir`.
    pub(crate) fn al_salir(&self) -> &'static str {
        if self.pausar_al_salir {
            "pausar"
        } else {
            "registrar"
        }
    }
}

/// Lo que se rellena al crear o editar una plantilla.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FichaPlantilla {
    pub nombre: String,
    /// Vacío: es general.
    pub proyecto_id: Option<i64>,
    // `flatten` pone estos campos al mismo nivel que los de arriba en el JSON.
    #[serde(flatten)]
    pub opciones: Opciones,
}

/// Una plantilla guardada.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Plantilla {
    pub id: i64,
    /// De qué general es copia, si lo es.
    pub origen_id: Option<i64>,
    #[serde(flatten)]
    pub ficha: FichaPlantilla,
}

impl Plantilla {
    /// Lee una fila de `plantilla`. Las listas van aparte.
    fn de_fila(fila: &Row) -> rusqlite::Result<Self> {
        Ok(Self {
            id: fila.get("id")?,
            origen_id: fila.get("origen_id")?,
            ficha: FichaPlantilla {
                nombre: fila.get("nombre")?,
                proyecto_id: fila.get("proyecto_id")?,
                opciones: Opciones::de_fila(fila)?,
            },
        })
    }

    /// Lee sus aplicaciones y sus etiquetas, que están en otras tablas.
    fn completar(&mut self, conexion: &Connection) -> Resultado<()> {
        let opciones = &mut self.ficha.opciones;
        opciones.aplicaciones = APLICACIONES_DE_PLANTILLA.leer(conexion, self.id)?;
        opciones.etiquetas = ETIQUETAS_DE_PLANTILLA.leer(conexion, self.id)?;
        Ok(())
    }
}

impl Base {
    /// Todas las plantillas, generales y de proyectos, por orden alfabético. Las de un
    /// proyecto que está en la papelera no salen.
    pub fn plantillas(&self) -> Resultado<Vec<Plantilla>> {
        let mut consulta = self.conexion.prepare(
            "SELECT t.* FROM plantilla t LEFT JOIN proyecto p ON p.id = t.proyecto_id
             WHERE t.borrado_en IS NULL AND p.borrado_en IS NULL
             ORDER BY t.nombre COLLATE NOCASE, t.id",
        )?;
        let filas = consulta.query_map([], Plantilla::de_fila)?;
        let mut plantillas: Vec<Plantilla> = filas.collect::<Result<_, _>>()?;
        for plantilla in &mut plantillas {
            plantilla.completar(&self.conexion)?;
        }
        Ok(plantillas)
    }

    /// Crea una plantilla, o cambia la que se indique. Devuelve su número.
    ///
    /// Las sesiones ya hechas no cambian: cada una guardó su propia copia.
    pub fn guardar_plantilla(&mut self, id: Option<i64>, ficha: &FichaPlantilla) -> Resultado<i64> {
        let transaccion = self.conexion.transaction()?;
        let numero = escribir(&transaccion, id, ficha)?;
        transaccion.commit()?;
        Ok(numero)
    }

    /// Guarda una general y lleva a unos proyectos los cambios que se acaban de hacer. Al que
    /// no la tenga no se la da: eso solo se hace al asignársela, con `anadir_plantilla`.
    pub fn guardar_general(
        &mut self,
        id: Option<i64>,
        ficha: &FichaPlantilla,
        proyectos: &[i64],
    ) -> Resultado<i64> {
        if ficha.proyecto_id.is_some() {
            return Err(ErrorDatos::NoValido("Esa plantilla no es general."));
        }
        let transaccion = self.conexion.transaction()?;
        let antes = match id {
            Some(id) => Some(leer_una(&transaccion, id)?.ficha),
            None => None,
        };
        let general = escribir(&transaccion, id, ficha)?;
        let despues = leer_una(&transaccion, general)?.ficha;
        for proyecto in proyectos {
            let copia = copia_en(&transaccion, general, *proyecto)?;
            if let (Some(copia), Some(antes)) = (copia, &antes) {
                let mut suya = leer_una(&transaccion, copia)?.ficha;
                llevar_cambios(&mut suya, antes, &despues);
                escribir(&transaccion, Some(copia), &suya)?;
            }
        }
        transaccion.commit()?;
        Ok(general)
    }

    /// Da a un proyecto su copia de una general. Devuelve el número de la copia.
    pub fn anadir_plantilla(&mut self, proyecto: i64, general: i64) -> Resultado<i64> {
        let transaccion = self.conexion.transaction()?;
        if copia_en(&transaccion, general, proyecto)?.is_some() {
            return Err(ErrorDatos::NoValido("Ese proyecto ya tiene esa plantilla."));
        }
        let copia = copiar(&transaccion, general, proyecto)?;
        transaccion.commit()?;
        Ok(copia)
    }

    /// La plantilla de la próxima sesión. Solo vale si es del proyecto elegido y no se ha
    /// borrado.
    pub fn plantilla_actual(&self) -> Resultado<Option<i64>> {
        let plantilla = self
            .conexion
            .query_row(
                "SELECT t.id FROM ajuste a JOIN plantilla t ON t.id = a.valor
                 WHERE a.clave = ?1 AND t.borrado_en IS NULL AND t.proyecto_id = ?2",
                params![PLANTILLA_ACTUAL, self.proyecto_actual()?],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(plantilla)
    }

    /// Elige la plantilla de la próxima sesión, y con ella su proyecto, o ninguna.
    pub fn elegir_plantilla(&self, plantilla: Option<i64>) -> Resultado<()> {
        if let Some(numero) = plantilla {
            let proyecto: Option<i64> = self.conexion.query_row(
                "SELECT proyecto_id FROM plantilla WHERE id = ?1",
                [numero],
                |fila| fila.get(0),
            )?;
            let proyecto = proyecto.ok_or(ErrorDatos::NoValido(
                "Una plantilla general se usa desde un proyecto. Añádela antes a uno.",
            ))?;
            self.elegir_proyecto(proyecto)?;
        }
        self.recordar_plantilla(plantilla)
    }

    /// Deja elegida para la próxima sesión la plantilla con la que se acaba de empezar. Sin
    /// ninguna, o con una general, que no se puede elegir, sigue la que había.
    pub fn recordar_plantilla_usada(&self, plantilla: Option<i64>) -> Resultado<()> {
        let suya = self
            .plantillas()?
            .into_iter()
            .find(|una| Some(una.id) == plantilla && una.ficha.proyecto_id.is_some());
        match suya {
            Some(suya) => self.recordar_plantilla(Some(suya.id)),
            None => Ok(()),
        }
    }

    /// Apunta cuál está elegida, sin mirar de qué proyecto es.
    pub(crate) fn recordar_plantilla(&self, plantilla: Option<i64>) -> Resultado<()> {
        let valor = plantilla.map_or_else(String::new, |numero| numero.to_string());
        self.guardar_ajuste(PLANTILLA_ACTUAL, &valor)
    }

    /// La plantilla de un proyecto que corresponde a la elegida: ella misma, si es suya, o la
    /// copia de la misma general.
    pub(crate) fn misma_plantilla_en(&self, proyecto: i64) -> Resultado<Option<i64>> {
        let plantilla = self
            .conexion
            .query_row(
                "SELECT t.id FROM ajuste a
                 JOIN plantilla elegida ON elegida.id = a.valor
                 JOIN plantilla t ON t.id = elegida.id OR t.origen_id = elegida.origen_id
                 WHERE a.clave = ?1 AND t.proyecto_id = ?2 AND t.borrado_en IS NULL
                 ORDER BY t.id <> elegida.id LIMIT 1",
                params![PLANTILLA_ACTUAL, proyecto],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(plantilla)
    }
}

/// Lee una plantilla entera.
fn leer_una(conexion: &Connection, id: i64) -> Resultado<Plantilla> {
    let mut plantilla = conexion.query_row(
        "SELECT * FROM plantilla WHERE id = ?1",
        [id],
        Plantilla::de_fila,
    )?;
    plantilla.completar(conexion)?;
    Ok(plantilla)
}

/// Escribe una plantilla, nueva o la que se indique, con sus listas. Se usa dentro de una
/// transacción.
fn escribir(conexion: &Connection, id: Option<i64>, ficha: &FichaPlantilla) -> Resultado<i64> {
    let nombre = ficha.nombre.trim();
    if nombre.is_empty() {
        return Err(ErrorDatos::NoValido("La plantilla necesita un nombre."));
    }
    let opciones = &ficha.opciones;
    opciones.validar()?;

    // Con «?1» vacío, SQLite pone el siguiente número libre.
    let numero = conexion.query_row(
        "INSERT INTO plantilla (id, nombre, proyecto_id, al_salir, margen_salida_s,
               reanudar_al_volver, meta_minutos, meta_palabras, alarma_tiempo,
               alarma_palabras, sonido, volumen, sonido_palabras, meta_principal,
               interrumpir, palabras_por_hito, ofuscar, logros, sonido_logros)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17,
               ?18, ?19)
             ON CONFLICT (id) DO UPDATE SET nombre = excluded.nombre,
               proyecto_id = excluded.proyecto_id, al_salir = excluded.al_salir,
               margen_salida_s = excluded.margen_salida_s,
               reanudar_al_volver = excluded.reanudar_al_volver,
               meta_minutos = excluded.meta_minutos,
               meta_palabras = excluded.meta_palabras,
               alarma_tiempo = excluded.alarma_tiempo,
               alarma_palabras = excluded.alarma_palabras,
               sonido = excluded.sonido, volumen = excluded.volumen,
               sonido_palabras = excluded.sonido_palabras,
               meta_principal = excluded.meta_principal,
               interrumpir = excluded.interrumpir,
               palabras_por_hito = excluded.palabras_por_hito,
               ofuscar = excluded.ofuscar,
               logros = excluded.logros, sonido_logros = excluded.sonido_logros
             RETURNING id",
        params![
            id,
            nombre,
            ficha.proyecto_id,
            opciones.al_salir(),
            opciones.margen_salida_s,
            opciones.reanudar_al_volver,
            opciones.meta_minutos,
            opciones.meta_palabras,
            opciones.alarma_tiempo,
            opciones.alarma_palabras,
            opciones.sonido,
            opciones.volumen,
            opciones.sonido_palabras,
            opciones.meta_principal.texto(),
            opciones.interrumpir,
            opciones.palabras_por_hito,
            opciones.ofuscar,
            opciones.logros,
            opciones.sonido_logros
        ],
        |fila| fila.get(0),
    )?;
    APLICACIONES_DE_PLANTILLA.cambiar(conexion, numero, &opciones.aplicaciones)?;
    ETIQUETAS_DE_PLANTILLA.cambiar(conexion, numero, &opciones.etiquetas)?;
    ETIQUETAS_DE_PLANTILLA.quitar_ajenas(conexion, numero, ficha.proyecto_id)?;
    Ok(numero)
}

/// La copia que tiene un proyecto de una general, si no la ha quitado.
fn copia_en(conexion: &Connection, general: i64, proyecto: i64) -> Resultado<Option<i64>> {
    let copia = conexion
        .query_row(
            "SELECT id FROM plantilla
             WHERE origen_id = ?1 AND proyecto_id = ?2 AND borrado_en IS NULL LIMIT 1",
            [general, proyecto],
            |fila| fila.get(0),
        )
        .optional()?;
    Ok(copia)
}

/// Crea la copia de una general en un proyecto.
fn copiar(conexion: &Connection, general: i64, proyecto: i64) -> Resultado<i64> {
    let mut ficha = leer_una(conexion, general)?.ficha;
    if ficha.proyecto_id.is_some() {
        return Err(ErrorDatos::NoValido("Esa plantilla no es general."));
    }
    ficha.proyecto_id = Some(proyecto);
    let copia = escribir(conexion, None, &ficha)?;
    conexion.execute(
        "UPDATE plantilla SET origen_id = ?2 WHERE id = ?1",
        [copia, general],
    )?;
    Ok(copia)
}

/// Lleva a la copia de un proyecto lo que ha cambiado en la general, dato a dato. Lo que el
/// proyecto tenía a su manera se queda como estaba.
fn llevar_cambios(suya: &mut FichaPlantilla, antes: &FichaPlantilla, despues: &FichaPlantilla) {
    llevar(&mut suya.nombre, &antes.nombre, &despues.nombre);

    // Se sacan los campos por su nombre: si algún día se añade uno a `Opciones` y se olvida
    // aquí, el programa no compila.
    let Opciones {
        aplicaciones,
        etiquetas,
        pausar_al_salir,
        margen_salida_s,
        reanudar_al_volver,
        meta_minutos,
        meta_palabras,
        meta_principal,
        interrumpir,
        palabras_por_hito,
        ofuscar,
        logros,
        sonido_logros,
        alarma_tiempo,
        alarma_palabras,
        sonido,
        sonido_palabras,
        volumen,
    } = &mut suya.opciones;
    let (antes, despues) = (&antes.opciones, &despues.opciones);
    llevar(aplicaciones, &antes.aplicaciones, &despues.aplicaciones);
    llevar(
        pausar_al_salir,
        &antes.pausar_al_salir,
        &despues.pausar_al_salir,
    );
    llevar(
        margen_salida_s,
        &antes.margen_salida_s,
        &despues.margen_salida_s,
    );
    llevar(
        reanudar_al_volver,
        &antes.reanudar_al_volver,
        &despues.reanudar_al_volver,
    );
    llevar(meta_minutos, &antes.meta_minutos, &despues.meta_minutos);
    llevar(meta_palabras, &antes.meta_palabras, &despues.meta_palabras);
    llevar(
        meta_principal,
        &antes.meta_principal,
        &despues.meta_principal,
    );
    llevar(interrumpir, &antes.interrumpir, &despues.interrumpir);
    llevar(
        palabras_por_hito,
        &antes.palabras_por_hito,
        &despues.palabras_por_hito,
    );
    llevar(ofuscar, &antes.ofuscar, &despues.ofuscar);
    llevar(logros, &antes.logros, &despues.logros);
    llevar(sonido_logros, &antes.sonido_logros, &despues.sonido_logros);
    llevar(alarma_tiempo, &antes.alarma_tiempo, &despues.alarma_tiempo);
    llevar(
        alarma_palabras,
        &antes.alarma_palabras,
        &despues.alarma_palabras,
    );
    llevar(sonido, &antes.sonido, &despues.sonido);
    llevar(
        sonido_palabras,
        &antes.sonido_palabras,
        &despues.sonido_palabras,
    );
    llevar(volumen, &antes.volumen, &despues.volumen);

    // Las etiquetas, una a una: el proyecto puede tener además las suyas.
    let nueva = |id: &i64| !antes.etiquetas.contains(id);
    let quitada = |id: &i64| antes.etiquetas.contains(id) && !despues.etiquetas.contains(id);
    etiquetas.retain(|id| !quitada(id));
    etiquetas.extend(despues.etiquetas.iter().copied().filter(nueva));
}

/// Pone el valor nuevo solo si el suyo seguía siendo el de antes.
fn llevar<T: PartialEq + Clone>(suyo: &mut T, antes: &T, despues: &T) {
    if suyo == antes {
        *suyo = despues.clone();
    }
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::aplicaciones::Papel;
    use crate::base::pruebas::en_memoria;
    use crate::papelera::Tipo;
    use crate::proyectos::FichaProyecto;

    pub fn plantilla(nombre: &str, opciones: Opciones) -> FichaPlantilla {
        FichaPlantilla {
            nombre: nombre.into(),
            proyecto_id: None,
            opciones,
        }
    }

    fn proyecto(base: &mut Base, nombre: &str) -> i64 {
        let ficha = FichaProyecto {
            nombre: nombre.into(),
            color: "#1f6f5c".into(),
            palabras_iniciales: 0,
            etiquetas: vec![],
        };
        base.crear_proyecto(&ficha, 0).unwrap()
    }

    fn con_palabras(nombre: &str, palabras: i64) -> FichaPlantilla {
        plantilla(
            nombre,
            Opciones {
                meta_palabras: Some(palabras),
                ..Opciones::por_defecto(vec![])
            },
        )
    }

    /// La ficha de una plantilla, como está guardada.
    fn guardada(base: &Base, id: i64) -> FichaPlantilla {
        leer_una(&base.conexion, id).unwrap().ficha
    }

    #[test]
    fn la_elegida_sigue_en_otro_proyecto_solo_si_tambien_la_tiene() {
        let mut base = en_memoria();
        let novela = proyecto(&mut base, "Novela");
        let relatos = proyecto(&mut base, "Relatos");
        let diario = proyecto(&mut base, "Diario");
        let general = base
            .guardar_general(None, &con_palabras("Mañanas", 500), &[])
            .unwrap();
        let de_novela = base.anadir_plantilla(novela, general).unwrap();
        let de_relatos = base.anadir_plantilla(relatos, general).unwrap();
        assert!(base.anadir_plantilla(novela, general).is_err());
        // Una general no se usa directamente.
        assert!(base.elegir_plantilla(Some(general)).is_err());

        base.elegir_plantilla(Some(de_novela)).unwrap();
        assert_eq!(base.proyecto_actual().unwrap(), Some(novela));
        base.elegir_proyecto(relatos).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), Some(de_relatos));
        base.elegir_proyecto(relatos).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), Some(de_relatos));
        base.elegir_proyecto(diario).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), None);

        // Una creada solo para un proyecto no está en los demás.
        let mut suya = con_palabras("Diálogos", 200);
        suya.proyecto_id = Some(diario);
        let suya = base.guardar_plantilla(None, &suya).unwrap();
        base.elegir_plantilla(Some(suya)).unwrap();
        base.elegir_proyecto(novela).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), None);
    }

    #[test]
    fn cambiar_la_de_un_proyecto_no_toca_las_demas() {
        let mut base = en_memoria();
        let novela = proyecto(&mut base, "Novela");
        let relatos = proyecto(&mut base, "Relatos");
        let general = base
            .guardar_general(None, &con_palabras("Mañanas", 500), &[])
            .unwrap();
        let en_novela = base.anadir_plantilla(novela, general).unwrap();
        let en_relatos = base.anadir_plantilla(relatos, general).unwrap();
        let mut ficha = guardada(&base, en_novela);
        ficha.opciones.meta_palabras = Some(800);
        base.guardar_plantilla(Some(en_novela), &ficha).unwrap();
        assert_eq!(guardada(&base, en_novela).opciones.meta_palabras, Some(800));
        assert_eq!(
            guardada(&base, en_relatos).opciones.meta_palabras,
            Some(500)
        );
        assert_eq!(guardada(&base, general).opciones.meta_palabras, Some(500));
        // Sigue sabiendo de cuál salió.
        let suya = copia_en(&base.conexion, general, novela).unwrap();
        assert_eq!(suya, Some(en_novela));
    }

    #[test]
    fn los_cambios_de_una_general_llegan_solo_si_se_pide_y_respetan_lo_propio() {
        let mut base = en_memoria();
        let novela = proyecto(&mut base, "Novela");
        let relatos = proyecto(&mut base, "Relatos");
        let esquema = base.crear_etiqueta("esquema", None).unwrap();
        let suya = base.crear_etiqueta("borrador-1", Some(novela)).unwrap();
        let mut ficha = con_palabras("Mañanas", 500);
        let general = base
            .guardar_general(None, &ficha, &[novela, relatos])
            .unwrap();
        // Una general no llega a ningún proyecto hasta que se le asigna.
        assert_eq!(base.plantillas().unwrap().len(), 1);
        let en_novela = base.anadir_plantilla(novela, general).unwrap();
        let en_relatos = base.anadir_plantilla(relatos, general).unwrap();
        let mut de_novela = guardada(&base, en_novela);
        de_novela.opciones.meta_palabras = Some(800);
        de_novela.opciones.etiquetas = vec![suya];
        base.guardar_plantilla(Some(en_novela), &de_novela).unwrap();

        // Sin aplicarlos, los proyectos se quedan como estaban.
        ficha.opciones.meta_minutos = Some(30);
        base.guardar_general(Some(general), &ficha, &[]).unwrap();
        assert_eq!(guardada(&base, en_relatos).opciones.meta_minutos, None);

        // Aplicados: llega lo que se acaba de cambiar, y no lo de la vez anterior.
        ficha.nombre = "Tardes".into();
        ficha.opciones.meta_palabras = Some(600);
        ficha.opciones.etiquetas = vec![esquema];
        base.guardar_general(Some(general), &ficha, &[novela, relatos])
            .unwrap();
        let relatos = guardada(&base, en_relatos);
        assert_eq!(relatos.nombre, "Tardes");
        assert_eq!(relatos.opciones.meta_palabras, Some(600));
        assert_eq!(relatos.opciones.meta_minutos, None);
        assert_eq!(relatos.opciones.etiquetas, [esquema]);
        // La novela conserva sus 800 palabras y su etiqueta.
        let novela = guardada(&base, en_novela);
        assert_eq!(novela.nombre, "Tardes");
        assert_eq!(novela.opciones.meta_palabras, Some(800));
        let mut etiquetas = novela.opciones.etiquetas;
        etiquetas.sort_unstable();
        assert_eq!(etiquetas, [esquema, suya]);

        // Quitar una etiqueta de la general no quita la propia.
        ficha.opciones.etiquetas.clear();
        base.guardar_general(Some(general), &ficha, &[novela.proyecto_id.unwrap()])
            .unwrap();
        assert_eq!(guardada(&base, en_novela).opciones.etiquetas, [suya]);
    }

    #[test]
    fn van_y_vuelven_con_su_proyecto_y_sobreviven_a_la_general() {
        let mut base = en_memoria();
        let novela = proyecto(&mut base, "Novela");
        let general = base
            .guardar_general(None, &con_palabras("Mañanas", 500), &[])
            .unwrap();
        let copia = base.anadir_plantilla(novela, general).unwrap();
        base.borrar(Tipo::Proyecto, novela, 0).unwrap();
        assert_eq!(base.plantillas().unwrap().len(), 1);
        base.recuperar(Tipo::Proyecto, novela).unwrap();
        assert_eq!(base.plantillas().unwrap().len(), 2);

        // Quitada del proyecto, se puede volver a añadir.
        base.borrar(Tipo::Plantilla, copia, 0).unwrap();
        assert_eq!(
            base.papelera(5).unwrap()[0].proyecto.as_deref(),
            Some("Novela")
        );
        let otra = base.anadir_plantilla(novela, general).unwrap();

        // Al eliminar la general, la del proyecto se queda como propia.
        base.borrar(Tipo::Plantilla, general, 0).unwrap();
        base.vaciar_papelera().unwrap();
        let quedan = base.plantillas().unwrap();
        assert_eq!((quedan.len(), quedan[0].id), (1, otra));
        assert_eq!(quedan[0].origen_id, None);
    }

    #[test]
    fn se_guarda_se_cambia_y_se_lee_igual() {
        let mut base = en_memoria();
        let obsidian = base
            .anadir_aplicacion("Obsidian", "Obsidian.exe", Papel::Escritura)
            .unwrap();
        let etiqueta = base.crear_etiqueta("borrador", None).unwrap();
        let mut ficha = plantilla(
            "Mañanas",
            Opciones {
                etiquetas: vec![etiqueta],
                meta_minutos: Some(30),
                meta_palabras: Some(500),
                meta_principal: MetaPrincipal::Tiempo,
                interrumpir: true,
                palabras_por_hito: Some(0),
                ofuscar: true,
                sonido: Some("Alarm01".into()),
                ..Opciones::por_defecto(vec![obsidian])
            },
        );
        let numero = base.guardar_plantilla(None, &ficha).unwrap();
        assert_eq!(base.plantillas().unwrap()[0].ficha, ficha);

        ficha.opciones.pausar_al_salir = false;
        ficha.opciones.meta_principal = MetaPrincipal::Ninguna;
        ficha.opciones.sonido_logros = false;
        ficha.opciones.aplicaciones.clear();
        assert_eq!(
            base.guardar_plantilla(Some(numero), &ficha).unwrap(),
            numero
        );
        let guardadas = base.plantillas().unwrap();
        assert_eq!(guardadas.len(), 1);
        assert_eq!(guardadas[0].ficha, ficha);
    }

    #[test]
    fn no_acepta_numeros_sin_sentido() {
        let mut base = en_memoria();
        let normal = Opciones::por_defecto(vec![]);
        for opciones in [
            Opciones {
                meta_minutos: Some(0),
                ..normal.clone()
            },
            Opciones {
                margen_salida_s: -1,
                ..normal.clone()
            },
            Opciones {
                palabras_por_hito: Some(-1),
                ..normal.clone()
            },
            Opciones {
                volumen: 101,
                ..normal.clone()
            },
        ] {
            assert!(base
                .guardar_plantilla(None, &plantilla("Mala", opciones))
                .is_err());
        }
        assert!(base
            .guardar_plantilla(None, &plantilla(" ", normal))
            .is_err());
    }

    #[test]
    fn la_ultima_usada_se_olvida_al_borrarla() {
        let mut base = en_memoria();
        let mut ficha = plantilla("Tardes", Opciones::por_defecto(vec![]));
        ficha.proyecto_id = Some(proyecto(&mut base, "Novela"));
        let numero = base.guardar_plantilla(None, &ficha).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), None);
        base.elegir_plantilla(Some(numero)).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), Some(numero));
        base.borrar(Tipo::Plantilla, numero, 0).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), None);
        base.recuperar(Tipo::Plantilla, numero).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), Some(numero));
    }
}
