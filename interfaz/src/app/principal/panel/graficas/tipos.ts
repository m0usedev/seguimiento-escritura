import { FichaSesion } from '../../datos.service';
import { Tamano } from '../tamanos';
import { Filtros } from '../tipos';

/** Todo lo de aquí coincide con `graficas.rs` y `series_de_grafica.rs`, en `crates/datos/src/`. */

/** Cómo se coloca todo. En «ejes» van las barras, las líneas y las áreas, que se mezclan. */
export type TipoGrafica = 'ejes' | 'dispersion' | 'circular' | 'mapa_calor' | 'cifra' | 'tabla';
export type Forma = 'barras' | 'lineas' | 'area';
export type MedidaGrafica =
  | 'escritas'
  | 'borradas'
  | 'modificadas'
  | 'pegadas'
  | 'avance'
  | 'tiempo'
  | 'pausa'
  | 'sesiones'
  | 'salidas'
  | 'fuera'
  | 'ritmo'
  | 'metas'
  | 'campo';
export type Agrupacion =
  | 'dia'
  | 'semana'
  | 'mes'
  | 'dia_semana'
  | 'hora'
  | 'proyecto'
  | 'etiqueta'
  | 'plantilla'
  | 'aplicacion';
export type Calculo = 'suma' | 'media' | 'maximo' | 'acumulado';
export type Periodo = 'ultimos7' | 'ultimos30' | 'ultimos90' | 'este_anio' | 'todo' | 'entre';

/** El filtro de fechas del panel. Las dos solo cuentan con «entre». */
export interface Fechas {
  periodo: Periodo;
  desde: string | null;
  hasta: string | null;
}

export interface MedidaDeGrafica {
  medida: MedidaGrafica;
  /** Cuál, si mide un campo propio. */
  campo: number | null;
  calculo: Calculo;
  /** Solo cuenta si la gráfica es de ejes. */
  forma: Forma;
  /** Vacío: el que le toca por su orden. */
  color: string | null;
}

export interface FichaGrafica extends Tamano {
  nombre: string;
  tipo: TipoGrafica;
  /** En una de dispersión, la primera va a lo ancho y la segunda a lo alto. */
  medidas: MedidaDeGrafica[];
  agrupacion: Agrupacion;
  /** Se suman a los del panel. */
  filtros: Filtros;
  /** Si no hace caso de los filtros del panel. */
  desvinculada: boolean;
}

export interface Grafica extends FichaGrafica {
  id: number;
  /** Su sitio en el panel, entre las demás gráficas y los calendarios. */
  orden: number;
}

/** Una barra, un punto de la línea o una fila de la tabla. */
export interface Punto {
  /**
   * El primer día del grupo, la hora, el día de la semana (0 es lunes) o un número. En un mapa de
   * calor, el día de la semana y la hora: «2-15» es el miércoles a las 15.
   */
  clave: string | null;
  nombre: string | null;
  color: string | null;
  /** Uno por medida. Los tiempos, en segundos. Vacío si no se puede saber. */
  valores: (number | null)[];
}

export interface Serie {
  puntos: Punto[];
  /** De todo lo que se ve, sin agrupar: uno por medida. */
  totales: (number | null)[];
  desde: string;
  hasta: string;
}

export interface SesionDeElemento extends FichaSesion {
  /** Lo que pone en ese elemento, que puede ser menos que la sesión entera. */
  valores: (number | null)[];
}

/** De dónde sale una barra, un punto o una fila. */
export interface Elemento {
  /** La más reciente, primero. */
  sesiones: SesionDeElemento[];
  /** Lo que no tiene sesión. Vacío si no hay nada. */
  a_mano: (number | null)[] | null;
}
