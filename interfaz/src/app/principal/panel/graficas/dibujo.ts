import type { EChartsCoreOption } from 'echarts/core';
import { conMillares, rellenar } from '../../../formato';
import { TEXTOS } from '../../../textos';
import { enPorcentaje } from '../../comun/porcentaje';
import { enCirculo, partesDe } from './circular';
import { esDeCosas } from './combinaciones';
import {
  conUnidad,
  esDeTiempo,
  nombreCorto,
  nombreDelEje,
  nombreLargo,
  unidadDe,
} from './frases-de-graficas';
import { enMapa } from './mapa-calor';
import { FichaGrafica, MedidaDeGrafica, Punto, Serie } from './tipos';

const textos = TEXTOS.panel.graficas;

/** Los colores y la letra, ya leídos de las variables de `tema.css`: ECharts no las entiende. */
export interface Tinta {
  /** El de cada medida por su orden, si no tiene el suyo. */
  series: string[];
  /** Los cinco niveles de un mapa de calor, del vacío al lleno. */
  calor: string[];
  texto: string;
  apagado: string;
  borde: string;
  tarjeta: string;
  letra: string;
}

/** Lo que mide el hueco en el que se dibuja. */
export interface Sitio {
  ancho: number;
  alto: number;
}

/** Una medida con todo lo que hace falta para dibujarla. */
interface Trazo {
  una: MedidaDeGrafica;
  nombre: string;
  /** Su sitio entre las medidas, que es también el de sus valores en cada punto. */
  lugar: number;
  color: string;
}

/** La escala que comparten las medidas que se cuentan igual. */
interface Escala {
  trazos: Trazo[];
  /** Entre qué se dividen los valores para que el eje tenga cifras redondas. */
  entre: number;
  escribir: (valor: number) => string;
  /** Hasta dónde llega. Vacío: lo elige ECharts. */
  min?: number;
  max?: number;
}

/** Lo que ocupa a lo alto una barra tumbada, y el hueco entre un grupo y otro. */
const BARRA = 16;
const HUECO = 12;
/** Lo que ocupa una letra de 12 px, más o menos: para dejar sitio a las cifras. */
const LETRA = 6.5;
/** Con más puntos que estos, las líneas van sin marcas: la cortarían. */
const CON_MARCAS = 12;
/** A partir de dos horas, el eje va en horas. */
const EN_HORAS = 7200;
const MOVIMIENTO = 650;
/** Lo que se deja arriba para el nombre de los ejes. */
const CON_NOMBRE = 28;

/** Si las barras van tumbadas. Lo que tiene nombre se lee mejor así. */
export function vaTumbada({ tipo, agrupacion }: FichaGrafica): boolean {
  return tipo === 'ejes' && esDeCosas(agrupacion);
}

/**
 * Los puntos que se dibujan. Tumbados, los que quepan: van de mayor a menor. En una de dispersión,
 * los que tienen las dos cifras: un día sin nada no dice cómo se relacionan. En una circular, sus
 * partes.
 */
export function puntosQueSeVen(ficha: FichaGrafica, puntos: Punto[], alto: number): Punto[] {
  if (ficha.tipo === 'dispersion') {
    return puntos.filter(
      ({ valores: [ancha, alta] }) => ancha !== null && alta !== null && (ancha || alta),
    );
  }
  if (ficha.tipo === 'circular') return partesDe(puntos);
  if (!vaTumbada(ficha)) return puntos;
  const fila = ficha.medidas.length * BARRA + HUECO;
  return puntos.slice(0, Math.max(1, Math.floor(alto / fila)));
}

/** Lo que pide ECharts para pintar una gráfica. `nombres` son los de sus medidas. */
export function dibujar(
  ficha: FichaGrafica,
  serie: Serie,
  nombres: readonly string[],
  tinta: Tinta,
  sitio: Sitio,
  quieto: boolean,
): EChartsCoreOption {
  const puntos = puntosQueSeVen(ficha, serie.puntos, sitio.alto);
  const trazos = ficha.medidas.map<Trazo>((una, lugar) => ({
    una,
    nombre: nombres[lugar],
    lugar,
    color: una.color ?? tinta.series[lugar],
  }));
  const globo = (lugar: number) =>
    escribirGlobo(
      trazos,
      puntos[lugar],
      nombreLargo(puntos[lugar], ficha.agrupacion, serie) +
        (ficha.tipo === 'circular'
          ? ` · ${enPorcentaje(puntos[lugar].valores[0] ?? 0, serie.totales[0] ?? 0)}`
          : ''),
      // En una de dispersión todos los puntos son del mismo color: no dice nada.
      ficha.tipo === 'ejes' && trazos.length > 1,
    );
  return {
    animation: !quieto,
    animationDuration: MOVIMIENTO,
    animationDurationUpdate: MOVIMIENTO,
    animationEasing: 'cubicOut',
    animationEasingUpdate: 'cubicOut',
    textStyle: { fontFamily: tinta.letra, fontSize: 12 },
    ...segunElTipo(ficha, trazos, puntos, tinta, sitio),
    tooltip: {
      trigger: ficha.tipo === 'ejes' ? 'axis' : 'item',
      confine: true,
      axisPointer: ficha.medidas.some(({ forma }) => forma === 'barras')
        ? { type: 'shadow', shadowStyle: { color: tinta.apagado, opacity: 0.12 } }
        : { type: 'line', lineStyle: { color: tinta.apagado } },
      backgroundColor: tinta.tarjeta,
      borderColor: tinta.borde,
      textStyle: { color: tinta.texto, fontSize: 12 },
      transitionDuration: quieto ? 0 : 0.2,
      formatter: (senalado: { dataIndex: number } | { dataIndex: number }[]) =>
        globo((Array.isArray(senalado) ? senalado[0] : senalado).dataIndex),
    },
  };
}

function segunElTipo(
  ficha: FichaGrafica,
  trazos: readonly Trazo[],
  puntos: readonly Punto[],
  tinta: Tinta,
  sitio: Sitio,
) {
  switch (ficha.tipo) {
    case 'dispersion':
      return enDispersion(ficha, trazos, puntos, tinta, sitio);
    case 'circular':
      return enCirculo(puntos, tinta, sitio);
    case 'mapa_calor':
      return enMapa(puntos, ficha.medidas[0].color, tinta, sitio);
    default:
      return enEjes(ficha, trazos, puntos, tinta, sitio);
  }
}

// --- Barras, líneas y áreas ---

/**
 * Todas las medidas sobre el mismo eje de días o de nombres. La escala de la primera unidad va a
 * la izquierda y la de la segunda a la derecha. Las demás no tienen eje: su cifra sale en el globo.
 */
function enEjes(
  ficha: FichaGrafica,
  trazos: readonly Trazo[],
  puntos: readonly Punto[],
  tinta: Tinta,
  sitio: Sitio,
) {
  const tumbada = vaTumbada(ficha);
  const escalas = escalasDe(trazos, puntos);
  const conBarras = trazos.some(({ una }) => una.forma === 'barras');
  const conNombre = !tumbada && escalas.length > 1;
  const nombres = {
    type: 'category',
    data: puntos.map((punto) => nombreCorto(punto, ficha.agrupacion)),
    // El mayor va arriba.
    inverse: tumbada,
    boundaryGap: conBarras,
    axisTick: { show: false },
    // Con cifras negativas, los nombres siguen abajo y no en medio.
    axisLine: { show: !tumbada, onZero: false, lineStyle: { color: tinta.borde } },
    axisLabel: {
      color: tinta.apagado,
      hideOverlap: true,
      ...(tumbada && { width: sitio.ancho * 0.35, overflow: 'truncate' }),
    },
  };
  const valores = escalas.map((escala, lugar) => ({
    ...ejeDeValores(escala, tinta, sitio.alto),
    // Tumbada, cada barra lleva su cifra al lado y el eje sobra.
    show: !tumbada && lugar < 2,
    position: tumbada ? 'bottom' : lugar ? 'right' : 'left',
    // Las rayas son las de la izquierda: dos cuadrículas se confundirían.
    splitLine: { show: lugar === 0, lineStyle: { color: tinta.borde } },
    alignTicks: lugar === 1 && escala.max === undefined,
    ...(conNombre && nombreDeEje(escala, lugar ? 'right' : 'left', tinta)),
  }));
  const cifras = trazos.map(({ una, lugar }) =>
    puntos.map(({ valores }) => conUnidad(valores[lugar], una.medida)),
  );
  const masLarga = Math.max(0, ...cifras.flat().map(({ length }) => length));
  return {
    grid: {
      top: tumbada ? 0 : conNombre ? CON_NOMBRE : 12,
      right: tumbada ? masLarga * LETRA + 12 : 8,
      // La cola de la «g» y la «j» se sale de lo que mide ECharts.
      bottom: tumbada ? 0 : 4,
      left: 0,
      // Los nombres de los ejes también caben dentro.
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel',
    },
    xAxis: tumbada ? valores : nombres,
    yAxis: tumbada ? nombres : valores,
    series: trazos.map((trazo) => {
      const { una, lugar } = trazo;
      const suya = escalas.findIndex(({ trazos }) => trazos.includes(trazo));
      const enBarras = una.forma === 'barras';
      return {
        ...(enBarras ? barras(tumbada, tinta, cifras[lugar]) : lineas(trazo, puntos, tinta)),
        [tumbada ? 'xAxisIndex' : 'yAxisIndex']: suya,
        // La clave es lo que reconoce cada barra al cambiar los datos: pasa de un valor a otro.
        data: puntos.map((punto) => {
          const valor = punto.valores[lugar];
          return {
            name: punto.clave ?? '',
            value: valor === null ? null : valor / escalas[suya].entre,
            ...(enBarras && {
              itemStyle: {
                color: colorDeBarra(trazo, punto, trazos.length === 1, tumbada, tinta),
                borderRadius: esquinas(tumbada, valor ?? 0),
              },
            }),
          };
        }),
      };
    }),
  };
}

function barras(tumbada: boolean, tinta: Tinta, cifras: readonly string[]) {
  return {
    type: 'bar',
    barMaxWidth: tumbada ? BARRA : 32,
    barCategoryGap: '20%',
    barGap: '8%',
    emphasis: { disabled: true },
    label: {
      show: tumbada,
      position: 'right',
      color: tinta.texto,
      formatter: ({ dataIndex }: { dataIndex: number }) => cifras[dataIndex],
    },
  };
}

function lineas({ una, lugar, color }: Trazo, puntos: readonly Punto[], tinta: Tinta) {
  // Un punto suelto entre dos huecos no tiene línea: sin su marca no se vería.
  const conHuecos = puntos.some(({ valores }) => valores[lugar] === null);
  const pocos = puntos.length <= CON_MARCAS;
  return {
    type: 'line',
    // La línea va por delante de las barras, y el área por detrás: si no, las teñiría.
    z: una.forma === 'area' ? 1 : 3,
    symbol: 'circle',
    symbolSize: pocos ? 8 : 4,
    showSymbol: pocos || conHuecos,
    // Si no, ECharts solo pone las que tienen su nombre en el eje.
    showAllSymbol: true,
    lineStyle: { width: 2, color },
    itemStyle: { color, borderColor: tinta.tarjeta, borderWidth: pocos ? 2 : 0 },
    ...(una.forma === 'area' && { areaStyle: { color, opacity: 0.16 } }),
  };
}

/**
 * Con una sola medida, un proyecto conserva su color y lo que no es de nada va en gris. Con varias,
 * el color dice qué medida es.
 */
function colorDeBarra(
  { color }: Trazo,
  punto: Punto,
  sola: boolean,
  tumbada: boolean,
  tinta: Tinta,
): string {
  if (!sola) return color;
  return tumbada && punto.clave === null ? tinta.apagado : (punto.color ?? color);
}

/** Se redondean las del lado al que crece la barra. */
function esquinas(tumbada: boolean, valor: number): number[] {
  if (tumbada) return valor < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0];
  return valor < 0 ? [0, 0, 4, 4] : [4, 4, 0, 0];
}

// --- Dispersión ---

/** El sitio de cada punto en los ejes: la primera medida a lo ancho y la segunda a lo alto. */
export function dondeCaen({ medidas }: FichaGrafica, puntos: readonly Punto[]): number[][] {
  const entre = medidas.map((una, lugar) => entreQue(una, [lugar], puntos));
  return puntos.map(({ valores }) => entre.map((suyo, lugar) => (valores[lugar] ?? 0) / suyo));
}

/** Un punto por día, semana o mes. */
function enDispersion(
  ficha: FichaGrafica,
  trazos: readonly Trazo[],
  puntos: readonly Punto[],
  tinta: Tinta,
  sitio: Sitio,
) {
  const [ancha, alta] = trazos.map((trazo) => escalaDe([trazo], puntos));
  const donde = dondeCaen(ficha, puntos);
  const conRayas = { splitLine: { lineStyle: { color: tinta.borde } } };
  return {
    grid: {
      top: CON_NOMBRE,
      right: 16,
      bottom: 24,
      left: 0,
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel',
    },
    xAxis: {
      ...ejeDeValores(ancha, tinta, sitio.ancho / 2),
      ...conRayas,
      name: trazos[0].nombre,
      nameLocation: 'middle',
      nameGap: 26,
      nameTextStyle: { color: tinta.apagado },
    },
    yAxis: {
      ...ejeDeValores(alta, tinta, sitio.alto),
      ...conRayas,
      ...nombreDeEje(alta, 'left', tinta),
      name: trazos[1].nombre,
    },
    series: [
      {
        type: 'scatter',
        symbolSize: 11,
        itemStyle: {
          color: trazos[0].color,
          opacity: 0.75,
          borderColor: tinta.tarjeta,
          borderWidth: 1,
        },
        data: puntos.map(({ clave }, lugar) => ({ name: clave ?? '', value: donde[lugar] })),
      },
    ],
  };
}

// --- Los ejes ---

function ejeDeValores({ trazos, escribir, min, max }: Escala, tinta: Tinta, largo: number) {
  // Si el final no lo ha elegido ECharts, puede no ser una cifra redonda.
  const aMano = min !== undefined;
  return {
    type: 'value',
    min,
    max,
    splitNumber: Math.max(2, Math.min(5, Math.round(largo / 56))),
    minInterval: esDeTiempo(trazos[0].una.medida) ? undefined : 1,
    axisLabel: {
      color: tinta.apagado,
      formatter: escribir,
      ...(aMano && { showMinLabel: false, showMaxLabel: false }),
    },
  };
}

/** El nombre de un eje, encima de él y hacia dentro para que no se salga. */
function nombreDeEje({ trazos }: Escala, align: 'left' | 'right', tinta: Tinta) {
  return {
    name: nombreDelEje(trazos[0].una, trazos[0].nombre),
    nameLocation: 'end',
    nameGap: 12,
    nameTextStyle: { color: tinta.apagado, align },
  };
}

/** Una por cada forma de contar, en el orden de las medidas. */
function escalasDe(trazos: readonly Trazo[], puntos: readonly Punto[]): Escala[] {
  const grupos = new Map<string, Trazo[]>();
  for (const trazo of trazos) {
    const unidad = unidadDe(trazo.una);
    grupos.set(unidad, [...(grupos.get(unidad) ?? []), trazo]);
  }
  const escalas = [...grupos.values()].map((suyos) => escalaDe(suyos, puntos));
  return escalas.length > 1 ? conElMismoCero(escalas, puntos) : escalas;
}

/** Entre qué se dividen los valores: los tiempos llegan en segundos y van en minutos o en horas. */
function entreQue(
  { medida }: MedidaDeGrafica,
  lugares: readonly number[],
  puntos: readonly Punto[],
): number {
  if (!esDeTiempo(medida)) return 1;
  return Math.max(0, ...valoresDe(lugares, puntos)) >= EN_HORAS ? 3600 : 60;
}

function escalaDe(trazos: Trazo[], puntos: readonly Punto[]): Escala {
  const { medida } = trazos[0].una;
  const entre = entreQue(trazos[0].una, lugaresDe(trazos), puntos);
  const escribirCon = (texto: string) => (valor: number) =>
    rellenar(texto, { valor: conMillares(valor) });
  if (esDeTiempo(medida)) {
    return { trazos, entre, escribir: escribirCon(entre === 60 ? textos.minutos : textos.horas) };
  }
  const enPorcentaje = medida === 'metas';
  return {
    trazos,
    entre,
    escribir: escribirCon(enPorcentaje ? textos.porciento : '{valor}'),
    ...(enPorcentaje && { max: 100 }),
  };
}

/**
 * Si alguna medida baja de cero, como el avance, hace que el cero de todas quede a la misma altura.
 * Si no, las barras de una saldrían de un sitio y las de otra de otro.
 */
function conElMismoCero(escalas: Escala[], puntos: readonly Punto[]): Escala[] {
  const extremos = escalas.map(({ trazos, entre, max }) => {
    const valores = valoresDe(lugaresDe(trazos), puntos).map((valor) => valor / entre);
    return { menor: Math.min(0, ...valores), mayor: max ?? Math.max(0, ...valores) };
  });
  if (!extremos.some(({ menor }) => menor < 0)) return escalas;
  // Qué parte de cada eje pide lo que hay bajo cero: se da a todos la mayor.
  const bajo = Math.max(...extremos.map(({ menor, mayor }) => -menor / (mayor - menor || 1)));
  // Si todo es negativo, arriba no hace falta nada.
  const arriba = Math.max(1 - bajo, 0.05);
  return escalas.map((escala, lugar) => {
    const { menor, mayor } = extremos[lugar];
    const largo = Math.max(mayor / arriba, -menor / (bajo || 1)) || 1;
    // «-20 min» no quiere decir nada en lo que nunca baja de cero.
    const escribir = (valor: number) => (valor < 0 && menor === 0 ? '' : escala.escribir(valor));
    return { ...escala, escribir, min: -largo * bajo, max: largo * arriba };
  });
}

/** Todo lo que valen unas medidas, sin lo que no se sabe. */
function valoresDe(lugares: readonly number[], puntos: readonly Punto[]): number[] {
  return puntos.flatMap(({ valores }) => lugares.map((lugar) => valores[lugar] ?? 0));
}

function lugaresDe(trazos: readonly Trazo[]): number[] {
  return trazos.map(({ lugar }) => lugar);
}

// --- El globo ---

/** Son elementos, y no un texto con HTML: los nombres los escribe el usuario. */
function escribirGlobo(
  trazos: readonly Trazo[],
  punto: Punto,
  nombre: string,
  conColor: boolean,
): HTMLElement {
  const caja = document.createElement('div');
  for (const { una, lugar, color, nombre: suyo } of trazos) {
    const renglon = document.createElement('div');
    const cifra = document.createElement('strong');
    cifra.textContent = conUnidad(punto.valores[lugar], una.medida);
    renglon.append(cifra);
    if (trazos.length > 1) renglon.append(` ${suyo}`);
    if (conColor) {
      const muestra = document.createElement('span');
      muestra.className = 'muestra';
      muestra.style.setProperty('--color', color);
      muestra.style.cssText += 'display:inline-block;margin-right:6px';
      renglon.prepend(muestra);
    }
    caja.append(renglon);
  }
  const debajo = document.createElement('div');
  debajo.textContent = nombre;
  caja.append(debajo);
  return caja;
}
