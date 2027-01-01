import { Medida } from '../objetivos/tipos';
import { Preferencias } from '../preferencias.service';

/** Los logros de serie, que no hay que configurar, con el ajuste que apaga su grupo. */
const GRUPOS = {
  racha_objetivos: 'logros_rachas',
  racha_escritura: 'logros_rachas',
  semana_redonda: 'logros_rachas',
  concentracion: 'logros_concentracion',
  buen_ritmo: 'logros_concentracion',
  record_dia: 'logros_superarse',
  record_sesion: 'logros_superarse',
  record_duracion: 'logros_superarse',
  dia_grande: 'logros_superarse',
  semana_en_alza: 'logros_superarse',
  cifra_redonda: 'logros_progreso',
  de_vuelta: 'logros_progreso',
  remontada: 'logros_progreso',
} as const;

export type DeSerie = keyof typeof GRUPOS;

export type TipoLogro =
  'hito' | 'meta_tiempo' | 'meta_palabras' | 'objetivo_hoy' | 'objetivo_meta' | DeSerie;

export function esDeSerie(tipo: TipoLogro): tipo is DeSerie {
  return tipo in GRUPOS;
}

/** Si el grupo de un logro está encendido en los ajustes. Los que no son de serie no tienen. */
export function encendido(tipo: TipoLogro, preferencias: Preferencias): boolean {
  return !esDeSerie(tipo) || preferencias[GRUPOS[tipo]];
}

/** El icono de cada uno, en las tarjetas y en las listas. */
export const DIBUJOS = {
  hito: 'bandera',
  meta_tiempo: 'marca',
  meta_palabras: 'marca',
  objetivo_hoy: 'marca',
  objetivo_meta: 'estrella',
  racha_objetivos: 'llama',
  racha_escritura: 'llama',
  semana_redonda: 'llama',
  concentracion: 'diana',
  buen_ritmo: 'subida',
  record_dia: 'trofeo',
  record_sesion: 'trofeo',
  record_duracion: 'trofeo',
  dia_grande: 'subida',
  semana_en_alza: 'subida',
  cifra_redonda: 'bandera',
  de_vuelta: 'vuelta',
  remontada: 'subida',
} as const satisfies Record<TipoLogro, string>;

export type Dibujo = (typeof DIBUJOS)[TipoLogro];

/** Días seguidos. Coincide con `Racha` en `crates/nucleo/src/rachas.rs`. */
export interface Racha {
  actual: number;
  mejor: number;
}

/** Coincide con `Rachas` en `crates/datos/src/series.rs`. */
export interface Rachas {
  objetivos: Racha;
  escritura: Racha;
}

/** Algo conseguido en una sesión. Coincide con `Logro` en `crates/datos/src/logros.rs`. */
export interface Logro {
  tipo: TipoLogro;
  /** Palabras, minutos, días o la unidad del objetivo, según el tipo. */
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
