import { Medida } from '../objetivos/tipos';

export type TipoLogro = 'hito' | 'meta_tiempo' | 'meta_palabras' | 'objetivo_hoy' | 'objetivo_meta';

/** Algo conseguido en una sesión. Coincide con `Logro` en `crates/datos/src/logros.rs`. */
export interface Logro {
  tipo: TipoLogro;
  /** Palabras, minutos o la unidad del objetivo. */
  valor: number;
  /** En segundos desde 1970. */
  momento: number;
  sesion: number;
  proyecto: string;
  objetivo: { id: number; nombre: string; medida: Medida; nombre_campo: string | null } | null;
}

/** Un logro que hay que enseñar. Coincide con `Tarjeta` en `src-tauri/src/ventana_logros.rs`. */
export interface Tarjeta extends Logro {
  numero: number;
  suena: boolean;
  /** Se dice qué se ha logrado, pero no cuánto. */
  sin_cifras: boolean;
}
