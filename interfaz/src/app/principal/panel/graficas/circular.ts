import { rellenar } from '../../../formato';
import { TEXTOS } from '../../../textos';
import type { Sitio, Tinta } from './dibujo';
import { FichaGrafica, Punto } from './tipos';

/** Cuántas partes salen por separado: más no se distinguen. */
const PARTES = 5;
/** La clave de la parte que junta las demás. Ningún proyecto la tiene: las suyas son números. */
export const OTROS = '@otros';
/** Qué parte del radio es hueco. Ahí va el total. */
const HUECO = 0.66;

/** Las partes del anillo, de mayor a menor. Las que pasan de cinco se juntan en «Otros». */
export function partesDe(puntos: readonly Punto[]): Punto[] {
  const conAlgo = puntos.filter(({ valores: [valor] }) => (valor ?? 0) > 0);
  const resto = conAlgo.slice(PARTES);
  if (!resto.length) return conAlgo;
  const otros: Punto = {
    clave: OTROS,
    nombre: rellenar(TEXTOS.panel.graficas.otros, { cuantos: resto.length }),
    color: null,
    valores: [resto.reduce((suma, { valores: [valor] }) => suma + (valor ?? 0), 0)],
  };
  return [...conAlgo.slice(0, PARTES), otros];
}

/**
 * El color de cada parte. Un proyecto lleva el suyo. Una plantilla o una aplicación no tienen, y se
 * les da uno según su número: así no cambia al filtrar. Si dos coinciden, la segunda coge el
 * siguiente libre, y ninguna repite el de un proyecto. «Otros» y lo que no es de nada van en gris.
 */
export function coloresDePartes(partes: readonly Punto[], tinta: Tinta): string[] {
  const colores = new Map<string, string>();
  const propios = partes.flatMap(({ color }) => color ?? []);
  const libres = tinta.series.filter((uno) => !propios.some((otro) => seParecen(uno, otro)));
  const sinColor = partes
    .filter(({ clave, color }) => clave !== null && clave !== OTROS && !color)
    .map(({ clave }) => clave as string)
    .sort((una, otra) => Number(una) - Number(otra));
  for (const clave of sinColor) {
    const suyo = tinta.series[Number(clave) % tinta.series.length];
    const color = libres.includes(suyo) ? suyo : (libres[0] ?? suyo);
    libres.splice(libres.indexOf(color), 1);
    colores.set(clave, color);
  }
  return partes.map(({ clave, color }) => color ?? colores.get(clave ?? '') ?? tinta.apagado);
}

/** Si dos colores «#rrggbb» se confundirían, uno al lado del otro. */
function seParecen(uno: string, otro: string): boolean {
  const partes = (color: string) =>
    [1, 3, 5].map((lugar) => parseInt(color.slice(lugar, lugar + 2), 16));
  const suyas = partes(otro);
  return Math.hypot(...partes(uno).map((valor, lugar) => valor - suyas[lugar])) < 60;
}

/** El radio de fuera y el del hueco, en píxeles. */
function radios({ ancho, alto }: Sitio): [number, number] {
  const fuera = Math.max(0, Math.min(ancho, alto) / 2 - 2);
  return [fuera, fuera * HUECO];
}

/** El anillo. Los nombres y las cifras van al lado, en la leyenda. */
export function enCirculo(partes: readonly Punto[], tinta: Tinta, sitio: Sitio) {
  const [fuera, dentro] = radios(sitio);
  const colores = coloresDePartes(partes, tinta);
  return {
    series: [
      {
        type: 'pie',
        radius: [dentro, fuera],
        center: ['50%', '50%'],
        label: { show: false },
        labelLine: { show: false },
        emphasis: { scale: false },
        // Una raya del color de la tarjeta separa dos partes parecidas.
        itemStyle: { borderColor: tinta.tarjeta, borderWidth: partes.length > 1 ? 2 : 0 },
        data: partes.map(({ clave, valores: [valor] }, lugar) => ({
          name: clave ?? '',
          value: valor ?? 0,
          itemStyle: { color: colores[lugar] },
        })),
      },
    ],
  };
}

/** La parte que hay en un sitio del dibujo. Empiezan arriba y van como las agujas del reloj. */
export function parteEn(
  partes: readonly Punto[],
  sitio: Sitio,
  x: number,
  y: number,
): Punto | undefined {
  const [fuera, dentro] = radios(sitio);
  const [deLado, haciaArriba] = [x - sitio.ancho / 2, sitio.alto / 2 - y];
  const lejos = Math.hypot(deLado, haciaArriba);
  if (lejos > fuera || lejos < dentro) return undefined;
  const vuelta = (Math.atan2(deLado, haciaArriba) / (2 * Math.PI) + 1) % 1;
  const total = partes.reduce((suma, { valores: [valor] }) => suma + (valor ?? 0), 0);
  let llevado = 0;
  return partes.find(({ valores: [valor] }) => {
    llevado += valor ?? 0;
    return vuelta * total < llevado;
  });
}

/** Si hay que llevar a la tabla entera, porque lo que se ha pulsado son varias. */
export function sonVarias({ tipo }: FichaGrafica, { clave }: Punto): boolean {
  return tipo === 'circular' && clave === OTROS;
}
