/** De qué fechas habla una gráfica del widget. Son las del panel, menos las elegidas a mano. */
export type PeriodoDeWidget = 'ultimos7' | 'ultimos30' | 'ultimos90' | 'este_anio' | 'todo';

/** Lo que enseña un panel. Coincide con `Contenido` en `crates/datos/src/pizarra.rs`. */
export type Contenido =
  | { tipo: 'sesion' }
  | { tipo: 'objetivo'; objetivo: number }
  | { tipo: 'calendario' }
  | { tipo: 'cifras_hoy' }
  | { tipo: 'grafica'; grafica: number; periodo: PeriodoDeWidget }
  | { tipo: 'calendario_panel'; calendario: number };

/**
 * Los números `id` los pone la interfaz para seguir cada cosa mientras se mueve. No se guardan.
 *
 * Un panel oculto es de algo archivado o borrado: no se enseña, pero conserva su sitio.
 */
export type Panel = Contenido & { id: number; oculto: boolean };

/** Uno o varios paneles que se mueven juntos. Sin nombre propio, se lo pone la interfaz. */
export interface Grupo {
  id: number;
  nombre: string | null;
  en_fila: boolean;
  paneles: Panel[];
}

/** Una pestaña. Las columnas van de izquierda a derecha, y sus grupos, de arriba abajo. */
export interface Pagina {
  id: number;
  nombre: string;
  columnas: Grupo[][];
}

export interface Pizarra {
  ancho: number;
  paginas: Pagina[];
}

/** Algo que se puede poner. Lo que no tiene nombre propio, como la sesión, llega sin él. */
export type Opcion = Contenido & { nombre: string | null };
