import { SIN_FILTROS } from '../tipos';
import {
  Agrupacion,
  Calculo,
  FichaGrafica,
  Forma,
  MedidaDeGrafica,
  MedidaGrafica,
  TipoGrafica,
} from './tipos';

/**
 * Qué se puede elegir junto con qué. Son las mismas reglas que comprueba `comprobar` en
 * `crates/datos/src/graficas.rs`: aquí sirven para no ofrecer lo que no se puede pintar.
 */

/** Las mismas que colores se distinguen bien. */
export const MAXIMO_DE_MEDIDAS = 4;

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
/** Las que se proponen al añadir otra, de la más útil a la menos. */
const PROPUESTAS: readonly MedidaGrafica[] = [
  'escritas',
  'tiempo',
  'sesiones',
  'avance',
  'borradas',
  'modificadas',
  'pegadas',
];

/** Lo que se puede repartir en partes: ni divisiones, ni el avance, que puede ser negativo. */
const SIN_PARTES: readonly MedidaGrafica[] = ['ritmo', 'metas', 'avance'];

/** Si un tipo puede enseñar una medida. */
export function sirvePara(tipo: TipoGrafica, medida: MedidaGrafica): boolean {
  if (tipo === 'circular') return !SIN_PARTES.includes(medida);
  return tipo !== 'mapa_calor' || !SIN_HORA.includes(medida);
}

/** Las que son una división: se calculan con los totales, así que no llevan cálculo. */
export function esProporcion(medida: MedidaGrafica): boolean {
  return medida === 'ritmo' || medida === 'metas';
}

/** Si cada barra es una cosa con nombre, como un proyecto, y no un tiempo. */
export function esDeCosas(agrupacion: Agrupacion): boolean {
  return !CON_ORDEN.includes(agrupacion);
}

/** Cuántas medidas puede llevar, como poco y como mucho. */
export function cuantasMedidas(tipo: TipoGrafica): [number, number] {
  if (tipo === 'cifra' || tipo === 'circular' || tipo === 'mapa_calor') return [1, 1];
  return tipo === 'dispersion' ? [2, 2] : [1, MAXIMO_DE_MEDIDAS];
}

/** Las que valen para todas sus medidas a la vez. */
export function agrupacionesPara(
  tipo: TipoGrafica,
  medidas: readonly Pick<MedidaDeGrafica, 'medida'>[],
): Agrupacion[] {
  if (tipo === 'dispersion') return [...DE_FECHAS];
  if (tipo === 'mapa_calor') return ['hora'];
  // Por etiqueta no se reparte: una sesión con dos contaría dos veces.
  const suyas: readonly Agrupacion[] =
    tipo === 'circular' ? ['proyecto', 'plantilla', 'aplicacion'] : TODAS;
  return suyas.filter((una) => {
    if (una === 'hora') return !medidas.some(({ medida }) => SIN_HORA.includes(medida));
    return una !== 'aplicacion' || medidas.every(({ medida }) => DE_PALABRAS.includes(medida));
  });
}

/** Lo que no tiene orden no se puede unir con una línea. */
export function formasPara(agrupacion: Agrupacion): Forma[] {
  return esDeCosas(agrupacion) ? ['barras'] : ['barras', 'lineas', 'area'];
}

export function calculosPara(
  tipo: TipoGrafica,
  medida: MedidaGrafica,
  agrupacion: Agrupacion,
): Calculo[] {
  if (esProporcion(medida) || tipo === 'circular') return ['suma'];
  const acumula = (tipo === 'ejes' || tipo === 'tabla') && DE_FECHAS.includes(agrupacion);
  return ['suma', 'media', 'maximo', ...(acumula ? (['acumulado'] as const) : [])];
}

/** Los cálculos de una medida que no lleva ya ninguna de las otras: dos iguales no dicen nada. */
export function calculosLibres(
  { tipo, agrupacion }: FichaGrafica,
  { medida, campo }: Pick<MedidaDeGrafica, 'medida' | 'campo'>,
  otras: readonly MedidaDeGrafica[],
): Calculo[] {
  const cogidos = otras
    .filter((otra) => otra.medida === medida && otra.campo === campo)
    .map(({ calculo }) => calculo);
  return calculosPara(tipo, medida, agrupacion).filter((calculo) => !cogidos.includes(calculo));
}

/** Otra medida, la primera que no esté y que valga con lo que ya hay. */
function otraMedida(ficha: FichaGrafica, puestas: readonly MedidaDeGrafica[]): MedidaDeGrafica {
  const vale = (medida: MedidaGrafica) =>
    sirvePara(ficha.tipo, medida) &&
    !puestas.some((puesta) => puesta.medida === medida) &&
    agrupacionesPara(ficha.tipo, [{ medida }]).includes(ficha.agrupacion);
  const medida = PROPUESTAS.find(vale) ?? 'escritas';
  // Una línea sobre unas barras se distingue mejor que dos barras juntas.
  const forma = puestas.some((puesta) => puesta.forma === 'barras') ? 'lineas' : 'barras';
  const [calculo = 'suma'] = calculosLibres(ficha, { medida, campo: null }, puestas);
  return { medida, campo: null, calculo, forma, color: null };
}

export function anadirMedida(ficha: FichaGrafica): FichaGrafica {
  return ajustar({ ...ficha, medidas: [...ficha.medidas, otraMedida(ficha, ficha.medidas)] });
}

/** Al cambiar una cosa, cambia las demás que ya no valen. */
export function ajustar(ficha: FichaGrafica): FichaGrafica {
  const [minimo, maximo] = cuantasMedidas(ficha.tipo);
  const elegidas = ficha.medidas
    .filter(({ medida }) => sirvePara(ficha.tipo, medida))
    .slice(0, maximo);
  // Una cifra no tiene grupos. Se guarda el que hubiera, si vale, por si se cambia de tipo.
  const agrupaciones = agrupacionesPara(ficha.tipo, elegidas);
  const agrupacion = agrupaciones.includes(ficha.agrupacion) ? ficha.agrupacion : agrupaciones[0];
  const nueva: FichaGrafica = { ...ficha, agrupacion, medidas: [] };
  const formas = formasPara(agrupacion);
  for (const una of elegidas) {
    const libres = calculosLibres(nueva, una, nueva.medidas);
    // Con otro tipo o con otros grupos, dos medidas distintas pueden quedarse iguales.
    if (!libres.length) continue;
    nueva.medidas.push({
      ...una,
      calculo: libres.includes(una.calculo) ? una.calculo : libres[0],
      forma: formas.includes(una.forma) ? una.forma : formas[0],
    });
  }
  while (nueva.medidas.length < minimo) nueva.medidas.push(otraMedida(nueva, nueva.medidas));
  return nueva;
}

/** Lo que sale relleno al crear una. */
export function graficaNueva(): FichaGrafica {
  return {
    nombre: '',
    tipo: 'ejes',
    medidas: [{ medida: 'escritas', campo: null, calculo: 'suma', forma: 'barras', color: null }],
    agrupacion: 'dia',
    filtros: SIN_FILTROS,
    desvinculada: false,
    ancho: 2,
    alto: 1,
  };
}
