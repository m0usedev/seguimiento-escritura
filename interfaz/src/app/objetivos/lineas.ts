import { Unidad, arriba, cantidad, cifraCorta, conNumero, queToca, queTocaba } from './frases';
import { DiaDeObjetivo, Objetivo } from './tipos';
import { rellenar } from '../formato';
import { TEXTOS } from '../textos';

const textos = TEXTOS.objetivos.libres;

/**
 * Cada cuánto se vuelve a leer un calendario mientras se escribe, como mucho, en milisegundos.
 * Leer un mes obliga a recorrer todo el historial.
 */
export const ESPERA_DEL_CALENDARIO = 15_000;

/** Lo que hace falta de cada objetivo para pintarlo en el calendario. */
export interface EnCalendario {
  objetivo: Objetivo;
  unidad: Unidad;
  color: string;
  /**
   * Con lo que se reconoce en cada día, porque el color puede repetirse. El widget no la usa:
   * en sus días no cabe.
   */
  letra?: string;
  ofuscado: boolean;
}

/** Un objetivo en un día. */
export interface Linea extends EnCalendario {
  dato: DiaDeObjetivo;
  toca: boolean;
  esLimite: boolean;
  /** Lo hecho. Vacío si no hay nada. */
  cifra: string;
  /** Lo que toca. Vacío si nada. */
  previsto: string;
  /** Lo que tocaba en un día pasado en el que no se hizo nada. Vacío si no es el caso. */
  sinHacer: string;
  tapado: boolean;
}

/** Los objetivos en un día. `visibles` son aquellos de los que hay algo que decir. */
export interface DiaConLineas {
  lineas: Linea[];
  visibles: Linea[];
}

/** Un objetivo en los días elegidos, ya escrito. */
export interface Fila extends EnCalendario {
  /** Lo hecho y lo que toca. */
  cifras: string;
  /** Lo que tienen de especial esos días. */
  notas: string;
  tapado: boolean;
  /** Si no le queda nada que quitar: es libre y no hay nada hecho. */
  quitado: boolean;
}

/** Junta un objetivo con lo que se sabe de él en un día. */
export function linea(uno: EnCalendario, dato: DiaDeObjetivo, hoy: string): Linea {
  const { objetivo } = uno;
  const cifra = Math.floor(dato.hecho) ? cifraCorta(dato.hecho, objetivo.medida) : '';
  const enCorto = (cuanto: number | null) =>
    cuanto === null ? '' : cifraCorta(arriba(cuanto), objetivo.medida);
  return {
    ...uno,
    dato,
    toca: dato.de_escritura && !dato.libre,
    esLimite: objetivo.plazos.some(({ tipo, valor }) => tipo === 'fecha' && valor === dato.dia),
    cifra,
    previsto: enCorto(dato.previsto),
    sinHacer: cifra ? '' : enCorto(dato.tocaba),
    tapado: uno.ofuscado && dato.dia === hoy,
  };
}

/** Si el objetivo se ha quitado de ese día, o es libre en él, y no hay nada hecho. */
function estaQuitado({ cifra, dato }: Linea): boolean {
  return dato.libre === 'este' && !cifra;
}

/**
 * Un día sin nada hecho ni asignado no se pinta: así se ve de un vistazo dónde hay algo. Uno
 * libre solo se dice viendo ese objetivo; entre todos, es que no está en ese día.
 */
export function diceAlgo(linea: Linea, unoSolo: boolean): boolean {
  const { cifra, previsto, sinHacer, esLimite, dato } = linea;
  if (cifra || previsto || sinHacer || esLimite) return true;
  return estaQuitado(linea) ? unoSolo : dato.extra || dato.jornadas > 1;
}

/** Los objetivos que se han quitado de esos días, para poder devolverlos. */
export function quitados(casillas: readonly DiaConLineas[]): Linea[] {
  return casillas.flatMap(({ lineas }) => lineas.filter(estaQuitado));
}

/** «Trabajo de 2 días», o nada si es lo normal. */
export function trabajoDe({ jornadas }: DiaDeObjetivo): string {
  return jornadas > 1 ? rellenar(textos.trabajoDe, { dias: String(jornadas) }) : '';
}

/** Todo lo de un objetivo en un día, para quien no ve la pantalla: «500 palabras. Cumplido». */
export function enPalabras({ unidad, dato, esLimite, cifra, sinHacer, tapado }: Linea): string {
  const partes = [
    cifra && !tapado ? cantidad(Math.floor(dato.hecho), unidad) : '',
    dato.previsto === null ? '' : queToca(dato.previsto, unidad),
    sinHacer && dato.tocaba !== null ? queTocaba(dato.tocaba, unidad) : '',
    dato.cumplido ? textos.cumplido : '',
    dato.libre === 'este' ? textos.libreEste : '',
    dato.extra ? textos.extra : '',
    trabajoDe(dato),
    !dato.de_escritura && !dato.libre ? textos.noToca : '',
    esLimite ? textos.limite : '',
  ];
  return partes.filter(Boolean).join('. ');
}

/** Suma cada objetivo en los días elegidos. Salen los que tienen algo que decir en alguno. */
export function enFilas(casillas: readonly DiaConLineas[]): Fila[] {
  const lineas = casillas.flatMap(({ visibles }) => visibles);
  const objetivos = new Set(casillas.flatMap((una) => una.lineas.map(({ objetivo }) => objetivo)));
  const unSoloDia = casillas.length === 1;
  return [...objetivos]
    .map((objetivo) => lineas.filter((una) => una.objetivo === objetivo))
    .filter((suyas) => suyas.length)
    .map((suyas) => ({
      ...suyas[0],
      cifras: cifras(suyas, unSoloDia),
      notas: notas(suyas, unSoloDia),
      tapado: suyas.some(({ tapado }) => tapado),
      quitado: suyas.every(estaQuitado),
    }));
}

/** «99 de 428 palabras» en un día, también si ya ha pasado; en varios, «822 palabras · Tocan 1.284 palabras». */
function cifras(suyas: readonly Linea[], unSoloDia: boolean): string {
  const { unidad } = suyas[0];
  const hecho = suyas.reduce((suma, { dato }) => suma + Math.floor(dato.hecho), 0);
  const { tocaba } = suyas[0].dato;
  if (unSoloDia && tocaba !== null) {
    if (!hecho) return queTocaba(tocaba, unidad);
    return `${conNumero(hecho, unidad)} de ${cantidad(arriba(tocaba), unidad)}`;
  }
  const toca = suyas.reduce((suma, { dato }) => suma + arriba(dato.previsto ?? 0), 0);
  if (unSoloDia && hecho && toca) return `${conNumero(hecho, unidad)} de ${cantidad(toca, unidad)}`;
  const partes = [hecho && cantidad(hecho, unidad), toca && queToca(toca, unidad)].filter(Boolean);
  if (partes.length) return partes.join(' · ');
  // Días pasados en los que no se hizo nada.
  const tocaban = suyas.reduce((suma, { dato }) => suma + arriba(dato.tocaba ?? 0), 0);
  return tocaban ? queTocaba(tocaban, unidad) : '';
}

/** «Libre · Fecha límite». En varios días solo se dice si alguno es la fecha límite. */
function notas(suyas: readonly Linea[], unSoloDia: boolean): string {
  const limite = suyas.some(({ esLimite }) => esLimite) ? textos.limite : '';
  if (!unSoloDia) return limite;
  const [{ dato }] = suyas;
  const partes = [
    dato.libre === 'este' ? textos.libreEste : '',
    dato.extra ? textos.extra : '',
    trabajoDe(dato),
    limite,
    dato.cumplido ? textos.cumplido : '',
  ];
  return partes.filter(Boolean).join(' · ');
}
