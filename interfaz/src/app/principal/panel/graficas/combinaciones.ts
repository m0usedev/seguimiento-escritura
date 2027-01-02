import { SIN_FILTROS } from '../tipos';
import { Agrupacion, Calculo, FichaGrafica, MedidaGrafica, TipoGrafica } from './tipos';

/**
 * Qué se puede elegir junto con qué. Son las mismas reglas que comprueba `comprobar` en
 * `crates/datos/src/graficas.rs`: aquí sirven para no ofrecer lo que no se puede pintar.
 */

const DE_FECHAS: readonly Agrupacion[] = ['dia', 'semana', 'mes'];
/** Las que tienen un orden, y por eso se pueden unir con una línea. */
const CON_ORDEN: readonly Agrupacion[] = [...DE_FECHAS, 'dia_semana', 'hora'];
const TODAS: readonly Agrupacion[] = [
  ...CON_ORDEN,
  'proyecto',
  'etiqueta',
  'plantilla',
  'aplicacion',
];
const DE_PALABRAS: readonly MedidaGrafica[] = [
  'escritas',
  'borradas',
  'modificadas',
  'pegadas',
  'avance',
];
/** Son de la sesión entera: no se sabe a qué hora. */
const SIN_HORA: readonly MedidaGrafica[] = ['metas', 'campo'];

/** Las que son una división: se calculan con los totales, así que no llevan cálculo. */
export function esProporcion(medida: MedidaGrafica): boolean {
  return medida === 'ritmo' || medida === 'metas';
}

/** Si cada barra es una cosa con nombre, como un proyecto, y no un tiempo. */
export function esDeCosas(agrupacion: Agrupacion): boolean {
  return !CON_ORDEN.includes(agrupacion);
}

export function agrupacionesPara(tipo: TipoGrafica, medida: MedidaGrafica): Agrupacion[] {
  const enLinea = tipo === 'lineas' || tipo === 'area';
  return TODAS.filter((una) => {
    if (enLinea && esDeCosas(una)) return false;
    if (una === 'hora') return !SIN_HORA.includes(medida);
    return una !== 'aplicacion' || DE_PALABRAS.includes(medida);
  });
}

export function calculosPara(
  tipo: TipoGrafica,
  medida: MedidaGrafica,
  agrupacion: Agrupacion,
): Calculo[] {
  if (esProporcion(medida)) return ['suma'];
  const acumula = tipo !== 'cifra' && DE_FECHAS.includes(agrupacion);
  return ['suma', 'media', 'maximo', ...(acumula ? (['acumulado'] as const) : [])];
}

/** Al cambiar una cosa, cambia las demás que ya no valen. `campo` es el que se propone. */
export function ajustar(ficha: FichaGrafica, campo: number | null): FichaGrafica {
  const { tipo, medida } = ficha;
  // Una cifra no tiene grupos. Se guarda el que hubiera, si vale, por si se cambia de tipo.
  const agrupaciones = agrupacionesPara(tipo, medida);
  const agrupacion = agrupaciones.includes(ficha.agrupacion) ? ficha.agrupacion : agrupaciones[0];
  const calculos = calculosPara(tipo, medida, agrupacion);
  return {
    ...ficha,
    campo: medida === 'campo' ? (ficha.campo ?? campo) : null,
    agrupacion,
    calculo: calculos.includes(ficha.calculo) ? ficha.calculo : calculos[0],
  };
}

/** Lo que sale relleno al crear una. */
export function graficaNueva(): FichaGrafica {
  return {
    nombre: '',
    color: null,
    tipo: 'barras',
    medida: 'escritas',
    campo: null,
    agrupacion: 'dia',
    calculo: 'suma',
    filtros: SIN_FILTROS,
    desvinculada: false,
    ancho: 2,
    alto: 1,
  };
}
