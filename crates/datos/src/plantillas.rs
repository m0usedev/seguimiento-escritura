//! Las plantillas: configuraciones guardadas para empezar una sesión con un clic.

use nucleo::{AlSalir, Condiciones, Metas};
use rusqlite::{params, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

use crate::etiquetas::{APLICACIONES_DE_PLANTILLA, ETIQUETAS_DE_PLANTILLA};
use crate::{Base, ErrorDatos, Resultado};

/// La última plantilla usada.
const PLANTILLA_ACTUAL: &str = "plantilla_actual";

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
        let mut consulta = self
            .conexion
            .prepare("SELECT * FROM plantilla ORDER BY nombre COLLATE NOCASE, id")?;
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
               alarma_palabras, sonido, volumen, sonido_palabras)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT (id) DO UPDATE SET nombre = excluded.nombre,
               proyecto_id = excluded.proyecto_id, al_salir = excluded.al_salir,
               margen_salida_s = excluded.margen_salida_s,
               reanudar_al_volver = excluded.reanudar_al_volver,
               meta_minutos = excluded.meta_minutos,
               meta_palabras = excluded.meta_palabras,
               alarma_tiempo = excluded.alarma_tiempo,
               alarma_palabras = excluded.alarma_palabras,
               sonido = excluded.sonido, volumen = excluded.volumen,
               sonido_palabras = excluded.sonido_palabras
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
                opciones.sonido_palabras
            ],
            |fila| fila.get(0),
        )?;
        APLICACIONES_DE_PLANTILLA.cambiar(&transaccion, numero, &opciones.aplicaciones)?;
        ETIQUETAS_DE_PLANTILLA.cambiar(&transaccion, numero, &opciones.etiquetas)?;
        transaccion.commit()?;
        Ok(numero)
    }

    /// Borra una plantilla. Las sesiones hechas con ella se conservan.
    pub fn borrar_plantilla(&self, id: i64) -> Resultado<()> {
        self.conexion
            .execute("DELETE FROM plantilla WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Número de la última plantilla usada, si todavía existe.
    pub fn plantilla_actual(&self) -> Resultado<Option<i64>> {
        let plantilla = self
            .conexion
            .query_row(
                "SELECT p.id FROM ajuste a JOIN plantilla p ON p.id = a.valor
                 WHERE a.clave = ?1",
                [PLANTILLA_ACTUAL],
                |fila| fila.get(0),
            )
            .optional()?;
        Ok(plantilla)
    }

    /// Recuerda la plantilla elegida, o que no se usa ninguna.
    pub fn elegir_plantilla(&self, plantilla: Option<i64>) -> Resultado<()> {
        let valor = plantilla.map_or_else(String::new, |numero| numero.to_string());
        self.guardar_ajuste(PLANTILLA_ACTUAL, &valor)
    }
}

#[cfg(test)]
pub(crate) mod pruebas {
    use super::*;
    use crate::aplicaciones::Papel;
    use crate::base::pruebas::en_memoria;

    pub fn plantilla(nombre: &str, opciones: Opciones) -> FichaPlantilla {
        FichaPlantilla {
            nombre: nombre.into(),
            proyecto_id: None,
            opciones,
        }
    }

    #[test]
    fn se_guarda_se_cambia_y_se_lee_igual() {
        let mut base = en_memoria();
        let obsidian = base
            .anadir_aplicacion("Obsidian", "Obsidian.exe", Papel::Escritura)
            .unwrap();
        let etiqueta = base.crear_etiqueta("borrador").unwrap();
        let mut ficha = plantilla(
            "Mañanas",
            Opciones {
                etiquetas: vec![etiqueta],
                meta_minutos: Some(30),
                meta_palabras: Some(500),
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
        base.borrar_plantilla(numero).unwrap();
        assert_eq!(base.plantilla_actual().unwrap(), None);
    }
}
