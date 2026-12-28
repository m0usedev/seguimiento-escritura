//! Las plantillas: configuraciones guardadas para empezar una sesión con un clic.

use nucleo::{AlSalir, Condiciones, Meta, Metas};
use rusqlite::{params, OptionalExtension, Row};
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
}

impl MetaPrincipal {
    /// El nombre con el que se guarda.
    pub(crate) fn texto(self) -> &'static str {
        match self {
            Self::Palabras => "palabras",
            Self::Tiempo => "tiempo",
        }
    }

    /// La que está en la columna `meta_principal`, que solo admite esos dos valores.
    pub(crate) fn de_fila(fila: &Row) -> rusqlite::Result<Self> {
        let guardada: String = fila.get("meta_principal")?;
        Ok(if guardada == "tiempo" {
            Self::Tiempo
        } else {
            Self::Palabras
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
                MetaPrincipal::Palabras => Meta::Palabras,
                MetaPrincipal::Tiempo => Meta::Tiempo,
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
    /// Vacío: usa el último proyecto.
    pub proyecto_id: Option<i64>,
    // `flatten` pone estos campos al mismo nivel que los de arriba en el JSON.
    #[serde(flatten)]
    pub opciones: Opciones,
}

/// Una plantilla guardada.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Plantilla {
    pub id: i64,
    #[serde(flatten)]
    pub ficha: FichaPlantilla,
}

impl Base {
    /// Todas las plantillas, por orden alfabético.
    pub fn plantillas(&self) -> Resultado<Vec<Plantilla>> {
        let mut consulta = self.conexion.prepare(
            "SELECT * FROM plantilla WHERE borrado_en IS NULL ORDER BY nombre COLLATE NOCASE, id",
        )?;
        let filas = consulta.query_map([], |fila| {
            Ok(Plantilla {
                id: fila.get("id")?,
                ficha: FichaPlantilla {
                    nombre: fila.get("nombre")?,
                    proyecto_id: fila.get("proyecto_id")?,
                    opciones: Opciones::de_fila(fila)?,
                },
            })
        })?;
        let mut plantillas: Vec<Plantilla> = filas.collect::<Result<_, _>>()?;
        for plantilla in &mut plantillas {
            let opciones = &mut plantilla.ficha.opciones;
            opciones.aplicaciones = APLICACIONES_DE_PLANTILLA.leer(&self.conexion, plantilla.id)?;
            opciones.etiquetas = ETIQUETAS_DE_PLANTILLA.leer(&self.conexion, plantilla.id)?;
        }
        Ok(plantillas)
    }

    /// Crea una plantilla, o cambia la que se indique. Devuelve su número.
    ///
    /// Las sesiones ya hechas no cambian: cada una guardó su propia copia.
    pub fn guardar_plantilla(&mut self, id: Option<i64>, ficha: &FichaPlantilla) -> Resultado<i64> {
        let nombre = ficha.nombre.trim();
        if nombre.is_empty() {
            return Err(ErrorDatos::NoValido("La plantilla necesita un nombre."));
        }
        let opciones = &ficha.opciones;
        opciones.validar()?;

        let transaccion = self.conexion.transaction()?;
        // Con «?1» vacío, SQLite pone el siguiente número libre.
        let numero = transaccion.query_row(
            "INSERT INTO plantilla (id, nombre, proyecto_id, al_salir, margen_salida_s,
               reanudar_al_volver, meta_minutos, meta_palabras, alarma_tiempo,
               alarma_palabras, sonido, volumen, sonido_palabras, meta_principal,
               interrumpir, palabras_por_hito, ofuscar)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)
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
               ofuscar = excluded.ofuscar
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
                opciones.ofuscar
            ],
            |fila| fila.get(0),
        )?;
        APLICACIONES_DE_PLANTILLA.cambiar(&transaccion, numero, &opciones.aplicaciones)?;
        ETIQUETAS_DE_PLANTILLA.cambiar(&transaccion, numero, &opciones.etiquetas)?;
        ETIQUETAS_DE_PLANTILLA.quitar_ajenas(&transaccion, numero, ficha.proyecto_id)?;
        transaccion.commit()?;
        Ok(numero)
    }

    /// Número de la última plantilla usada, si no se ha borrado.
    pub fn plantilla_actual(&self) -> Resultado<Option<i64>> {
        let plantilla = self
            .conexion
            .query_row(
                "SELECT p.id FROM ajuste a JOIN plantilla p ON p.id = a.valor
                 WHERE a.clave = ?1 AND p.borrado_en IS NULL",
                [PLANTILLA_ACTUAL],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(plantilla)
    }

    /// El proyecto propio de una plantilla. Vacío si usa el último, o si el suyo está
    /// archivado o en la papelera.
    pub fn proyecto_de_plantilla(&self, plantilla: i64) -> Resultado<Option<i64>> {
        let proyecto = self
            .conexion
            .query_row(
                "SELECT p.id FROM plantilla t JOIN proyecto p ON p.id = t.proyecto_id
                 WHERE t.id = ?1 AND p.archivado = 0 AND p.borrado_en IS NULL",
                [plantilla],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(proyecto)
    }

    /// Recuerda la plantilla elegida, o que no se usa ninguna.
    ///
    /// Si tiene proyecto propio, lo elige también. Después se puede elegir otro, y entonces
    /// vale ese.
    pub fn elegir_plantilla(&self, plantilla: Option<i64>) -> Resultado<()> {
        if let Some(numero) = plantilla {
            if let Some(proyecto) = self.proyecto_de_plantilla(numero)? {
                self.elegir_proyecto(proyecto)?;
            }
        }
        let valor = plantilla.map_or_else(String::new, |numero| numero.to_string());
        self.guardar_ajuste(PLANTILLA_ACTUAL, &valor)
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

    #[test]
    fn elegir_una_plantilla_elige_su_proyecto_y_despues_se_puede_cambiar() {
        let mut base = en_memoria();
        let ficha = |nombre: &str| FichaProyecto {
            nombre: nombre.into(),
            color: "#1f6f5c".into(),
            palabras_iniciales: 0,
            etiquetas: vec![],
        };
        let novela = base.crear_proyecto(&ficha("Novela"), 0).unwrap();
        let relatos = base.crear_proyecto(&ficha("Relatos"), 0).unwrap();
        let mut con_proyecto = plantilla("Mañanas", Opciones::por_defecto(vec![]));
        con_proyecto.proyecto_id = Some(novela);
        let mananas = base.guardar_plantilla(None, &con_proyecto).unwrap();
        let libre = plantilla("Libre", Opciones::por_defecto(vec![]));
        let libre = base.guardar_plantilla(None, &libre).unwrap();

        base.elegir_plantilla(Some(mananas)).unwrap();
        assert_eq!(base.proyecto_actual().unwrap(), Some(novela));
        base.elegir_proyecto(relatos).unwrap();
        assert_eq!(base.proyecto_actual().unwrap(), Some(relatos));

        // Una sin proyecto propio deja el que hubiera, y una con el suyo archivado, también.
        base.elegir_plantilla(Some(libre)).unwrap();
        assert_eq!(base.proyecto_actual().unwrap(), Some(relatos));
        base.archivar_proyecto(novela, true).unwrap();
        base.elegir_plantilla(Some(mananas)).unwrap();
        assert_eq!(base.proyecto_actual().unwrap(), Some(relatos));
        assert_eq!(base.proyecto_de_plantilla(mananas).unwrap(), None);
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
        let ficha = plantilla("Tardes", Opciones::por_defecto(vec![]));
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
