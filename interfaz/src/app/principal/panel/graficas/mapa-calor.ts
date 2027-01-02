import { TEXTOS } from '../../../textos';
import type { Sitio, Tinta } from './dibujo';
import { Punto } from './tipos';

export const HORAS = 24;
/** Los mismos niveles que en los calendarios: el cero es que no hay nada. */
const NIVELES = 4;
/** Lo que ocupa a lo ancho una hora escrita, con su hueco. */
const ANCHO_DE_HORA = 24;

/** El nivel de una hora, en proporción a la mejor. Lo que tiene algo nunca se queda en cero. */
export function nivelDe(valor: number | null, mejor: number): number {
  if (!valor || valor < 0 || mejor <= 0) return 0;
  return Math.min(NIVELES, Math.ceil((valor / mejor) * NIVELES));
}

/** Los cinco fondos, del vacío al lleno. Con color propio, se mezcla con el de la tarjeta. */
export function fondosDelMapa(color: string | null, tinta: Tinta): string[] {
  if (!color) return tinta.calor;
  return tinta.calor.map((vacio, nivel) =>
    nivel ? mezclar(color, tinta.tarjeta, nivel / NIVELES) : vacio,
  );
}

/** Mezcla dos colores «#rrggbb», que es lo que entiende ECharts. `parte` es lo que lleva del primero. */
function mezclar(uno: string, otro: string, parte: number): string {
  const canal = (color: string, cual: number) =>
    parseInt(color.slice(1 + cual * 2, 3 + cual * 2), 16);
  const mezcla = [0, 1, 2].map((cual) =>
    Math.round(canal(uno, cual) * parte + canal(otro, cual) * (1 - parte)),
  );
  return `#${mezcla.map((valor) => valor.toString(16).padStart(2, '0')).join('')}`;
}

/** Los días en filas, con el lunes arriba, y las horas en columnas. Hay 168 puntos, por filas. */
export function enMapa(puntos: readonly Punto[], color: string | null, tinta: Tinta, sitio: Sitio) {
  const mejor = Math.max(0, ...puntos.map(({ valores: [valor] }) => valor ?? 0));
  const dias = TEXTOS.panel.graficas.diasDeLaSemana.map((dia) => dia.slice(0, 3));
  const sinRayas = { axisTick: { show: false }, axisLine: { show: false } };
  // Las horas que caben escritas: todas, cada 2, cada 3...
  const caben = Math.max(1, (sitio.ancho - 32) / ANCHO_DE_HORA);
  const cada = [1, 2, 3, 4, 6, 12].find((salto) => HORAS / salto <= caben) ?? 12;
  return {
    grid: {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel',
    },
    xAxis: {
      type: 'category',
      data: Array.from({ length: HORAS }, (_, hora) => String(hora)),
      ...sinRayas,
      axisLabel: { color: tinta.apagado, interval: cada - 1 },
    },
    yAxis: {
      type: 'category',
      data: dias,
      inverse: true,
      ...sinRayas,
      axisLabel: { color: tinta.apagado, interval: 0 },
    },
    // ECharts lo exige para pintar un mapa de calor. Aquí solo cambia cada nivel por su color.
    visualMap: {
      show: false,
      type: 'continuous',
      min: 0,
      max: NIVELES,
      dimension: 2,
      inRange: { color: fondosDelMapa(color, tinta) },
    },
    series: [
      {
        type: 'heatmap',
        emphasis: { disabled: true },
        itemStyle: { borderColor: tinta.tarjeta, borderWidth: 2, borderRadius: 4 },
        data: puntos.map(({ clave, valores: [valor] }, lugar) => ({
          name: clave ?? '',
          value: [lugar % HORAS, Math.floor(lugar / HORAS), nivelDe(valor, mejor)],
        })),
      },
    ],
  };
}
