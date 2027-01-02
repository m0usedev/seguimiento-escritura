import type { EChartsCoreOption } from 'echarts/core';
import { conMillares, rellenar } from '../../../formato';
import { TEXTOS } from '../../../textos';
import { esDeCosas } from './combinaciones';
import { conUnidad, esDeTiempo, nombreCorto, nombreLargo } from './frases-de-graficas';
import { FichaGrafica, MedidaGrafica, Punto, Serie } from './tipos';

const textos = TEXTOS.panel.graficas;

/** Los colores y la letra, ya leídos de las variables de `tema.css`: ECharts no las entiende. */
export interface Tinta {
  /** El de las barras y las líneas, si la gráfica no tiene el suyo. */
  serie: string;
  texto: string;
  apagado: string;
  borde: string;
  tarjeta: string;
  letra: string;
}

/** Lo que ocupa a lo alto una barra tumbada con su hueco. */
const FILA = 28;
/** Lo que ocupa una letra de 12 px, más o menos: para dejar sitio a las cifras. */
const LETRA = 6.5;
/** Con más puntos que estos, las líneas van sin marcas: la cortarían. */
const CON_MARCAS = 12;
/** A partir de dos horas, el eje va en horas. */
const EN_HORAS = 7200;
const MOVIMIENTO = 650;

/** Si las barras van tumbadas. Lo que tiene nombre se lee mejor así. */
export function vaTumbada({ agrupacion }: FichaGrafica): boolean {
  return esDeCosas(agrupacion);
}

/** Cuántos puntos se pueden dibujar. Tumbados, los que quepan: van de mayor a menor. */
export function cuantosCaben(ficha: FichaGrafica, puntos: number, alto: number): number {
  return vaTumbada(ficha) ? Math.min(puntos, Math.max(1, Math.floor(alto / FILA))) : puntos;
}

/** Lo que pide ECharts para pintar una gráfica de barras, de líneas o de área. */
export function dibujar(
  ficha: FichaGrafica,
  serie: Serie,
  tinta: Tinta,
  sitio: { ancho: number; alto: number },
  quieto: boolean,
): EChartsCoreOption {
  const tumbada = vaTumbada(ficha);
  const puntos = serie.puntos.slice(0, cuantosCaben(ficha, serie.puntos.length, sitio.alto));
  const escala = escalaDe(puntos, ficha.medida);
  const enBarras = ficha.tipo === 'barras';
  const cifras = puntos.map(({ valor }) => conUnidad(valor, ficha.medida));

  const nombres = {
    type: 'category',
    data: puntos.map((punto) => nombreCorto(punto, ficha.agrupacion)),
    // El mayor va arriba.
    inverse: tumbada,
    boundaryGap: enBarras,
    axisTick: { show: false },
    axisLine: { show: !tumbada, lineStyle: { color: tinta.borde } },
    axisLabel: {
      color: tinta.apagado,
      hideOverlap: true,
      ...(tumbada && { width: sitio.ancho * 0.35, overflow: 'truncate' }),
    },
  };
  const valores = {
    type: 'value',
    // Tumbada, cada barra lleva su cifra al lado y el eje sobra.
    show: !tumbada,
    max: ficha.medida === 'metas' ? 100 : undefined,
    splitNumber: Math.max(2, Math.min(5, Math.round(sitio.alto / 56))),
    minInterval: esDeTiempo(ficha.medida) ? undefined : 1,
    splitLine: { lineStyle: { color: tinta.borde } },
    axisLabel: { color: tinta.apagado, formatter: escala.escribir },
  };
  const derecha = tumbada ? Math.max(...cifras.map(({ length }) => length)) * LETRA + 12 : 8;

  return {
    animation: !quieto,
    animationDuration: MOVIMIENTO,
    animationDurationUpdate: MOVIMIENTO,
    animationEasing: 'cubicOut',
    animationEasingUpdate: 'cubicOut',
    textStyle: { fontFamily: tinta.letra, fontSize: 12 },
    grid: {
      top: tumbada ? 0 : 12,
      right: derecha,
      // La cola de la «g» y la «j» se sale de lo que mide ECharts.
      bottom: tumbada ? 0 : 4,
      left: 0,
      // Los nombres de los ejes también caben dentro.
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel',
    },
    xAxis: tumbada ? valores : nombres,
    yAxis: tumbada ? nombres : valores,
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: enBarras
        ? { type: 'shadow', shadowStyle: { color: tinta.apagado, opacity: 0.12 } }
        : { type: 'line', lineStyle: { color: tinta.apagado } },
      backgroundColor: tinta.tarjeta,
      borderColor: tinta.borde,
      textStyle: { color: tinta.texto, fontSize: 12 },
      transitionDuration: quieto ? 0 : 0.2,
      formatter: (senalado: { dataIndex: number } | { dataIndex: number }[]) => {
        const { dataIndex } = Array.isArray(senalado) ? senalado[0] : senalado;
        return globo(cifras[dataIndex], nombreLargo(puntos[dataIndex], ficha.agrupacion, serie));
      },
    },
    series: [
      {
        ...(enBarras ? barras(tumbada, tinta, cifras) : lineas(ficha, puntos, tinta)),
        // La clave es lo que reconoce cada barra al cambiar los datos: pasa de un valor a otro.
        data: puntos.map((punto) => ({
          name: punto.clave ?? '',
          value: punto.valor === null ? null : punto.valor / escala.entre,
          ...(enBarras && { itemStyle: pinturaDe(punto, ficha, tinta, tumbada) }),
        })),
      },
    ],
  };
}

function barras(tumbada: boolean, tinta: Tinta, cifras: readonly string[]) {
  return {
    type: 'bar',
    barMaxWidth: tumbada ? 16 : 32,
    barCategoryGap: '20%',
    emphasis: { disabled: true },
    label: {
      show: tumbada,
      position: 'right',
      color: tinta.texto,
      formatter: ({ dataIndex }: { dataIndex: number }) => cifras[dataIndex],
    },
  };
}

function lineas({ tipo, color }: FichaGrafica, puntos: readonly Punto[], tinta: Tinta) {
  const suyo = color ?? tinta.serie;
  // Un punto suelto entre dos huecos no tiene línea: sin su marca no se vería.
  const conHuecos = puntos.some(({ valor }) => valor === null);
  const pocos = puntos.length <= CON_MARCAS;
  return {
    type: 'line',
    symbol: 'circle',
    symbolSize: pocos ? 8 : 4,
    showSymbol: pocos || conHuecos,
    // Si no, ECharts solo pone las que tienen su nombre en el eje.
    showAllSymbol: true,
    lineStyle: { width: 2, color: suyo },
    itemStyle: { color: suyo, borderColor: tinta.tarjeta, borderWidth: pocos ? 2 : 0 },
    ...(tipo === 'area' && { areaStyle: { color: suyo, opacity: 0.16 } }),
  };
}

/** El color de una barra y sus esquinas: se redondean las del lado al que crece. */
function pinturaDe(
  { clave, color, valor }: Punto,
  ficha: FichaGrafica,
  tinta: Tinta,
  tumbada: boolean,
) {
  // Un proyecto conserva su color. Lo que no es de nada va en gris.
  const suyo = tumbada && clave === null ? tinta.apagado : (color ?? ficha.color ?? tinta.serie);
  const menos = (valor ?? 0) < 0;
  const esquinas = tumbada
    ? [[0, 4, 4, 0] as const, [4, 0, 0, 4] as const]
    : [[4, 4, 0, 0] as const, [0, 0, 4, 4] as const];
  return { color: suyo, borderRadius: esquinas[menos ? 1 : 0] };
}

/** Entre qué se dividen los valores para que el eje tenga cifras redondas, y cómo se escriben. */
function escalaDe(puntos: readonly Punto[], medida: MedidaGrafica) {
  if (esDeTiempo(medida)) {
    const enHoras = Math.max(...puntos.map(({ valor }) => valor ?? 0)) >= EN_HORAS;
    const texto = enHoras ? textos.horas : textos.minutos;
    return {
      entre: enHoras ? 3600 : 60,
      escribir: (valor: number) => rellenar(texto, { valor: conMillares(valor) }),
    };
  }
  const texto = medida === 'metas' ? textos.porciento : '{valor}';
  return {
    entre: 1,
    escribir: (valor: number) => rellenar(texto, { valor: conMillares(valor) }),
  };
}

/** El globo. Son elementos, y no un texto con HTML: los nombres los escribe el usuario. */
function globo(cifra: string, nombre: string): HTMLElement {
  const caja = document.createElement('div');
  const valor = document.createElement('strong');
  valor.textContent = cifra;
  const debajo = document.createElement('div');
  debajo.textContent = nombre;
  caja.append(valor, debajo);
  return caja;
}
