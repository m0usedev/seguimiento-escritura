import { Tamano } from '../tamanos';
import { Filtros } from '../tipos';

/** Todo lo de aquí coincide con `graficas.rs` y `series_de_grafica.rs`, en `crates/datos/src/`. */

export type TipoGrafica = 'barras' | 'lineas' | 'area' | 'cifra' | 'tabla';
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

export interface FichaGrafica extends Tamano {
  nombre: string;
  /** Vacío: el de la aplicación. */
  color: string | null;
  tipo: TipoGrafica;
  medida: MedidaGrafica;
  /** Cuál, si mide un campo propio. */
  campo: number | null;
  agrupacion: Agrupacion;
  calculo: Calculo;
  /** Se suman a los del panel. */
  filtros: Filtros;
  /** Si no hace caso de los filtros del panel. */
  desvinculada: boolean;
}

export interface Grafica extends FichaGrafica {
  id: number;
}

/** Una barra, un punto de la línea o una fila de la tabla. */
export interface Punto {
  /** El primer día del grupo, la hora, el día de la semana (0 es lunes) o un número. */
  clave: string | null;
  nombre: string | null;
  color: string | null;
  /** Los tiempos, en segundos. Vacío si no se puede saber. */
  valor: number | null;
}

export interface Serie {
  puntos: Punto[];
  /** De todo lo que se ve, sin agrupar. */
  total: number | null;
  desde: string;
  hasta: string;
}
