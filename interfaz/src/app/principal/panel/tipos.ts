import { FichaSesion } from '../datos.service';

/** Qué sesiones cuentan. Coincide con `Filtros` en `crates/datos/src/panel.rs`. */
export interface Filtros {
  proyecto: number | null;
  plantilla: number | null;
  /** Basta con que la sesión tenga una. */
  etiquetas: number[];
}

export const SIN_FILTROS: Filtros = { proyecto: null, plantilla: null, etiquetas: [] };

export type MedidaDeDia = 'escritas' | 'avance' | 'tiempo' | 'sesiones' | 'metas' | 'objetivo';
export type Combinacion = 'media' | 'mas_baja' | 'mas_alta';
export type Vista = 'semana' | 'mes' | 'anio';

/** Desde dónde empieza cada nivel, del 1 al 4. */
export type Umbrales = [number, number, number, number];

/** Un dato que se puede enseñar de unos días. Coincide con `Dato` en `crates/datos/src/totales.rs`. */
export type Dato =
  | 'escritas'
  | 'avance'
  | 'tiempo'
  | 'dias_escritos'
  | 'media'
  | 'mejor'
  | 'por_hora'
  | 'sesiones'
  | 'metas'
  | 'proyectos'
  | 'etiquetas'
  | 'plantillas'
  | 'campo';

export interface DatoDeTramo {
  dato: Dato;
  /** Cuál, si es un campo propio. */
  campo: number | null;
}

/** Lo hecho en un proyecto, con una etiqueta o con una plantilla. */
export interface Parte {
  nombre: string;
  escritas: number;
  segundos: number;
}

/** Los datos de unos días. Las listas que no se han elegido van vacías. */
export interface Totales {
  total: CifrasDeDia;
  dias_escritos: number;
  /** De qué son la media y el mejor día. El tiempo, en minutos. */
  medida: MedidaDeDia;
  media: number | null;
  mejor: { dia: string; valor: number } | null;
  por_hora: number | null;
  proyectos: Parte[];
  etiquetas: Parte[];
  plantillas: Parte[];
  campos: { campo: number; nombre: string; proyecto: string; suma: number }[];
}

export interface MedidaElegida {
  medida: MedidaDeDia;
  /** Cuál, si es un objetivo. */
  objetivo: number | null;
  umbrales: Umbrales;
}

/** Coincide con `FichaCalendario` en `crates/datos/src/calendarios.rs`. */
export interface FichaCalendario {
  nombre: string;
  /** Vacío: el de la aplicación. */
  color: string | null;
  vista: Vista;
  medidas: MedidaElegida[];
  combinacion: Combinacion;
  /** Se suman a los del panel. */
  filtros: Filtros;
  /** El tamaño de su tarjeta: 1 es pequeño, 2 es mediano y 3 es grande. */
  ancho: number;
  alto: number;
  /** Lo que se enseña junto a los días, si cabe. */
  datos: DatoDeTramo[];
}

export interface Calendario extends FichaCalendario {
  id: number;
  /** Su sitio en el panel, entre los demás calendarios y las gráficas. */
  orden: number;
}

/** Qué enseña una tarjeta. Coincide con `Clase` en `crates/datos/src/tarjetas.rs`. */
export type Clase = 'calendario' | 'grafica';

/** Cuál es. El número solo no basta: el calendario 1 y la gráfica 1 son dos tarjetas. */
export interface CualTarjeta {
  clase: Clase;
  id: number;
}

/** Un día de un calendario, con su nivel de 0 a 4. */
export interface DiaDeCalendario {
  dia: string;
  nivel: number;
  /** Uno por medida, en su orden. El tiempo, en minutos. Vacío si no se puede saber. */
  valores: (number | null)[];
  escritas: number;
  segundos: number;
  sesiones: number;
}

export interface CifrasDeDia {
  escritas: number;
  borradas: number;
  modificadas: number;
  pegadas: number;
  avance: number;
  segundos: number;
  sesiones: number;
  metas: number;
}

export interface SesionDeDias extends FichaSesion {
  /** Si además siguió, o empezó, en un día que no se ha elegido. */
  a_medias: boolean;
}

/** Lo hecho en los días elegidos. */
export interface DetalleDeDias {
  total: CifrasDeDia;
  interrupciones: { pausas: number; pausa_s: number; salidas: number; fuera_s: number };
  sesiones: SesionDeDias[];
}
