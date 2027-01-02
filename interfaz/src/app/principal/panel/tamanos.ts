import { diaDeLaSemana } from '../../formato';
import { Vista } from './tipos';

/** Lo que mide una tarjeta: 1 es pequeño, 2 es mediano y 3 es grande. */
export interface Tamano {
  ancho: number;
  alto: number;
}

/** Cómo se reparte una tarjeta entre los días y sus datos. */
export interface Reparto {
  /** Lo que mide el cuadrado de un día. */
  lado: number;
  /** Dónde van los datos. Vacío si no caben. */
  datos: 'al-lado' | 'debajo' | null;
}

/** Lo que hay entre dos cuadrados, y entre los días y los datos. */
const HUECO = 4;
const SEPARACION = 24;
/** Las iniciales de los días o los nombres de los meses. */
const ROTULOS = 24;
/** La barra para deslizar el año, si no cabe. */
const BARRA = 16;
const LADO_MINIMO = 28;
/** Con datos, los cuadrados no se encogen más que esto para hacerles sitio. */
const LADO_CON_DATOS = 30;
const LADO_MAXIMO = { semana: 72, mes: 96, anio: 24 };
/** Al lado caben más datos, así que se prefiere si los cuadrados miden al menos esta parte. */
const A_CAMBIO = 0.8;
/** El sitio que piden los datos: a lo ancho, al lado, y a lo alto, debajo. */
const ANCHO_DE_DATOS = 144;
const ALTO_DE_DATOS = 44;
const SEMANAS_DEL_ANO = 54;

/** Cuántas filas ocupa un mes. */
export function semanasDe(dias: readonly string[]): number {
  return dias.length ? Math.ceil((diaDeLaSemana(dias[0]) + dias.length) / 7) : 1;
}

/**
 * Da a los días el cuadrado más grande que quepa dejando sitio a los datos. Van al lado, salvo que
 * debajo los cuadrados salgan bastante mayores. Si no caben, todo es para los días.
 */
export function repartir(
  vista: Vista,
  { ancho, alto }: { ancho: number; alto: number },
  semanas: number,
  conDatos: boolean,
): Reparto {
  if (vista === 'anio') {
    const cabe = Math.floor(ancho / SEMANAS_DEL_ANO) - HUECO;
    // Si no cabe entero se desliza, así que puede ser algo mayor.
    const lado = cabe < 12 ? 14 : Math.min(cabe, LADO_MAXIMO.anio);
    const queda = alto - (ROTULOS + 7 * (lado + HUECO) + BARRA);
    return { lado, datos: conDatos && queda >= ALTO_DE_DATOS ? 'debajo' : null };
  }
  const filas = vista === 'mes' ? semanas : 1;
  const ladoEn = (ancho: number, alto: number) =>
    Math.min(
      LADO_MAXIMO[vista],
      Math.floor((ancho + HUECO) / 7) - HUECO,
      Math.floor((alto - ROTULOS) / filas) - HUECO,
    );
  if (conDatos) {
    const alLado = ladoEn(ancho - ANCHO_DE_DATOS - SEPARACION, alto);
    const debajo = ladoEn(ancho, alto - ALTO_DE_DATOS - SEPARACION / 2);
    if (Math.max(alLado, debajo) >= LADO_CON_DATOS) {
      return alLado >= LADO_CON_DATOS && alLado >= debajo * A_CAMBIO
        ? { lado: alLado, datos: 'al-lado' }
        : { lado: debajo, datos: 'debajo' };
    }
  }
  return { lado: Math.max(LADO_MINIMO, ladoEn(ancho, alto)), datos: null };
}

/** El tamaño que más se parece a lo que mide. Si dos miden lo mismo, se queda el que había. */
export function masCercano(medidas: readonly number[], mide: number, ahora: number): number {
  const lejos = (tamano: number) => Math.abs(medidas[tamano - 1] - mide);
  return [1, 2, 3].reduce((mejor, otro) => (lejos(otro) < lejos(mejor) ? otro : mejor), ahora);
}

/** Lo deja entre el pequeño y el grande. */
export function entreLosTres(tamano: number): number {
  return Math.max(1, Math.min(3, tamano));
}
