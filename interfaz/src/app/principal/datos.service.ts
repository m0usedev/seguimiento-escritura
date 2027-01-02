import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Logro, Rachas } from '../logros/tipos';
import { open } from '@tauri-apps/plugin-dialog';
import { MetaPrincipal } from '../nucleo.service';
import {
  Compartida,
  DatoElegido,
  DiaDeObjetivo,
  FichaObjetivo,
  MesDeObjetivo,
  Objetivo,
  Situacion,
  Vuelta,
} from '../objetivos/tipos';

/** Coincide con `Proyecto` en `crates/datos/src/proyectos.rs`. */
export interface Proyecto {
  id: number;
  nombre: string;
  color: string;
  archivado: boolean;
  palabras_iniciales: number;
  total: number;
  etiquetas: number[];
}

/** Lo que se rellena al crear o editar un proyecto. */
export interface FichaProyecto {
  nombre: string;
  color: string;
  palabras_iniciales: number;
  etiquetas: number[];
}

export interface Etiqueta {
  id: number;
  nombre: string;
  /** El único proyecto en el que sale. Vacío si es general. */
  proyecto_id: number | null;
}

/** Lo que se elige al empezar. Coincide con `Opciones` en `crates/datos/src/plantillas.rs`. */
export interface Opciones {
  aplicaciones: number[];
  etiquetas: number[];
  pausar_al_salir: boolean;
  margen_salida_s: number;
  reanudar_al_volver: boolean;
  meta_minutos: number | null;
  meta_palabras: number | null;
  /** La que da la sesión por cumplida. Si está sin rellenar, manda la otra, salvo con «ninguna». */
  meta_principal: MetaPrincipal;
  /** Si al cumplirla se para el tiempo y el widget pasa delante. */
  interrumpir: boolean;
  /** Vacío: lo que digan los ajustes. Con 0 no hay hitos. */
  palabras_por_hito: number | null;
  /** Si empieza con los datos de la sesión desenfocados. */
  ofuscar: boolean;
  /** Si los hitos, los objetivos y las otras metas salen en pantalla. Se guardan siempre. */
  logros: boolean;
  sonido_logros: boolean;
  alarma_tiempo: boolean;
  alarma_palabras: boolean;
  /** El de la meta de tiempo. */
  sonido: string | null;
  sonido_palabras: string | null;
  volumen: number;
}

/** Lo que se rellena al crear o editar una plantilla. */
export interface FichaPlantilla extends Opciones {
  nombre: string;
  /** Vacío si es general. */
  proyecto_id: number | null;
}

export interface Plantilla extends FichaPlantilla {
  id: number;
  /** De qué general es copia, si lo es. */
  origen_id: number | null;
}

/** Un sonido de Windows. */
export interface Sonido {
  archivo: string;
  nombre: string;
}

/**
 * Un dato que se apunta a mano en cada sesión de un proyecto, como las páginas. Coincide con
 * `Campo` en `crates/datos/src/campos.rs`.
 */
export interface Campo {
  id: number;
  proyecto_id: number;
  nombre: string;
  /** Las etiquetas con las que sale. Sin ninguna, sale siempre. */
  etiquetas: number[];
  /** Cada sesión cuenta una vez, aunque tenga varias de sus etiquetas. */
  total: number;
  por_etiqueta: { nombre: string; total: number }[];
  /** Lo de las sesiones que no tienen ninguna de esas etiquetas. */
  resto: number;
}

/** Lo que se rellena al crear o editar un campo. */
export interface FichaCampo {
  nombre: string;
  etiquetas: number[];
}

/** Lo apuntado en una sesión en uno de sus campos. */
export interface Valor {
  campo: number;
  valor: number;
}

/** Lo que se rellena en el resumen. */
export interface Cierre {
  nota: string;
  etiquetas: number[];
  /** Total del proyecto según el editor. Vacío si no se corrige. */
  total: number | null;
  /** Los campos propios que se han rellenado. */
  campos: Valor[];
}

/** Una sesión con sus totales. Coincide con `FichaSesion` en `historial.rs`. */
export interface FichaSesion {
  id: number;
  proyecto_id: number;
  proyecto: string;
  color: string;
  plantilla: string | null;
  inicio: number;
  fin: number;
  trabajado_s: number;
  pausa_s: number;
  salidas: number;
  escritas: number;
  borradas: number;
  modificadas: number;
  pegadas: number;
  ajuste: number;
  avance: number;
  meta_minutos: number | null;
  meta_palabras: number | null;
  meta_principal: MetaPrincipal;
  meta_tiempo_en: number | null;
  meta_palabras_en: number | null;
  nota: string | null;
  etiquetas: number[];
  campos: Valor[];
}

export type OrigenPausa = 'manual' | 'salida' | 'inactividad' | 'suspension' | 'cierre';

/** Lo que ha durado un programa, por separado con el tiempo corriendo y en pausa. */
export interface TiempoPorPrograma {
  nombre: string;
  trabajando: boolean;
  segundos: number;
}

/** Un trozo de la línea de tiempo de una sesión. */
export interface BloqueDeSesion {
  inicio: number;
  fin: number;
  /** Si el tiempo corría. */
  trabajando: boolean;
  nombre: string;
}

/** Las pausas, los programas, el reparto del tiempo y las palabras por aplicación de una sesión. */
export interface DetalleSesion {
  pausas: { inicio: number; fin: number | null; origen: OrigenPausa; motivo: string | null }[];
  salidas: { inicio: number; fin: number | null; programa: string | null }[];
  /** La sesión de principio a fin, en orden y sin huecos. */
  bloques: BloqueDeSesion[];
  reparto: TiempoPorPrograma[];
  aplicaciones: { aplicacion: string | null; avance: number }[];
  /** Lo que llevaba el proyecto al acabar la sesión. */
  total: number;
}

/** De qué se quieren los logros. Coincide con `DeLogros` en `crates/datos/src/logros.rs`. */
export type DeLogros = { tipo: 'sesion' | 'objetivo'; id: number } | { tipo: 'dia'; id: string };

export type Papel = 'escritura' | 'apoyo';

/** Un programa abierto que se puede añadir. */
export interface ProgramaAbierto {
  nombre: string;
  ejecutable: string;
}

/** Una aplicación configurada. */
export interface Aplicacion extends ProgramaAbierto {
  id: number;
  papel: Papel;
}

export type TipoBorrado = 'sesion' | 'plantilla' | 'etiqueta' | 'campo' | 'objetivo' | 'proyecto';

/** Algo que está en la papelera. Coincide con `Borrado` en `crates/datos/src/papelera.rs`. */
export interface Borrado {
  tipo: TipoBorrado;
  id: number;
  /** El suyo o, en una sesión, el de su proyecto. */
  nombre: string;
  color: string | null;
  /** De qué proyecto es, si lo es solo de uno. */
  proyecto: string | null;
  borrado_en: number;
  caduca_en: number;
  /** Cuándo empezó, si es una sesión. */
  inicio: number | null;
  /** Lo que volvería al recuperarlo. */
  palabras: number | null;
  sesiones: number | null;
}

/** Dónde están las copias y cómo fue la última. */
export interface VistaCopias {
  carpeta: string;
  ultima: string | null;
  fallo: string | null;
}

/** En qué parte del monitor aparece el widget. Coincide con `Cuadro` en Rust. */
export type Cuadro =
  | 'arriba_izquierda'
  | 'arriba'
  | 'arriba_derecha'
  | 'izquierda'
  | 'centro'
  | 'derecha'
  | 'abajo_izquierda'
  | 'abajo'
  | 'abajo_derecha'
  | 'donde_lo_deje';

/** Un monitor conectado, en píxeles y colocado como en Windows. */
export interface Monitor {
  id: string;
  principal: boolean;
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface LugarWidget {
  cuadro: Cuadro;
  /** El elegido, aunque no esté conectado. Vacío: el principal. */
  monitor: string | null;
  monitores: Monitor[];
}

/** Peticiones de la ventana principal. Cada una es una orden de `src-tauri/src/ordenes`. */
@Injectable({ providedIn: 'root' })
export class DatosService {
  proyectos(): Promise<Proyecto[]> {
    return invoke('listar_proyectos');
  }

  crearProyecto(ficha: FichaProyecto, plantillas: number[]): Promise<void> {
    return invoke('crear_proyecto', { ficha, plantillas });
  }

  editarProyecto(id: number, ficha: FichaProyecto): Promise<void> {
    return invoke('editar_proyecto', { id, ficha });
  }

  archivarProyecto(id: number, archivado: boolean): Promise<void> {
    return invoke('archivar_proyecto', { id, archivado });
  }

  /** Suma palabras en un día, o las resta si el número es negativo. */
  anadirAMano(proyecto: number, dia: string, palabras: number): Promise<void> {
    return invoke('anadir_a_mano', { proyecto, dia, palabras });
  }

  /** Los campos propios de todos los proyectos. */
  campos(): Promise<Campo[]> {
    return invoke('listar_campos');
  }

  crearCampo(proyecto: number, ficha: FichaCampo): Promise<void> {
    return invoke('crear_campo', { proyecto, ficha });
  }

  editarCampo(id: number, ficha: FichaCampo): Promise<void> {
    return invoke('editar_campo', { id, ficha });
  }

  // --- Objetivos ---

  /** Los objetivos en los que cuenta una sesión. */
  objetivosDeSesion(sesion: number): Promise<Objetivo[]> {
    return invoke('objetivos_de_sesion', { sesion });
  }

  /** Empieza una sesión con lo que queda hoy de un objetivo. */
  iniciarObjetivo(id: number): Promise<void> {
    return invoke('iniciar_objetivo', { id });
  }

  objetivos(): Promise<Objetivo[]> {
    return invoke('listar_objetivos');
  }

  /** Cómo quedaría un objetivo con lo rellenado. `id` es el que se está editando. */
  probarObjetivo(id: number | null, ficha: FichaObjetivo): Promise<Situacion> {
    return invoke('probar_objetivo', { id, ficha });
  }

  guardarObjetivo(id: number | null, ficha: FichaObjetivo): Promise<void> {
    return invoke('guardar_objetivo', { id, ficha });
  }

  archivarObjetivo(id: number, archivado: boolean): Promise<void> {
    return invoke('archivar_objetivo', { id, archivado });
  }

  /** Elige qué datos de un objetivo enseña el widget, en ese orden. */
  elegirDatosDelWidget(id: number, datos: DatoElegido[]): Promise<void> {
    return invoke('elegir_datos_del_widget', { id, datos });
  }

  /** Deja un objetivo sin plazos, para seguir después de que se agoten. */
  quitarPlazos(id: number): Promise<void> {
    return invoke('quitar_plazos', { id });
  }

  /** Los días del mes de esa fecha. */
  calendarioObjetivo(id: number, mes: string): Promise<DiaDeObjetivo[]> {
    return invoke('calendario_objetivo', { id, mes });
  }

  /** Los días de ese mes en todos los objetivos en marcha. */
  calendarioDeTodos(mes: string): Promise<MesDeObjetivo[]> {
    return invoke('calendario_de_todos', { mes });
  }

  /**
   * Cambia un día por otro en un objetivo o, sin indicar cuál, en todos. Como los dos siguientes,
   * devuelve lo que había antes, para `deshacerDias`.
   */
  moverDia(objetivo: number | null, uno: string, otro: string): Promise<Vuelta> {
    return invoke('mover_dia', { objetivo, uno, otro });
  }

  /** Lleva un objetivo de un día a otro. Si ya estaba allí, se suman. */
  moverObjetivo(objetivo: number, uno: string, otro: string): Promise<Vuelta> {
    return invoke('mover_objetivo', { objetivo, uno, otro });
  }

  /** Quita un objetivo de un día, con lo que se haya hecho en él. */
  quitarDelDia(objetivo: number, dia: string): Promise<Vuelta> {
    return invoke('quitar_del_dia', { objetivo, dia });
  }

  /** Devuelve a un día lo que se había quitado de él o llevado a otro, que se queda sin ello. */
  devolverAlDia(objetivo: number, dia: string): Promise<Vuelta> {
    return invoke('devolver_al_dia', { objetivo, dia });
  }

  deshacerDias(vuelta: Vuelta): Promise<void> {
    return invoke('deshacer_dias', { vuelta });
  }

  /** Marca unos días como libres, o deja de marcarlos. Sin objetivo, para todos. */
  marcarLibres(
    objetivo: number | null,
    desde: string,
    hasta: string,
    libre: boolean,
  ): Promise<void> {
    return invoke('marcar_libres', { objetivo, desde, hasta, libre });
  }

  /** Las sesiones que pasan de un periodo a otro. Vacío: de todos los objetivos o sesiones. */
  compartidas(objetivo: number | null, sesion: number | null): Promise<Compartida[]> {
    return invoke('listar_compartidas', { objetivo, sesion });
  }

  /** Hace que una de ellas cuente también en el segundo periodo, o que deje de contar. */
  marcarCompartida(compartida: Compartida, cuenta: boolean): Promise<void> {
    const { objetivo, sesion, dia } = compartida;
    return invoke('marcar_compartida', { objetivo, sesion, dia, cuenta });
  }

  /** Avisa cada vez que se guarda lo escrito. Devuelve cómo dejar de escuchar. */
  alGuardar(accion: () => void): Promise<() => void> {
    return listen('guardado', accion);
  }

  /** Inicia una sesión con lo que se ha rellenado a mano. */
  iniciarAMano(proyecto: number, opciones: Opciones): Promise<void> {
    return invoke('iniciar_a_mano', { proyecto, opciones });
  }

  /** Finaliza una sesión interrumpida a la hora indicada. */
  confirmarFin(fin: number): Promise<void> {
    return invoke('confirmar_fin', { fin });
  }

  /** Añade a la sesión recién finalizada lo rellenado en el resumen, y lo cierra. */
  cerrarResumen(cierre: Cierre): Promise<void> {
    return invoke('cerrar_resumen', { cierre });
  }

  /** Anota por qué se ha hecho la última pausa. */
  anotarMotivo(motivo: string): Promise<void> {
    return invoke('anotar_motivo', { motivo });
  }

  ficha(id: number): Promise<FichaSesion> {
    return invoke('consultar_ficha', { id });
  }

  detalle(id: number): Promise<DetalleSesion> {
    return invoke('consultar_detalle', { id });
  }

  /** Los logros de una sesión, de un objetivo o de un día, del primero al último. */
  logros(de: DeLogros): Promise<Logro[]> {
    return invoke('listar_logros', { de });
  }

  /** Las rachas de hoy o, con una sesión, las de su día. */
  rachas(sesion: number | null = null): Promise<Rachas> {
    return invoke('consultar_rachas', { sesion });
  }

  historial(): Promise<FichaSesion[]> {
    return invoke('listar_historial');
  }

  /** Corrige una sesión finalizada. El total es el que marcaba el editor al acabarla. */
  editarSesion(id: number, proyecto: number, cierre: Cierre): Promise<void> {
    return invoke('editar_sesion', { id, proyecto, cierre });
  }

  papelera(): Promise<Borrado[]> {
    return invoke('listar_papelera');
  }

  /** Manda algo a la papelera. */
  borrar(tipo: TipoBorrado, id: number): Promise<void> {
    return invoke('borrar', { tipo, id });
  }

  /** Lo saca de la papelera y lo deja como estaba. */
  recuperar(tipo: TipoBorrado, id: number): Promise<void> {
    return invoke('recuperar', { tipo, id });
  }

  /** Elimina para siempre algo que está en la papelera. */
  eliminar(tipo: TipoBorrado, id: number): Promise<void> {
    return invoke('eliminar', { tipo, id });
  }

  vaciarPapelera(): Promise<void> {
    return invoke('vaciar_papelera');
  }

  plantillas(): Promise<Plantilla[]> {
    return invoke('listar_plantillas');
  }

  /** Crea la plantilla de un proyecto o, si se indica cuál, guarda sus cambios. */
  guardarPlantilla(id: number | null, ficha: FichaPlantilla): Promise<void> {
    return invoke('guardar_plantilla', { id, ficha });
  }

  /**
   * Crea una plantilla general o guarda sus cambios, y los lleva a esos proyectos si ya la
   * tenían. Lo que cada uno tenga a su manera se respeta.
   */
  guardarGeneral(id: number | null, ficha: FichaPlantilla, proyectos: number[]): Promise<void> {
    return invoke('guardar_general', { id, ficha, proyectos });
  }

  /** Da a un proyecto su copia de una plantilla general. */
  anadirPlantilla(proyecto: number, general: number): Promise<void> {
    return invoke('anadir_plantilla', { proyecto, general });
  }

  /** Elige la plantilla de la próxima sesión, o ninguna. */
  elegirPlantilla(id: number | null): Promise<void> {
    return invoke('elegir_plantilla', { id });
  }

  sonidos(): Promise<Sonido[]> {
    return invoke('listar_sonidos');
  }

  probarSonido(sonido: string | null, volumen: number): Promise<void> {
    return invoke('probar_sonido', { sonido, volumen });
  }

  etiquetas(): Promise<Etiqueta[]> {
    return invoke('listar_etiquetas');
  }

  /** Crea una etiqueta y devuelve su número. Sin proyecto es general. */
  crearEtiqueta(nombre: string, proyecto: number | null): Promise<number> {
    return invoke('crear_etiqueta', { nombre, proyecto });
  }

  editarEtiqueta(id: number, nombre: string, proyecto: number | null): Promise<void> {
    return invoke('editar_etiqueta', { id, nombre, proyecto });
  }

  /** Si se guarda a qué programa se sale. */
  guardaProgramas(): Promise<boolean> {
    return invoke('consultar_guardar_programas');
  }

  cambiarGuardarProgramas(guardar: boolean): Promise<void> {
    return invoke('cambiar_guardar_programas', { guardar });
  }

  /** Si de los navegadores se guarda en qué web se está. */
  guardaWebs(): Promise<boolean> {
    return invoke('consultar_guardar_webs');
  }

  cambiarGuardarWebs(guardar: boolean): Promise<void> {
    return invoke('cambiar_guardar_webs', { guardar });
  }

  // --- Widget y arranque ---

  lugarWidget(): Promise<LugarWidget> {
    return invoke('consultar_lugar_widget');
  }

  /** Elige dónde aparece el widget y lo lleva allí. */
  elegirLugarWidget(cuadro: Cuadro, monitor: string | null): Promise<void> {
    return invoke('elegir_lugar_widget', { cuadro, monitor });
  }

  /** Avisa cuando hay otros monitores. Devuelve cómo dejar de escuchar. */
  alCambiarMonitores(accion: () => void): Promise<() => void> {
    return listen('monitores', accion);
  }

  arrancaConWindows(): Promise<boolean> {
    return invoke('consultar_arranque');
  }

  cambiarArranque(arrancar: boolean): Promise<void> {
    return invoke('cambiar_arranque', { arrancar });
  }

  aplicaciones(): Promise<Aplicacion[]> {
    return invoke('listar_aplicaciones');
  }

  programasAbiertos(): Promise<ProgramaAbierto[]> {
    return invoke('listar_programas_abiertos');
  }

  anadirAplicacion(programa: ProgramaAbierto, papel: Papel): Promise<void> {
    const { nombre, ejecutable } = programa;
    return invoke('anadir_aplicacion', { nombre, ejecutable, papel });
  }

  cambiarPapel(id: number, papel: Papel): Promise<void> {
    return invoke('cambiar_papel', { id, papel });
  }

  quitarAplicacion(id: number): Promise<void> {
    return invoke('quitar_aplicacion', { id });
  }

  copias(): Promise<VistaCopias> {
    return invoke('consultar_copias');
  }

  copiarAhora(): Promise<void> {
    return invoke('copiar_ahora');
  }

  cambiarCarpetaCopias(carpeta: string): Promise<void> {
    return invoke('cambiar_carpeta_copias', { carpeta });
  }

  /** Abre el selector de carpetas de Windows. `null` si se cancela. */
  elegirCarpeta(inicial: string): Promise<string | null> {
    return open({ directory: true, defaultPath: inicial });
  }
}
